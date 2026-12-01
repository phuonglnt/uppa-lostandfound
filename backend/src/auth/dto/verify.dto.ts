import { IsString, Matches } from 'class-validator';

export class VerifyDto {
  // The token is produced by randomBytes(32).toString('hex'), so it is always
  // exactly 64 lowercase hexadecimal characters. The pattern pins the length
  // as well as the alphabet, which keeps malformed input from ever reaching a
  // database query.
  @IsString()
  @Matches(/^[0-9a-f]{64}$/, { message: 'Invalid activation token.' })
  token: string;
}
