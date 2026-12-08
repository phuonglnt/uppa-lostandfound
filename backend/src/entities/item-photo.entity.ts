import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Item } from './item.entity';

@Entity('item_photos')
export class ItemPhoto {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'item_id' })
  itemId: number;

  // A path such as /uploads/ab12....jpg, served by the backend. The file
  // itself never goes in the database: rows stay small and the web server
  // streams the image far better than an application can.
  @Column({ name: 'photo_url', length: 500 })
  photoUrl: string;

  // 'front' and 'back' for a found object, 'main' for a lost one.
  @Column({ type: 'varchar', length: 50, nullable: true })
  label: string | null;

  @ManyToOne(() => Item, (item) => item.photos, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'item_id' })
  item: Item;
}
