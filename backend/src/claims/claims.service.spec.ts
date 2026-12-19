import { ConflictException, ForbiddenException } from '@nestjs/common';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { Claim, ClaimStatus } from '../entities/claim.entity';
import { ItemStatus } from '../entities/item.entity';
import { HandoffOutcome } from './dto/handoff-outcome.dto';
import { ClaimsService } from './claims.service';

describe('claim creation locking', () => {
  const claims = {
    findOne: jest.fn(),
    create: jest.fn((claim: Partial<Claim>) => claim),
    save: jest.fn(),
  };
  const manager = {
    query: jest.fn(),
    getRepository: jest.fn(() => claims),
  };
  const dataSource = {
    transaction: jest.fn((run: (m: EntityManager) => unknown) =>
      run(manager as unknown as EntityManager),
    ),
  };
  const service = new ClaimsService(
    claims as unknown as Repository<Claim>,
    dataSource as unknown as DataSource,
  );

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('locks the item while checking and creating a request', async () => {
    const createdAt = new Date();
    manager.query.mockResolvedValueOnce([
      { id: 8, type: 'FOUND', status: 'VALIDATED', user_id: 17 },
    ]);
    claims.findOne.mockResolvedValue(null);
    claims.save.mockResolvedValue({
      id: 31,
      itemId: 8,
      status: ClaimStatus.PENDING,
      createdAt,
    });

    await expect(
      service.create(
        { itemId: 8, proofDescription: 'Blue stitching inside the wallet' },
        24,
      ),
    ).resolves.toEqual({
      id: 31,
      itemId: 8,
      status: ClaimStatus.PENDING,
      createdAt,
    });

    expect(manager.query).toHaveBeenCalledWith(
      'SELECT id, type, status, user_id FROM items WHERE id = ? FOR UPDATE',
      [8],
    );
    expect(claims.save).toHaveBeenCalledWith(
      expect.objectContaining({
        itemId: 8,
        claimantId: 24,
        status: ClaimStatus.PENDING,
      }),
    );
  });
});

describe('claim handoff outcome', () => {
  const item = {
    id: 8,
    type: 'FOUND',
    status: ItemStatus.CLAIMED,
    user_id: 17,
  };
  const approvedClaim = {
    id: 31,
    itemId: 8,
    claimantId: 24,
    status: ClaimStatus.APPROVED,
  };
  const manager = {
    query: jest.fn(),
    findOne: jest.fn(),
    update: jest.fn(),
  };
  const dataSource = {
    transaction: jest.fn((run: (m: EntityManager) => unknown) =>
      run(manager as unknown as EntityManager),
    ),
  };
  const service = new ClaimsService(
    {} as Repository<Claim>,
    dataSource as unknown as DataSource,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    manager.query.mockResolvedValueOnce([item]).mockResolvedValue({});
    manager.findOne.mockResolvedValue(approvedClaim);
    manager.update.mockResolvedValue({});
  });

  it('marks a found item recovered when its finder confirms handoff', async () => {
    await expect(
      service.recordHandoffOutcome(8, HandoffOutcome.RETURNED, 17),
    ).resolves.toMatchObject({
      itemStatus: ItemStatus.RECOVERED,
      claimStatus: ClaimStatus.APPROVED,
    });

    expect(manager.query).toHaveBeenNthCalledWith(
      2,
      'UPDATE items SET status = ? WHERE id = ?',
      [ItemStatus.RECOVERED, 8],
    );
    expect(manager.update).not.toHaveBeenCalled();
  });

  it('reopens the item and competing claims when the requester is not the owner', async () => {
    await expect(
      service.recordHandoffOutcome(8, HandoffOutcome.NOT_RETURNED, 17),
    ).resolves.toMatchObject({
      itemStatus: ItemStatus.VALIDATED,
      claimStatus: ClaimStatus.REJECTED,
      rejectionReason:
        'The item was not handed over because ownership was not confirmed.',
    });

    expect(manager.update).toHaveBeenCalledWith(Claim, 31, {
      status: ClaimStatus.REJECTED,
      rejectionReason:
        'The item was not handed over because ownership was not confirmed.',
    });
    expect(manager.query).toHaveBeenNthCalledWith(
      3,
      expect.stringContaining("SET status = 'PENDING'"),
      [8, 31, 'Another claim on this item was approved.'],
    );
  });

  it('allows the finder on a lost-item report and denies the claimant', async () => {
    manager.query
      .mockReset()
      .mockResolvedValueOnce([{ ...item, type: 'LOST', user_id: 12 }])
      .mockResolvedValue({});
    manager.findOne.mockResolvedValue({ ...approvedClaim, claimantId: 17 });

    await expect(
      service.recordHandoffOutcome(8, HandoffOutcome.RETURNED, 17),
    ).resolves.toMatchObject({ itemStatus: ItemStatus.RECOVERED });

    manager.query.mockReset().mockResolvedValueOnce([item]);
    manager.findOne.mockResolvedValue(approvedClaim);
    await expect(
      service.recordHandoffOutcome(8, HandoffOutcome.RETURNED, 24),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(manager.query).toHaveBeenCalledTimes(1);
  });

  it('rejects outcomes when the item is no longer awaiting handoff', async () => {
    manager.query
      .mockReset()
      .mockResolvedValueOnce([{ ...item, status: ItemStatus.RECOVERED }]);

    await expect(
      service.recordHandoffOutcome(8, HandoffOutcome.NOT_RETURNED, 17),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(manager.findOne).not.toHaveBeenCalled();
  });
});
