import { IsEnum } from 'class-validator';

export enum HandoffOutcome {
  RETURNED = 'RETURNED',
  NOT_RETURNED = 'NOT_RETURNED',
}

export class HandoffOutcomeDto {
  @IsEnum(HandoffOutcome)
  outcome: HandoffOutcome;
}
