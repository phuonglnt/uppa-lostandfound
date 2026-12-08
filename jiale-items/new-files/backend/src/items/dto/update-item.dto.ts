import { PartialType, OmitType } from '@nestjs/mapped-types';
import { CreateItemDto } from './create-item.dto';

// Every field optional, except the type: changing a found object into a lost
// one after the fact would invalidate the photo rules and any claim already
// filed against it.
export class UpdateItemDto extends PartialType(
  OmitType(CreateItemDto, ['type'] as const),
) {}
