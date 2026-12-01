import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

// Mirrors the ENUM declared on the claims table in db/init.sql. The two must
// stay in step: synchronize is off, so TypeORM never reconciles them for us.
export enum ClaimStatus {
  PENDING = 'PENDING',
  INFO_REQUESTED = 'INFO_REQUESTED',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
}

@Entity('claims')
export class Claim {
  @PrimaryGeneratedColumn()
  id: number;

  // Plain integers rather than @ManyToOne relations on purpose. The items
  // table belongs to the other half of the project and has no entity yet;
  // declaring a second entity for it later would collide. Claims only ever
  // need the identifiers, so the foreign keys in the database are enough.
  @Column({ name: 'item_id' })
  itemId: number;

  @Column({ name: 'claimant_id' })
  claimantId: number;

  // What the student says to prove the item is theirs: a serial number, a
  // scratch, what was inside the bag. This is the whole basis the admin has
  // for deciding between several people claiming the same object.
  @Column({ name: 'proof_description', type: 'text' })
  proofDescription: string;

  // Filled in when the admin needs more detail (status INFO_REQUESTED, US 7).
  @Column({ name: 'admin_question', type: 'text', nullable: true })
  adminQuestion: string | null;

  // The student's answer to that question (US 4).
  @Column({ name: 'claimant_reply', type: 'text', nullable: true })
  claimantReply: string | null;

  // Why the claim was turned down, shown to the student (US 8).
  @Column({ name: 'rejection_reason', type: 'text', nullable: true })
  rejectionReason: string | null;

  @Column({ type: 'enum', enum: ClaimStatus, default: ClaimStatus.PENDING })
  status: ClaimStatus;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
