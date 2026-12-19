import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { Claim } from '../entities/claim.entity';
import { UserWarning } from '../entities/user-warning.entity';
import { MailService } from '../mail/mail.service';
import { AdminService } from './admin.service';

describe('admin item and claim management', () => {
  const manager = {
    query: jest.fn(),
    update: jest.fn(),
  };
  const dataSource = {
    transaction: jest.fn(),
  };
  const service = new AdminService(
    dataSource as unknown as DataSource,
    {} as Repository<Claim>,
    {} as Repository<UserWarning>,
    {} as MailService,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    dataSource.transaction.mockImplementation(
      (run: (entityManager: EntityManager) => unknown) =>
        run(manager as unknown as EntityManager),
    );
  });

  it('updates an editable declaration and returns it to review', async () => {
    manager.query
      .mockResolvedValueOnce([{ id: 8, status: 'TO_CORRECT' }])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce({});

    await expect(
      service.updateItem(8, {
        title: 'Updated wallet',
        description: 'A new description',
      }),
    ).resolves.toEqual({ id: 8, status: 'PENDING' });

    expect(manager.query).toHaveBeenNthCalledWith(
      3,
      expect.stringContaining(
        "SET title = ?, description = ?, status = 'PENDING', admin_feedback = NULL",
      ),
      ['Updated wallet', 'A new description', 8],
    );
  });

  it('refuses an empty update and items with active requests', async () => {
    await expect(service.updateItem(8, {})).rejects.toBeInstanceOf(
      BadRequestException,
    );

    manager.query
      .mockResolvedValueOnce([{ id: 8, status: 'VALIDATED' }])
      .mockResolvedValueOnce([{ id: 31 }]);

    await expect(
      service.updateItem(8, { title: 'Updated wallet' }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(manager.query).toHaveBeenCalledTimes(2);
  });

  it('soft-deletes declarations only when no active request remains', async () => {
    manager.query
      .mockResolvedValueOnce([{ id: 8, status: 'PENDING' }])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce({});

    await expect(
      service.deleteItem(8, { reason: 'Duplicate declaration' }),
    ).resolves.toEqual({ id: 8, status: 'DELETED' });

    expect(manager.query).toHaveBeenNthCalledWith(
      3,
      expect.stringContaining("SET status = 'DELETED', delete_reason = ?"),
      ['Duplicate declaration', 8],
    );
  });

  it('protects completed declarations and refuses deletion with active requests', async () => {
    manager.query.mockResolvedValueOnce([{ id: 8, status: 'CLAIMED' }]);
    await expect(
      service.deleteItem(8, { reason: 'Duplicate declaration' }),
    ).rejects.toBeInstanceOf(ConflictException);

    manager.query
      .mockReset()
      .mockResolvedValueOnce([{ id: 8, status: 'VALIDATED' }])
      .mockResolvedValueOnce([{ id: 31 }]);
    await expect(
      service.deleteItem(8, { reason: 'Duplicate declaration' }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(manager.query).toHaveBeenCalledTimes(2);
  });

  it('deletes unapproved requests but preserves approved history', async () => {
    manager.query
      .mockResolvedValueOnce([{ id: 31, status: 'PENDING' }])
      .mockResolvedValueOnce({});

    await expect(service.deleteClaim(31)).resolves.toEqual({
      id: 31,
      deleted: true,
    });
    expect(manager.query).toHaveBeenLastCalledWith(
      'DELETE FROM claims WHERE id = ?',
      [31],
    );

    manager.query.mockReset().mockResolvedValueOnce([
      { id: 31, status: 'APPROVED' },
    ]);
    await expect(service.deleteClaim(31)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(manager.query).toHaveBeenCalledTimes(1);
  });

  it('returns not found when deleting a missing request', async () => {
    manager.query.mockResolvedValueOnce([]);

    await expect(service.deleteClaim(999)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
