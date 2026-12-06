import { Transform } from 'class-transformer';
import { IsString, MaxLength, MinLength } from 'class-validator';

export class WarnUserDto {
  // The student reads this and nothing else, so a warning with no usable
  // reason is worse than none: it tells somebody they did wrong without
  // telling them what to stop doing.
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(20, {
    message: 'Say what the problem is, in at least 20 characters.',
  })
  @MaxLength(1000, { message: 'The warning is limited to 1000 characters.' })
  reason: string;
}
