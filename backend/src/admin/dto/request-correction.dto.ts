import { Transform } from 'class-transformer';
import { IsString, MaxLength, MinLength } from 'class-validator';

export class RequestCorrectionDto {
  // The student sees this text and has to act on it, so "no" or "wrong" is
  // not an acceptable answer. The minimum forces an actionable sentence.
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(15, {
    message: 'Explain what has to be corrected, in at least 15 characters.',
  })
  @MaxLength(1000, { message: 'The reason is limited to 1000 characters.' })
  reason: string;
}
