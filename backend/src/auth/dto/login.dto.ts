import { Transform } from 'class-transformer';
import { IsEmail, IsString, IsNotEmpty } from 'class-validator';

export class LoginDto {
  // Normalised the same way as in RegisterDto, so that "Phuong@Univ-Pau.FR "
  // matches the row stored at registration time.
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail({}, { message: 'Invalid email address.' })
  email: string;

  // Only checked for presence. The minimum length belongs to registration:
  // enforcing it here would reject old accounts after a policy change, and
  // would leak the current password rules to anyone probing the endpoint.
  @IsString()
  @IsNotEmpty({ message: 'Password is required.' })
  password: string;
}
