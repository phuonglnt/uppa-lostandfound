import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { Claim, ClaimStatus } from '../entities/claim.entity';
import { CreateClaimDto } from './dto/create-claim.dto';
import { ReplyClaimDto } from './dto/reply-claim.dto';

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
    // Parameterised query: the "?" is sent separately from the value, so a
    // crafted itemId cannot be read as SQL. Never build this by string
    // concatenation.
    const rows = await this.dataSource.query<ItemRow[]>(
      'SELECT id, type, status, user_id FROM items WHERE id = ?',
      [dto.itemId],
    );
    const item = rows.at(0);

    if (!item) {
      throw new NotFoundException('No such item.');
    }

    // Claiming means "this found object is mine". A LOST declaration is
    // someone looking for their own property, so there is nothing to claim.
    if (item.type !== 'FOUND') {
      throw new BadRequestException('Only a found item can be claimed.');
    }

    // PENDING means an admin has not reviewed the declaration yet, and
    // CLAIMED / RECOVERED / ARCHIVED mean the story is over. Only a validated
    // item is open for claims (US 5 validates, US 3 claims).
    if (item.status !== 'VALIDATED') {
      throw new BadRequestException(
        'This item is not open for claims at the moment.',
      );
    }

    if (item.user_id === claimantId) {
      throw new BadRequestException(
        'You cannot claim an item you declared yourself.',
      );
    }

    // One claim per person per item. Without this, a student could bury the
    // admin under duplicates and make the comparison in US 6 unreadable.
    // Extra detail belongs in claimantReply (US 4), not in a second claim.
    const existing = await this.claims.findOne({
      where: { itemId: dto.itemId, claimantId },
    });
    if (existing) {
      throw new ConflictException(
        'You have already submitted a claim for this item.',
      );
    }

    const claim = await this.claims.save(
      this.claims.create({
        itemId: dto.itemId,
        claimantId,
        proofDescription: dto.proofDescription,
        status: ClaimStatus.PENDING,
      }),
    );

    this.logger.log(`Claim ${claim.id} filed on item ${claim.itemId}`);

    // The item owner's identity is never returned: the two parties only learn
    // about each other once the admin approves the claim (US 8).
    return {
      id: claim.id,
      itemId: claim.itemId,
      status: claim.status,
      createdAt: claim.createdAt,
    };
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
      status: row.status,
      proofDescription: row.proof_description,
      adminQuestion: row.admin_question,
      claimantReply: row.claimant_reply,
      rejectionReason: row.rejection_reason,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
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
