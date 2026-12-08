import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { ItemType } from '../../entities/item.entity';

export class SearchItemsDto {
  // Free text, matched against the title and the description.
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(100)
  q?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  category?: string;

  @IsOptional()
  @IsIn([ItemType.LOST, ItemType.FOUND], {
    message: 'type must be LOST or FOUND.',
  })
  type?: ItemType;
}
