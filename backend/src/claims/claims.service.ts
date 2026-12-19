import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { Claim, ClaimStatus } from '../entities/claim.entity';
import { ItemStatus } from '../entities/item.entity';
import { CreateClaimDto } from './dto/create-claim.dto';
import { HandoffOutcome } from './dto/handoff-outcome.dto';
import { ReplyClaimDto } from './dto/reply-claim.dto';

const COMPETING_APPROVAL_REASON = 'Another claim on this item was approved.';
const NOT_RETURNED_REASON =
  'The item was not handed over because ownership was not confirmed.';

// The handful of item columns the claim rules need. Read with a raw query
// rather than through an entity, because the items table belongs to the other
// half of the project (see the comment in claim.entity.ts).
interface ItemRow {
  id: number;
  type: 'LOST' | 'FOUND';
  status: string;
  user_id: number;
}

// One row of "my claims", joined with the few item columns a student may see.
// Raw queries return database column names, so these stay snake_case and are
// renamed once, in findMine.
interface MyClaimRow {
  id: number;
  item_id: number;
  status: ClaimStatus;
  proof_description: string;
  admin_question: string | null;
  claimant_reply: string | null;
  rejection_reason: string | null;
  created_at: Date;
  updated_at: Date;
  item_type: 'LOST' | 'FOUND';
  item_status: ItemStatus;
  item_title: string;
  item_category: string;
}

@Injectable()
export class ClaimsService {
  private readonly logger = new Logger(ClaimsService.name);

