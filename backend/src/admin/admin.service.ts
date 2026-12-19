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
import { UserWarning } from '../entities/user-warning.entity';
import { DeleteItemDto } from '../items/dto/delete-item.dto';
import { UpdateItemDto } from '../items/dto/update-item.dto';
import { MailService } from '../mail/mail.service';
import { RejectClaimDto } from './dto/reject-claim.dto';
import { RequestCorrectionDto } from './dto/request-correction.dto';
import { RequestInfoDto } from './dto/request-info.dto';
import { WarnUserDto } from './dto/warn-user.dto';
import { ItemStatus, MODERATABLE_STATUSES } from './item-status';

// The item columns moderation needs. private_note is included because this is
// the admin side: it is the note the finder wrote for cross-checking claims,
// and it must never appear in a student-facing response (see ClaimsService).
interface ModerationItemRow {
  id: number;
  title: string;
  category: string;
  description: string | null;
  type: 'LOST' | 'FOUND';
  location: string | null;
  item_date: string;
  private_note: string | null;
  status: ItemStatus;
  admin_feedback: string | null;
  user_id: number;
  author_email: string;
  created_at: Date;
}

// One claim as the admin sees it: everything in the claims table plus who
// filed it. Students get a narrower shape from ClaimsService.findMine.
interface AdminClaimRow {
  id: number;
  status: ClaimStatus;
  proof_description: string;
  admin_question: string | null;
  claimant_reply: string | null;
  rejection_reason: string | null;
  created_at: Date;
  claimant_id: number;
  claimant_email: string;
}

// One account as the moderation screens see it. The counts are what turn a
// list of names into something actionable: somebody filing claims at random
// accumulates rejections far faster than anyone with a real loss.
interface AdminUserRow {
  id: number;
  email: string;
  role: 'STUDENT' | 'ADMIN';
  is_verified: number;
  created_at: Date;
  claims_total: string;
  claims_rejected: string;
  items_total: string;
}

interface AdminWarningRow {
  id: number;
  reason: string;
  admin_email: string;
  created_at: Date;
}

// Everything approving a request needs in one row: the item owner, the
// requester and whether the item is still available.
interface ApprovalContactRow {
  title: string;
  item_type: 'LOST' | 'FOUND';
  item_status: ItemStatus;
  owner_email: string;
  claimant_email: string;
}

