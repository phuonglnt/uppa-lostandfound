import { Transform } from 'class-transformer';
import {
  IsInt,
  IsPositive,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateClaimDto {
  // Which found item is being claimed. There is deliberately no claimantId
  // here: it comes from the verified token, so nobody can file a claim in
  // somebody else's name.
  @IsInt({ message: 'itemId must be an integer.' })
  @IsPositive({ message: 'itemId must be a positive integer.' })
  itemId: number;

  // A minimum length is a real business rule, not red tape: the admin decides
  // between competing claims on this text alone, and "it is mine" decides
  // nothing. The maximum keeps a single request from filling the column.
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(20, {
    message:
      'Describe your proof in at least 20 characters (serial number, marks, contents).',
  })
  @MaxLength(2000, { message: 'Proof description is limited to 2000 characters.' })
  proofDescription: string;
}
