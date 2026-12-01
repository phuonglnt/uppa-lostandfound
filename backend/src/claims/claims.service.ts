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

// The handful of item columns the claim rules need. Read with a raw query
// rather than through an entity, because the items table belongs to the other
// half of the project (see the comment in claim.entity.ts).
interface ItemRow {
  id: number;
  type: 'LOST' | 'FOUND';
  status: string;
  user_id: number;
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
}