  constructor(
    @InjectRepository(Claim)
    private readonly claims: Repository<Claim>,
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  async create(dto: CreateClaimDto, claimantId: number) {
    return this.dataSource.transaction(async (manager) => {
      // Share the item lock with admin edit/removal so a request cannot slip
      // in after the declaration has been closed or sent back for review.
      const rows = await manager.query<ItemRow[]>(
        'SELECT id, type, status, user_id FROM items WHERE id = ? FOR UPDATE',
        [dto.itemId],
      );
      const item = rows.at(0);

      if (!item) {
        throw new NotFoundException('No such item.');
      }

      // PENDING means an admin has not reviewed the declaration yet. A
      // validated found item accepts ownership claims; a validated lost item
      // accepts reports from people who found it.
      if (item.status !== 'VALIDATED') {
        throw new BadRequestException(
          'This item is not open for claims or finding reports at the moment.',
        );
      }

      if (item.user_id === claimantId) {
        throw new BadRequestException(
          'You cannot submit a request on an item you declared yourself.',
        );
      }

      const claims = manager.getRepository(Claim);
      // One request per person per item. Extra detail belongs in claimantReply,
      // not in a duplicate claim or finding report.
      const existing = await claims.findOne({
        where: { itemId: dto.itemId, claimantId },
      });
      if (existing) {
        throw new ConflictException(
          'You have already submitted a request for this item.',
        );
      }

      const claim = await claims.save(
        claims.create({
          itemId: dto.itemId,
          claimantId,
          proofDescription: dto.proofDescription,
          status: ClaimStatus.PENDING,
        }),
      );

      this.logger.log(
        `${item.type === 'LOST' ? 'Finding report' : 'Claim'} ${claim.id} filed on item ${claim.itemId}`,
      );

      // The item owner's identity is never returned here. It is shared only
      // after an administrator approves the claim or finding report.
      return {
        id: claim.id,
        itemId: claim.itemId,
        status: claim.status,
        createdAt: claim.createdAt,
      };
    });
  }

  async findMine(claimantId: number) {
    // Joined to items so the student sees which object each claim is about,
    // instead of a bare numeric id. The column list is written out on purpose:
    // "SELECT i.*" would hand over items.private_note, which only the admin
    // may read, and which is exactly what the admin cross-checks claims
    // against (US 6). A wildcard here would quietly leak the answer key.
    const rows = await this.dataSource.query<MyClaimRow[]>(
      `SELECT c.id, c.item_id, c.status, c.proof_description,
              c.admin_question, c.claimant_reply, c.rejection_reason,
              c.created_at, c.updated_at,
              i.type AS item_type,
              i.status AS item_status,
              i.title AS item_title, i.category AS item_category
         FROM claims c
         JOIN items i ON i.id = c.item_id
        WHERE c.claimant_id = ?
        ORDER BY c.created_at DESC`,
      [claimantId],
    );

    // The WHERE clause is the whole authorisation rule: a student can only
    // ever read rows whose claimant_id came from their own token.
    return rows.map((row) => ({
      id: row.id,
      itemId: row.item_id,
      itemTitle: row.item_title,
      itemCategory: row.item_category,
      itemType: row.item_type,
      itemStatus: row.item_status,
      status: row.status,
      proofDescription: row.proof_description,
      adminQuestion: row.admin_question,
      claimantReply: row.claimant_reply,
      rejectionReason: row.rejection_reason,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
  }

  async recordHandoffOutcome(
    itemId: number,
    outcome: HandoffOutcome,
    userId: number,
  ) {
    const result = await this.dataSource.transaction(async (manager) => {
      const itemRows = await manager.query<ItemRow[]>(
        'SELECT id, type, status, user_id FROM items WHERE id = ? FOR UPDATE',
        [itemId],
      );
      const item = itemRows.at(0);
      if (!item) {
        throw new NotFoundException('No such item.');
      }
      if (item.status !== ItemStatus.CLAIMED) {
        throw new ConflictException(
          `This item is ${item.status} and has no pending handoff.`,
        );
      }

      const claim = await manager.findOne(Claim, {
        where: { itemId, status: ClaimStatus.APPROVED },
        lock: { mode: 'pessimistic_write' },
      });
      if (!claim) {
        throw new ConflictException(
          'This item has no approved request to complete.',
        );
      }

      const finderId = item.type === 'FOUND' ? item.user_id : claim.claimantId;
      if (finderId !== userId) {
        throw new ForbiddenException(
          'Only the student who found the item can record its handoff.',
        );
      }

      if (outcome === HandoffOutcome.RETURNED) {
        await manager.query('UPDATE items SET status = ? WHERE id = ?', [
          ItemStatus.RECOVERED,
          itemId,
        ]);
        return {
          itemId,
          itemStatus: ItemStatus.RECOVERED,
          claimStatus: ClaimStatus.APPROVED,
          rejectionReason: null,
        };
      }

      await manager.query('UPDATE items SET status = ? WHERE id = ?', [
        ItemStatus.VALIDATED,
        itemId,
      ]);
      await manager.update(Claim, claim.id, {
        status: ClaimStatus.REJECTED,
        rejectionReason: NOT_RETURNED_REASON,
      });
      await manager.query(
        `UPDATE claims
            SET status = 'PENDING', rejection_reason = NULL
          WHERE item_id = ?
            AND id <> ?
            AND status = 'REJECTED'
            AND rejection_reason = ?`,
        [itemId, claim.id, COMPETING_APPROVAL_REASON],
      );

      return {
        itemId,
        itemStatus: ItemStatus.VALIDATED,
        claimStatus: ClaimStatus.REJECTED,
        rejectionReason: NOT_RETURNED_REASON,
      };
    });

    this.logger.log(
      outcome === HandoffOutcome.RETURNED
        ? `Item ${itemId} marked as recovered by user ${userId}`
        : `Item ${itemId} reopened after an unsuccessful handoff by user ${userId}`,
    );
    return result;
  }

  async reply(claimId: number, dto: ReplyClaimDto, claimantId: number) {
    // claimantId is part of the lookup rather than checked afterwards, so
    // there is no code path where a claim belonging to somebody else is
    // loaded at all.
    const claim = await this.claims.findOne({
      where: { id: claimId, claimantId },
    });

    // 404 and not 403 even when the claim exists but belongs to another
    // student. Answering 403 would confirm that claim #7 is real, which is
    // enough to count other people's claims by probing ids.
    if (!claim) {
      throw new NotFoundException('No such claim.');
    }

    // There is nothing to answer until an admin has asked something (US 7).
    // 409: the request is well formed, it just does not fit the current state.
    if (claim.status !== ClaimStatus.INFO_REQUESTED) {
      throw new ConflictException(
        'There is no pending question on this claim.',
      );
    }

    claim.claimantReply = dto.reply;
    // Back to PENDING so the claim reappears in the admin's review queue.
    // Leaving it on INFO_REQUESTED would make the answer invisible, since the
    // admin filters that status as "waiting for the student".
    claim.status = ClaimStatus.PENDING;
    await this.claims.save(claim);

    this.logger.log(`Claim ${claim.id} answered by user ${claimantId}`);

    return {
      id: claim.id,
      status: claim.status,
      claimantReply: claim.claimantReply,
    };
  }
}
