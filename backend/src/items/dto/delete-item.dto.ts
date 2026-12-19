import { Transform } from 'class-transformer';
import { IsString, MaxLength, MinLength } from 'class-validator';

export class DeleteItemDto {
  // A declaration is kept with status DELETED rather than removed, so the
  // history survives and any existing claims still point at it.
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(10, { message: 'Say why you are removing it, in at least 10 characters.' })
  @MaxLength(1000)
  reason: string;
}
