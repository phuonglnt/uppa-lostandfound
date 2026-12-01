import { Transform } from 'class-transformer';
import { IsString, MaxLength, MinLength } from 'class-validator';

export class RejectClaimDto {
  // Shown to the student, so a rejection always comes with something they can
  // read and understand (US 8). "No" on its own is not a decision anyone can
  // act on or contest.
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(15, {
    message: 'Give a reason for the rejection, in at least 15 characters.',
  })
  @MaxLength(1000, { message: 'The reason is limited to 1000 characters.' })
  reason: string;
}