@Injectable()
export class AdminService {
  private readonly logger = new Logger(AdminService.name);

  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
    @InjectRepository(Claim)
    private readonly claims: Repository<Claim>,
    @InjectRepository(UserWarning)
    private readonly warnings: Repository<UserWarning>,
    private readonly mail: MailService,
  ) {}

  async updateItem(itemId: number, dto: UpdateItemDto) {
    const changes: { column: string; value: string }[] = [];
    if (dto.title !== undefined) changes.push({ column: 'title', value: dto.title });
    if (dto.category !== undefined) changes.push({ column: 'category', value: dto.category });
    if (dto.description !== undefined) {
      changes.push({ column: 'description', value: dto.description });
    }
    if (dto.location !== undefined) changes.push({ column: 'location', value: dto.location });
    if (dto.itemDate !== undefined) changes.push({ column: 'item_date', value: dto.itemDate });
    if (dto.privateNote !== undefined) {
      changes.push({ column: 'private_note', value: dto.privateNote });
    }
    if (changes.length === 0) {
      throw new BadRequestException('Provide at least one field to update.');
    }

    await this.dataSource.transaction(async (manager) => {
      const rows = await manager.query<
        Pick<ModerationItemRow, 'id' | 'status'>[]
      >('SELECT id, status FROM items WHERE id = ? FOR UPDATE', [itemId]);
      const item = rows.at(0);
      if (!item) {
        throw new NotFoundException('No such item.');
      }
      if (!['PENDING', 'TO_CORRECT', 'VALIDATED'].includes(item.status)) {
        throw new ConflictException(
          `An item with status ${item.status} can no longer be edited.`,
        );
      }

      const activeClaims = await manager.query<{ id: number }[]>(
        `SELECT id FROM claims
          WHERE item_id = ? AND status IN (?, ?, ?)
          LIMIT 1 FOR UPDATE`,
        [
          itemId,
          ClaimStatus.PENDING,
          ClaimStatus.INFO_REQUESTED,
          ClaimStatus.APPROVED,
        ],
      );
      if (activeClaims.length > 0) {
        throw new ConflictException(
          'Resolve active requests before editing this declaration.',
        );
      }

      const assignments = changes.map(({ column }) => `${column} = ?`);
      await manager.query(
        `UPDATE items
            SET ${assignments.join(', ')}, status = 'PENDING', admin_feedback = NULL
          WHERE id = ?`,
        [...changes.map(({ value }) => value), itemId],
      );
    });

    this.logger.log(
      `Item ${itemId} edited by an administrator and returned to review`,
    );
    return { id: itemId, status: 'PENDING' as const };
  }

  async deleteItem(itemId: number, dto: DeleteItemDto) {
    await this.dataSource.transaction(async (manager) => {
      const rows = await manager.query<
        Pick<ModerationItemRow, 'id' | 'status'>[]
      >('SELECT id, status FROM items WHERE id = ? FOR UPDATE', [itemId]);
      const item = rows.at(0);
      if (!item) {
        throw new NotFoundException('No such item.');
      }
      if (!['PENDING', 'TO_CORRECT', 'VALIDATED'].includes(item.status)) {
        throw new ConflictException(
          `An item with status ${item.status} cannot be removed.`,
        );
      }

      const activeClaims = await manager.query<{ id: number }[]>(
        `SELECT id FROM claims
          WHERE item_id = ? AND status IN (?, ?, ?)
          LIMIT 1 FOR UPDATE`,
        [
          itemId,
          ClaimStatus.PENDING,
          ClaimStatus.INFO_REQUESTED,
          ClaimStatus.APPROVED,
        ],
      );
      if (activeClaims.length > 0) {
        throw new ConflictException(
          'Remove or resolve active requests before removing this declaration.',
        );
      }

      await manager.query(
        `UPDATE items
            SET status = 'DELETED', delete_reason = ?, admin_feedback = NULL
          WHERE id = ?`,
        [dto.reason, itemId],
      );
    });

    this.logger.warn(
      `Item ${itemId} removed by an administrator: ${dto.reason}`,
    );
    return { id: itemId, status: 'DELETED' as const };
  }

  async deleteClaim(claimId: number) {
    await this.dataSource.transaction(async (manager) => {
      const rows = await manager.query<
        Pick<AdminClaimRow, 'id' | 'status'>[]
      >('SELECT id, status FROM claims WHERE id = ? FOR UPDATE', [claimId]);
      const claim = rows.at(0);
      if (!claim) {
        throw new NotFoundException('No such claim.');
      }
      if (claim.status === ClaimStatus.APPROVED) {
        throw new ConflictException(
          'An approved request cannot be deleted.',
        );
      }

      await manager.query('DELETE FROM claims WHERE id = ?', [claimId]);
    });

    this.logger.warn(`Claim ${claimId} deleted by an administrator`);
    return { id: claimId, deleted: true };
  }

  async findItems(status: ItemStatus) {
    const rows = await this.dataSource.query<ModerationItemRow[]>(
      `SELECT i.id, i.title, i.category, i.description, i.type, i.location,
              i.item_date, i.private_note, i.status, i.admin_feedback,
              i.user_id, i.created_at, u.email AS author_email
         FROM items i
         JOIN users u ON u.id = i.user_id
        WHERE i.status = ?
        ORDER BY i.created_at ASC`,
      [status],
    );

    // Oldest first, unlike the student views: a moderation queue is work to
    // get through, so the declaration that has been waiting longest comes up
    // first rather than the newest one.
    return rows.map((row) => ({
      id: row.id,
      title: row.title,
      category: row.category,
      description: row.description,
      type: row.type,
      location: row.location,
      itemDate: row.item_date,
      privateNote: row.private_note,
      status: row.status,
      adminFeedback: row.admin_feedback,
      authorId: row.user_id,
      authorEmail: row.author_email,
      createdAt: row.created_at,
    }));
  }

  async validateItem(itemId: number) {
    const item = await this.loadModeratableItem(itemId);

    // admin_feedback is cleared along with the approval: leaving an old
    // correction request on a validated declaration would show the student a
    // complaint about something they already fixed.
    await this.dataSource.query(
      `UPDATE items SET status = 'VALIDATED', admin_feedback = NULL
        WHERE id = ?`,
      [itemId],
    );

    this.logger.log(`Item ${itemId} validated (was ${item.status})`);

    return { id: itemId, status: 'VALIDATED' as ItemStatus };
  }

  async requestCorrection(itemId: number, dto: RequestCorrectionDto) {
    const item = await this.loadModeratableItem(itemId);

    await this.dataSource.query(
      `UPDATE items SET status = 'TO_CORRECT', admin_feedback = ?
        WHERE id = ?`,
      [dto.reason, itemId],
    );

    this.logger.log(
      `Item ${itemId} sent back for correction (was ${item.status})`,
    );

    return {
      id: itemId,
      status: 'TO_CORRECT' as ItemStatus,
      adminFeedback: dto.reason,
    };
  }

  async findItemClaims(itemId: number) {
    const itemRows = await this.dataSource.query<
      Pick<
        ModerationItemRow,
        'id' | 'title' | 'private_note' | 'status' | 'type'
      >[]
    >('SELECT id, title, private_note, status, type FROM items WHERE id = ?', [
      itemId,
    ]);
    const item = itemRows.at(0);

    if (!item) {
      throw new NotFoundException('No such item.');
    }

    // The requester's email lets the admin follow up with a real person and
    // distinguish multiple claims or finding reports.
    const claimRows = await this.dataSource.query<AdminClaimRow[]>(
      `SELECT c.id, c.status, c.proof_description, c.admin_question,
              c.claimant_reply, c.rejection_reason, c.created_at,
              c.claimant_id, u.email AS claimant_email
         FROM claims c
         JOIN users u ON u.id = c.claimant_id
        WHERE c.item_id = ?
        ORDER BY c.created_at ASC`,
      [itemId],
    );

    // privateNote is returned here and nowhere else. It is the finder's own
    // description of the object, the only thing the competing proofs can be
    // checked against (US 6), so it is readable by the admin alone.
    return {
      item: {
        id: item.id,
        title: item.title,
        type: item.type,
        status: item.status,
        privateNote: item.private_note,
      },
      claims: claimRows.map((row) => ({
        id: row.id,
        status: row.status,
        proofDescription: row.proof_description,
        adminQuestion: row.admin_question,
        claimantReply: row.claimant_reply,
        rejectionReason: row.rejection_reason,
        claimantId: row.claimant_id,
        claimantEmail: row.claimant_email,
        createdAt: row.created_at,
      })),
    };
  }

  async requestInfo(claimId: number, dto: RequestInfoDto) {
    const claim = await this.claims.findOne({ where: { id: claimId } });

    if (!claim) {
      throw new NotFoundException('No such claim.');
    }

    // Only a claim still under review can be questioned. Asking again while
    // the student has not answered yet would overwrite the first question,
    // and a decided claim (APPROVED / REJECTED) must not reopen.
    if (claim.status !== ClaimStatus.PENDING) {
      throw new ConflictException(
        `A claim with status ${claim.status} cannot be questioned.`,
      );
    }

    claim.adminQuestion = dto.question;
    // INFO_REQUESTED means "waiting for the student". ClaimsService.reply puts
    // it back to PENDING once they answer, which is what returns it to this
    // queue.
    claim.status = ClaimStatus.INFO_REQUESTED;
    await this.claims.save(claim);

    this.logger.log(`Claim ${claimId} sent back to its author for details`);

    return {
      id: claim.id,
      status: claim.status,
      adminQuestion: claim.adminQuestion,
    };
  }

  async findUsers() {
    // Counted with subqueries rather than JOIN + GROUP BY: joining two
    // one-to-many relations at once multiplies the rows, and the totals come
    // out wrong in a way that looks plausible.
    const rows = await this.dataSource.query<AdminUserRow[]>(
      `SELECT u.id, u.email, u.role, u.is_verified, u.created_at,
              (SELECT COUNT(*) FROM claims c WHERE c.claimant_id = u.id)
                AS claims_total,
              (SELECT COUNT(*) FROM claims c
                 WHERE c.claimant_id = u.id AND c.status = 'REJECTED')
                AS claims_rejected,
              (SELECT COUNT(*) FROM items i WHERE i.user_id = u.id)
                AS items_total
         FROM users u
        ORDER BY claims_rejected DESC, u.created_at ASC`,
      [],
    );

    // COUNT() comes back as a string from the MySQL driver, because a count
    // can exceed what a JavaScript number holds exactly. These cannot, so
    // they are converted once here instead of in every template.
    return rows.map((row) => ({
      id: row.id,
      email: row.email,
      role: row.role,
      isVerified: Boolean(row.is_verified),
      createdAt: row.created_at,
      claimsTotal: Number(row.claims_total),
      claimsRejected: Number(row.claims_rejected),
      itemsTotal: Number(row.items_total),
    }));
  }

  async warnUser(userId: number, adminId: number, dto: WarnUserDto) {
    const rows = await this.dataSource.query<
      { id: number; email: string; role: string }[]
    >('SELECT id, email, role FROM users WHERE id = ?', [userId]);
    const user = rows.at(0);

    if (!user) {
      throw new NotFoundException('No such user.');
    }

    // Warning an administrator is almost always a misclick, and the one
    // sending it is an administrator too.
    if (user.role === 'ADMIN') {
      throw new ConflictException('An administrator cannot be warned.');
    }

    // Unlike the approval email, this one is the entire action: if it does
    // not go out, nothing has happened, so the failure is reported rather
    // than swallowed.
    await this.mail.sendWarning(user.email, dto.reason);
    await this.warnings.save(
      this.warnings.create({ userId, adminId, reason: dto.reason }),
    );

    this.logger.warn(`User ${user.email} warned: ${dto.reason}`);

    return { id: user.id, email: user.email, warned: true };
  }

  async findUserWarnings(userId: number) {
    const rows = await this.dataSource.query<AdminWarningRow[]>(
      `SELECT w.id, w.reason, w.created_at, admin.email AS admin_email
         FROM user_warnings w
         JOIN users admin ON admin.id = w.admin_id
        WHERE w.user_id = ?
        ORDER BY w.created_at DESC, w.id DESC`,
      [userId],
    );

    return rows.map((row) => ({
      id: row.id,
      reason: row.reason,
      adminEmail: row.admin_email,
      createdAt: row.created_at,
    }));
  }

  async approveClaim(claimId: number) {
    const claim = await this.claims.findOne({ where: { id: claimId } });
    if (!claim) {
      throw new NotFoundException('No such claim.');
    }

    // INFO_REQUESTED means the student still owes an answer; approving then
    // would skip the very check the question was asked for.
    if (claim.status !== ClaimStatus.PENDING) {
      throw new ConflictException(
        `A claim with status ${claim.status} cannot be approved.`,
      );
    }

    // Lock the item before the claim, matching admin edit/removal and claim
    // creation. A handoff cannot race with either operation.
    const contact = await this.dataSource.transaction(async (manager) => {
      const itemRows = await manager.query<
        Pick<ModerationItemRow, 'id' | 'status'>[]
      >('SELECT id, status FROM items WHERE id = ? FOR UPDATE', [claim.itemId]);
      const item = itemRows.at(0);
      if (!item) {
        throw new NotFoundException('No such item.');
      }
      if (item.status !== 'VALIDATED') {
        throw new ConflictException(
          `This item is ${item.status} and can no longer be awarded.`,
        );
      }

      const claimRows = await manager.query<
        Pick<AdminClaimRow, 'id' | 'status'>[]
      >('SELECT id, status FROM claims WHERE id = ? FOR UPDATE', [claimId]);
      const currentClaim = claimRows.at(0);
      if (!currentClaim) {
        throw new NotFoundException('No such claim.');
      }
      if (currentClaim.status !== ClaimStatus.PENDING) {
        throw new ConflictException(
          `A claim with status ${currentClaim.status} cannot be approved.`,
        );
      }

      const contactRows = await manager.query<ApprovalContactRow[]>(
        `SELECT i.title, i.type AS item_type, i.status AS item_status,
                owner.email AS owner_email,
                claimant.email AS claimant_email
           FROM claims c
           JOIN items i         ON i.id = c.item_id
           JOIN users owner     ON owner.id = i.user_id
           JOIN users claimant  ON claimant.id = c.claimant_id
          WHERE c.id = ?`,
        [claimId],
      );
      const contact = contactRows.at(0);
      if (!contact) {
        throw new NotFoundException('No such claim.');
      }

      // One transaction for the three writes. Without it a crash between them
      // could leave the claim APPROVED while the item stays open for claims,
      // or two students both holding an approved claim on the same object.
      await manager.update(Claim, claimId, {
        status: ClaimStatus.APPROVED,
        rejectionReason: null,
      });

      await manager.query(`UPDATE items SET status = 'CLAIMED' WHERE id = ?`, [
        claim.itemId,
      ]);

      // Everyone else competing for the same object is turned down in the same
      // breath, so nobody is left waiting on a claim that can never succeed.
      await manager.query(
        `UPDATE claims
            SET status = 'REJECTED',
                rejection_reason = 'Another claim on this item was approved.'
          WHERE item_id = ?
            AND id <> ?
            AND status IN ('PENDING', 'INFO_REQUESTED')`,
        [claim.itemId, claimId],
      );
      return contact;
    });

    this.logger.log(`Claim ${claimId} approved, item ${claim.itemId} closed`);

    // Sent after the commit, never inside the transaction: an email cannot be
    // rolled back. A failure here must not undo a decision the admin made, so
    // it is logged and the response still reports success (same reasoning as
    // in AuthService.register).
    try {
      if (contact.item_type === 'LOST') {
        await this.mail.sendFoundReportApproved(
          contact.claimant_email,
          contact.title,
          contact.owner_email,
        );
      } else {
        await this.mail.sendClaimApproved(
          contact.claimant_email,
          contact.title,
          contact.owner_email,
        );
      }
    } catch (error) {
      this.logger.error(
        `Could not email the approval to ${contact.claimant_email}`,
        error as Error,
      );
    }

    return {
      id: claimId,
      status: ClaimStatus.APPROVED,
      itemId: claim.itemId,
      itemStatus: 'CLAIMED' as ItemStatus,
      claimantEmail: contact.claimant_email,
      finderEmail: contact.owner_email,
    };
  }

  async rejectClaim(claimId: number, dto: RejectClaimDto) {
    const claim = await this.claims.findOne({ where: { id: claimId } });
    if (!claim) {
      throw new NotFoundException('No such claim.');
    }

    // A claim can be turned down whether or not the student answered the
    // follow-up question, but a decided claim stays decided.
    if (
      claim.status !== ClaimStatus.PENDING &&
      claim.status !== ClaimStatus.INFO_REQUESTED
    ) {
      throw new ConflictException(
        `A claim with status ${claim.status} cannot be rejected.`,
      );
    }

    claim.status = ClaimStatus.REJECTED;
    claim.rejectionReason = dto.reason;
    await this.claims.save(claim);

    // The item is deliberately left untouched: one rejected claim says nothing
    // about the others, and the object stays open for the real owner.
    this.logger.log(`Claim ${claimId} rejected`);

    return {
      id: claim.id,
      status: claim.status,
      rejectionReason: claim.rejectionReason,
    };
  }

  // Shared by both moderation actions: find the item and refuse the ones that
  // are past moderation, so each public method states only its own rule.
  private async loadModeratableItem(itemId: number) {
    const rows = await this.dataSource.query<
      Pick<ModerationItemRow, 'id' | 'status'>[]
    >('SELECT id, status FROM items WHERE id = ?', [itemId]);
    const item = rows.at(0);

    if (!item) {
      throw new NotFoundException('No such item.');
    }

    if (!MODERATABLE_STATUSES.includes(item.status)) {
      throw new ConflictException(
        `An item with status ${item.status} can no longer be moderated.`,
      );
    }

    return item;
  }
}
