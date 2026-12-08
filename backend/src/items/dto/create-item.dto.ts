import { Transform } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { ItemType } from '../../entities/item.entity';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

// Multipart sends every field as a string, so nothing here may rely on JSON
// types. The date arrives as "2026-11-28" and stays a string all the way to
// the DATE column.
export class CreateItemDto {
  @Transform(trim)
  @IsString()
  @MinLength(3, { message: 'The title must be at least 3 characters long.' })
  @MaxLength(255)
  title: string;

  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  category: string;

  @IsEnum(ItemType, { message: 'type must be LOST or FOUND.' })
  type: ItemType;

  @IsDateString({}, { message: 'itemDate must be a date, as YYYY-MM-DD.' })
  itemDate: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(2000)
  description?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(255)
  location?: string;

  // Only meaningful on a found object: it is what the administrator checks
  // competing claims against. Accepted on a lost declaration too, where it is
  // simply never read.
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(2000)
  privateNote?: string;
}
