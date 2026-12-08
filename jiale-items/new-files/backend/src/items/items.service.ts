import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { open, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { Brackets, In, Repository } from 'typeorm';
import { Item, ItemStatus, ItemType } from '../entities/item.entity';
import { ItemPhoto } from '../entities/item-photo.entity';
import { CreateItemDto } from './dto/create-item.dto';
import { DeleteItemDto } from './dto/delete-item.dto';
import { SearchItemsDto } from './dto/search-items.dto';
import { UpdateItemDto } from './dto/update-item.dto';
import { newPhotoFilename, UPLOAD_DIR } from './upload.config';

// A found object needs two pictures, front and back, because that is what
// lets an administrator tell two similar wallets apart. A lost one needs a
// single photo: the owner is describing something they no longer hold.
const MINIMUM_PHOTOS: Record<ItemType, number> = {
  [ItemType.FOUND]: 2,
  [ItemType.LOST]: 1,
};

// A declaration can still be edited while it waits for review or has been
// sent back. Once published or handed over it is frozen.
const EDITABLE: ItemStatus[] = [ItemStatus.PENDING, ItemStatus.TO_CORRECT];

@Injectable()
export class ItemsService {
  private readonly logger = new Logger(ItemsService.name);

  constructor(
    @InjectRepository(Item)
    private readonly items: Repository<Item>,
    @InjectRepository(ItemPhoto)
    private readonly photos: Repository<ItemPhoto>,
  ) {}

  async create(
    dto: CreateItemDto,
    files: Express.Multer.File[],
    userId: number,
  ) {
    const required = MINIMUM_PHOTOS[dto.type];
    if (files.length < required) {
      // The files are already on disk by the time the handler runs, so a
      // rejected request has to clean up after itself or the directory fills
      // with orphans nothing references.
      await this.discard(files.map((file) => file.filename));
      throw new BadRequestException(
        dto.type === ItemType.FOUND
          ? 'A found object needs at least two photos: front and back.'
          : 'A lost object needs at least one photo.',
      );
    }

    const item = this.items.create({
      title: dto.title,
      category: dto.category,
      description: dto.description ?? null,
      type: dto.type,
      location: dto.location ?? null,
      itemDate: dto.itemDate,
      privateNote: dto.privateNote ?? null,
      status: ItemStatus.PENDING,
      userId,
      photos: files.map((file, index) =>
        this.photos.create({
          photoUrl: `/uploads/${file.filename}`,
          label: this.labelFor(dto.type, index),
        }),
      ),
    });

    // cascade: ['insert'] on the relation saves the rows together, so an item
    // without its photos is not a state the database can end up in.
    const saved = await this.items.save(item).catch(async (error: unknown) => {
      await this.discard(files.map((file) => file.filename));
      throw error;
    });
    this.logger.log(`Item ${saved.id} declared by user ${userId}`);

    return this.present(saved);
  }

  // Public catalogue: validated found objects and validated lost notices.
  // Everything else is either unreviewed or finished.
  async search(query: SearchItemsDto) {
    const builder = this.items
      .createQueryBuilder('item')
      .leftJoinAndSelect('item.photos', 'photo')
      .where('item.status = :status', { status: ItemStatus.VALIDATED });

    if (query.type) {
      builder.andWhere('item.type = :type', { type: query.type });
    }
    if (query.category) {
      builder.andWhere('item.category = :category', {
        category: query.category,
      });
    }
    if (query.q) {
      // Bind the term as a parameter. Escape LIKE wildcards in free text.
      const term = query.q.replace(/[!%_]/g, '!$&');
      builder.andWhere(
        new Brackets((where) => {
          where
            .where("item.title LIKE :term ESCAPE '!'")
            .orWhere("item.description LIKE :term ESCAPE '!'");
        }),
        { term: `%${term}%` },
      );
    }

    builder.orderBy('item.createdAt', 'DESC').addOrderBy('item.id', 'DESC');

    if (query.page === undefined && query.pageSize === undefined) {
      const found = await builder.getMany();
      return found.map((item) => this.present(item));
    }

    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const [found, total] = await builder
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();

    return { items: found.map((item) => this.present(item)), total, page, pageSize };
  }

  async findOne(id: number) {
    const item = await this.items.findOne({
      where: { id },
      relations: { photos: true },
    });
    if (!item || item.status === ItemStatus.DELETED) {
      throw new NotFoundException('No such item.');
    }
    return this.present(item);
  }

  // The owner sees active declarations, review feedback and reminders.
  async findMine(userId: number) {
    const mine = await this.items.find({
      where: { userId, status: In(Object.values(ItemStatus).filter((s) => s !== ItemStatus.DELETED)) },
      relations: { photos: true },
      order: { createdAt: 'DESC' },
    });

    return mine.map((item) => ({
      ...this.present(item),
      adminFeedback: item.adminFeedback,
      reminderSent: item.reminderSent && item.status === ItemStatus.VALIDATED,
      // Their own note, which is theirs to re-read and correct.
      privateNote: item.privateNote,
    }));
  }

  async update(id: number, dto: UpdateItemDto, userId: number) {
    const item = await this.loadOwn(id, userId);

    if (!EDITABLE.includes(item.status)) {
      throw new ConflictException(
        `A declaration that is ${item.status} can no longer be edited.`,
      );
    }

    Object.assign(item, {
      title: dto.title ?? item.title,
      category: dto.category ?? item.category,
      description: dto.description ?? item.description,
      location: dto.location ?? item.location,
      itemDate: dto.itemDate ?? item.itemDate,
      privateNote: dto.privateNote ?? item.privateNote,
      // Back into the queue: an edited declaration has not been reviewed in
      // its new form, and the old correction request no longer applies.
      status: ItemStatus.PENDING,
      adminFeedback: null,
    });

    await this.items.save(item);
    return this.present(item);
  }

  async replacePhotos(id: number, files: Express.Multer.File[], userId: number) {
    const newFilenames: string[] = [];
    let replaced: { item: Item; previousPhotos: ItemPhoto[] };

    try {
      replaced = await this.items.manager.transaction(async (manager) => {
        const items = manager.getRepository(Item);
        const photos = manager.getRepository(ItemPhoto);
        const item = await items.findOne({
          where: { id, userId },
          lock: { mode: 'pessimistic_write' },
        });
        if (!item || item.status === ItemStatus.DELETED) {
          throw new NotFoundException('No such item.');
        }
        if (!EDITABLE.includes(item.status)) {
          throw new ConflictException(
            `A declaration that is ${item.status} can no longer be edited.`,
          );
        }
        if (files.length < MINIMUM_PHOTOS[item.type]) {
          throw new BadRequestException(
            `Replace all photos with at least ${MINIMUM_PHOTOS[item.type]} new photo(s).`,
          );
        }

        const previousPhotos = await photos.findBy({ itemId: id });
        const replacements: ItemPhoto[] = [];
        for (const [index, file] of files.entries()) {
          const filename = newPhotoFilename(file.mimetype);
          const handle = await open(join(UPLOAD_DIR, filename), 'wx');
          newFilenames.push(filename);
          try {
            await handle.writeFile(file.buffer);
          } finally {
            await handle.close();
          }
          replacements.push(photos.create({
            itemId: id,
            photoUrl: `/uploads/${filename}`,
            label: this.labelFor(item.type, index),
          }));
        }

        await photos.delete({ itemId: id });
        item.status = ItemStatus.PENDING;
        item.adminFeedback = null;
        await items.save(item);
        item.photos = await photos.save(replacements);
        return { item, previousPhotos };
      });
    } catch (error) {
      await this.discard(newFilenames);
      throw error;
    }

    const oldFilenames = replaced.previousPhotos.flatMap(({ photoUrl }) => {
      const match = /^\/uploads\/([a-f0-9]{32}\.[a-z0-9]+)$/i.exec(photoUrl);
      return match ? [match[1]] : [];
    });
    await this.discard(oldFilenames);
    return this.present(replaced.item);
  }

  async remove(id: number, dto: DeleteItemDto, userId: number) {
    const item = await this.loadOwn(id, userId);

    if (item.status === ItemStatus.CLAIMED) {
      throw new ConflictException(
        'This object has been handed over and cannot be withdrawn.',
      );
    }

    // Marked, not deleted. Claims point at this row through a foreign key,
    // and a student whose claim vanished would have no way to understand why.
    item.status = ItemStatus.DELETED;
    item.deleteReason = dto.reason;
    await this.items.save(item);

    this.logger.log(`Item ${id} withdrawn by user ${userId}`);
    return { id, status: item.status };
  }

  // The owner is part of the lookup rather than checked afterwards, so a row
  // belonging to somebody else is never loaded at all. 404 and not 403: a 403
  // would confirm that item #7 exists.
  private async loadOwn(id: number, userId: number): Promise<Item> {
    const item = await this.items.findOne({
      where: { id, userId },
      relations: { photos: true },
    });
    if (!item || item.status === ItemStatus.DELETED) {
      throw new NotFoundException('No such item.');
    }
    return item;
  }

  private labelFor(type: ItemType, index: number): string {
    if (type === ItemType.LOST) return 'main';
    return index === 0 ? 'front' : index === 1 ? 'back' : 'extra';
  }

  // The public shape omits private notes and reminders.
  private present(item: Item) {
    return {
      id: item.id,
      title: item.title,
      category: item.category,
      description: item.description,
      type: item.type,
      location: item.location,
      itemDate: item.itemDate,
      status: item.status,
      createdAt: item.createdAt,
      photos: (item.photos ?? []).map((photo) => ({
        url: photo.photoUrl,
        label: photo.label,
      })),
    };
  }

  private async discard(filenames: string[]): Promise<void> {
    await Promise.all(
      filenames.map((filename) =>
        unlink(join(UPLOAD_DIR, filename)).catch(() => undefined),
      ),
    );
  }
}
