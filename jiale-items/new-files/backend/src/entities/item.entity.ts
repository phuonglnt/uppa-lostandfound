import {
  Column,
  CreateDateColumn,
  Entity,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { ItemPhoto } from './item-photo.entity';

export enum ItemType {
  LOST = 'LOST',
  FOUND = 'FOUND',
}

// Mirrors the ENUM on the items table in db/init.sql.
export enum ItemStatus {
  PENDING = 'PENDING',
  VALIDATED = 'VALIDATED',
  TO_CORRECT = 'TO_CORRECT',
  CLAIMED = 'CLAIMED',
  RECOVERED = 'RECOVERED',
  ARCHIVED = 'ARCHIVED',
  DELETED = 'DELETED',
}

@Entity('items')
export class Item {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  title: string;

  @Column()
  category: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ type: 'enum', enum: ItemType })
  type: ItemType;

  @Column({ type: 'varchar', length: 255, nullable: true })
  location: string | null;

  @Column({ name: 'item_date', type: 'date' })
  itemDate: string;

  // Written by whoever found the object, and read by administrators alone.
  // It is the detail claimants must not know, because the competing proofs
  // are checked against it.
  @Column({ name: 'private_note', type: 'text', nullable: true })
  privateNote: string | null;

  @Column({ type: 'enum', enum: ItemStatus, default: ItemStatus.PENDING })
  status: ItemStatus;

  @Column({ name: 'admin_feedback', type: 'text', nullable: true })
  adminFeedback: string | null;

  @Column({ name: 'delete_reason', type: 'text', nullable: true })
  deleteReason: string | null;

  @Column({ name: 'reminder_sent', default: false })
  reminderSent: boolean;

  @Column({ name: 'user_id' })
  userId: number;

  // cascade on insert lets a declaration and its photos be saved in one call,
  // inside one transaction, so an item can never exist without its pictures.
  @OneToMany(() => ItemPhoto, (photo) => photo.item, { cascade: ['insert'] })
  photos: ItemPhoto[];

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
