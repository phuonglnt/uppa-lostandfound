import { Transform } from 'class-transformer';
import { IsString, MaxLength, MinLength } from 'class-validator';

export class ReplyClaimDto {
  // The student's answer to the question the admin attached to the claim.
  // Same reasoning as proofDescription: too short to be useful is a business
  // problem, not a formatting one.
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(10, { message: 'Your answer must be at least 10 characters long.' })
  @MaxLength(2000, { message: 'Your answer is limited to 2000 characters.' })
  reply: string;
}
