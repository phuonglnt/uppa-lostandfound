import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { open, unlink } from 'node:fs/promises';
import { LessThanOrEqual, Repository } from 'typeorm';
import { ItemPhoto } from '../entities/item-photo.entity';
import { Item, ItemStatus, ItemType } from '../entities/item.entity';
import { SearchItemsDto } from './dto/search-items.dto';
import { ItemRemindersService } from './item-reminders.service';
import { ItemsService } from './items.service';

jest.mock('node:fs/promises', () => ({ open: jest.fn(), unlink: jest.fn() }));

const item = {
  id: 8,
  status: ItemStatus.VALIDATED,
  type: ItemType.FOUND,
  privateNote: 'Engraving inside',
  reminderSent: true,
  photos: [],
} as unknown as Item;

describe('catalogue and reminders', () => {
  const builder = {
    leftJoinAndSelect: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    addOrderBy: jest.fn().mockReturnThis(),
    skip: jest.fn().mockReturnThis(),
    take: jest.fn().mockReturnThis(),
    getMany: jest.fn().mockResolvedValue([item]),
    getManyAndCount: jest.fn().mockResolvedValue([[item], 42]),
  };
  const repository = {
    createQueryBuilder: jest.fn().mockReturnValue(builder),
    findOne: jest.fn().mockResolvedValue(item),
    find: jest.fn().mockResolvedValue([item]),
    update: jest.fn().mockResolvedValue(undefined),
  };
  const items = repository as unknown as Repository<Item>;
  const service = new ItemsService(items, {} as Repository<ItemPhoto>);

  it('preserves the unpaged array for callers that omit pagination', async () => {
    await expect(service.search({})).resolves.toEqual([expect.objectContaining({ id: 8 })]);
  });

  it('applies filters and stable pagination without exposing private data', async () => {
    const result = await service.search({ page: 2, pageSize: 10, category: 'keys' });
    expect(builder.where).toHaveBeenCalledWith('item.status = :status', {
      status: ItemStatus.VALIDATED,
    });
    expect(builder.andWhere).toHaveBeenCalledWith('item.category = :category', { category: 'keys' });
    expect(builder.addOrderBy).toHaveBeenCalledWith('item.id', 'DESC');
    expect(builder.skip).toHaveBeenCalledWith(10);
    expect(builder.take).toHaveBeenCalledWith(10);
    expect(result).toMatchObject({ total: 42, page: 2, pageSize: 10 });
    expect(JSON.stringify(result)).not.toContain('privateNote');
    expect(JSON.stringify(result)).not.toContain('reminderSent');
  });

  it('keeps the private note and reminder available to the owner', async () => {
    const publicItem = await service.findOne(8);
    expect(publicItem).not.toHaveProperty('privateNote');
    expect(publicItem).not.toHaveProperty('reminderSent');

    await expect(service.findMine(17)).resolves.toEqual([
      expect.objectContaining({ privateNote: 'Engraving inside', reminderSent: true }),
    ]);
    expect(repository.find).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ userId: 17 }),
    }));
  });

  it('validates pagination from query strings and caps the page size', async () => {
    const valid = plainToInstance(SearchItemsDto, { page: '2', pageSize: '100' });
    expect(valid).toMatchObject({ page: 2, pageSize: 100 });
    await expect(validate(valid)).resolves.toEqual([]);

    const invalid = plainToInstance(SearchItemsDto, { page: '1.5', pageSize: '101' });
    const errors = await validate(invalid);
    expect(errors.map(({ property }) => property)).toEqual(['page', 'pageSize']);
  });

  it('marks only previously unreminded validated found declarations at least ten days old', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-07T10:00:00Z'));
    try {
      await new ItemRemindersService(items).issueDueReminders();
      expect(repository.update).toHaveBeenCalledWith({
        type: ItemType.FOUND,
        status: ItemStatus.VALIDATED,
        createdAt: LessThanOrEqual(new Date('2026-11-27T10:00:00Z')),
        reminderSent: false,
      }, { reminderSent: true });
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('photo replacement', () => {
  const previousFilename = 'abcdefabcdefabcdefabcdefabcdefab.jpg';
  const file = { mimetype: 'image/png', buffer: Buffer.from('photo') } as Express.Multer.File;
  const items = { findOne: jest.fn(), save: jest.fn() };
  const photos = {
    findBy: jest.fn(),
    create: jest.fn((photo: Partial<ItemPhoto>) => photo),
    delete: jest.fn(),
    save: jest.fn(),
  };
  const manager = { getRepository: (entity: typeof Item | typeof ItemPhoto) =>
    entity === Item ? items : photos };
  const repository = { manager: { transaction: (run: (m: typeof manager) => unknown) => run(manager) } };
  const service = new ItemsService(repository as unknown as Repository<Item>, {} as Repository<ItemPhoto>);

  beforeEach(() => {
    jest.clearAllMocks();
    items.findOne.mockResolvedValue(Object.assign({}, item, { status: ItemStatus.TO_CORRECT }));
    photos.findBy.mockResolvedValue([{ photoUrl: `/uploads/${previousFilename}` }]);
    photos.save.mockImplementation(async (rows: ItemPhoto[]) => rows);
    jest.mocked(open).mockResolvedValue({
      writeFile: jest.fn().mockResolvedValue(undefined),
      close: jest.fn().mockResolvedValue(undefined),
    } as unknown as Awaited<ReturnType<typeof open>>);
    jest.mocked(unlink).mockResolvedValue(undefined);
  });

  it('replaces the full set and sends the declaration back for review', async () => {
    const updated = await service.replacePhotos(8, [file, file], 17);

    expect(items.findOne).toHaveBeenCalledWith({
      where: { id: 8, userId: 17 },
      lock: { mode: 'pessimistic_write' },
    });
    expect(photos.delete).toHaveBeenCalledWith({ itemId: 8 });
    expect(items.save).toHaveBeenCalledWith(expect.objectContaining({
      status: ItemStatus.PENDING,
      adminFeedback: null,
    }));
    expect(updated.photos.map((photo) => photo.label)).toEqual(['front', 'back']);
    expect(unlink).toHaveBeenCalledWith(expect.stringContaining(previousFilename));
  });

  it('rejects a single found photo, an item belonging to someone else and a reviewed item', async () => {
    await expect(service.replacePhotos(8, [file], 17)).rejects.toBeInstanceOf(BadRequestException);

    items.findOne.mockResolvedValueOnce(null);
    await expect(service.replacePhotos(8, [file, file], 99)).rejects.toBeInstanceOf(NotFoundException);

    items.findOne.mockResolvedValueOnce(item);
    await expect(service.replacePhotos(8, [file, file], 17)).rejects.toBeInstanceOf(ConflictException);

    expect(open).not.toHaveBeenCalled();
    expect(photos.delete).not.toHaveBeenCalled();
  });

  it('cleans up new files and keeps the old ones when persistence fails', async () => {
    const failure = new Error('database unavailable');
    photos.save.mockRejectedValueOnce(failure);

    await expect(service.replacePhotos(8, [file, file], 17)).rejects.toBe(failure);
    expect(unlink).toHaveBeenCalledTimes(2);
    expect(unlink).not.toHaveBeenCalledWith(expect.stringContaining(previousFilename));
  });
});
