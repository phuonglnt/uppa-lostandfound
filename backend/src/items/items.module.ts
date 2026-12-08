import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { Item } from '../entities/item.entity';
import { ItemPhoto } from '../entities/item-photo.entity';
import { ItemsController } from './items.controller';
import { ItemsService } from './items.service';
import { ItemRemindersService } from './item-reminders.service';

@Module({
  imports: [TypeOrmModule.forFeature([Item, ItemPhoto]), AuthModule],
  controllers: [ItemsController],
  providers: [ItemsService, ItemRemindersService],
})
export class ItemsModule {}
