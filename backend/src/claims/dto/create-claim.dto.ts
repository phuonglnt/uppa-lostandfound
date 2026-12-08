import { Transform } from 'class-transformer';
import {
  IsInt,
  IsPositive,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateClaimDto {
  // The found item being claimed, or the lost item a student says they found.
  // There is deliberately no claimantId here: it comes from the verified
  // token, so nobody can submit a request in somebody else's name.
  @IsInt({ message: 'itemId must be an integer.' })
  @IsPositive({ message: 'itemId must be a positive integer.' })
  itemId: number;

  // For a found item, this explains why it belongs to the student. For a lost
  // item, it describes where and when the student found it. The admin needs
  // enough detail to decide whether to share the owner's contact.
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(20, {
    message:
      'Provide at least 20 characters describing your proof or where you found the item.',
  })
  @MaxLength(2000, {
    message: 'Proof description is limited to 2000 characters.',
  })
  proofDescription: string;
}
