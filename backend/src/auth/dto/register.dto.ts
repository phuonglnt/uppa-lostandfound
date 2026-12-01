import { IsEmail, IsString, Matches, MinLength } from 'class-validator';
import { Transform } from 'class-transformer';

export class RegisterDto {
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail({}, { message: 'Invalid email address.' })
  @Matches(/@univ-pau\.fr$/, {
    message: 'Only accept email @univ-pau.fr.',
  })
  email: string;

  @IsString()
  @MinLength(10, { message: 'Password must be at least 10 characters long.' })
  password: string;
}