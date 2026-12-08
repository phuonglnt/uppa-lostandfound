import { Transform } from 'class-transformer';
import { IsString, MaxLength, MinLength } from 'class-validator';

export class DeleteItemDto {
  // US: a student withdrawing a declaration says why. The row is kept with
  // status DELETED rather than removed, so the history survives and any claim
  // already filed still points at something.
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(10, { message: 'Say why you are removing it, in at least 10 characters.' })
  @MaxLength(1000)
  reason: string;
}
