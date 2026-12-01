import { Transform } from 'class-transformer';
import { IsString, MaxLength, MinLength } from 'class-validator';

export class RequestInfoDto {
  // The question the student has to answer (US 7). Long enough to be a real
  // question: "details?" tells the claimant nothing about what is missing.
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(15, {
    message: 'Ask a complete question, in at least 15 characters.',
  })
  @MaxLength(1000, { message: 'The question is limited to 1000 characters.' })
  question: string;
}
