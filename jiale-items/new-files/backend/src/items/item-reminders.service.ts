import { Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThanOrEqual, Repository } from 'typeorm';
import { Item, ItemStatus, ItemType } from '../entities/item.entity';

const TEN_DAYS_MS = 10 * 24 * 60 * 60 * 1000;

@Injectable()
export class ItemRemindersService {
  constructor(@InjectRepository(Item) private readonly items: Repository<Item>) {}

  @Cron(CronExpression.EVERY_HOUR)
  async issueDueReminders(): Promise<void> {
    const cutoff = new Date(Date.now() - TEN_DAYS_MS);
    await this.items.update(
      {
        type: ItemType.FOUND,
        status: ItemStatus.VALIDATED,
        createdAt: LessThanOrEqual(cutoff),
        reminderSent: false,
      },
      { reminderSent: true },
    );
  }
}
