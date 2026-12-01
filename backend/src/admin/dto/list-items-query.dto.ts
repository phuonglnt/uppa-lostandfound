import { IsIn, IsOptional } from 'class-validator';
import { ITEM_STATUSES } from '../item-status';
import type { ItemStatus } from '../item-status';

export class ListItemsQueryDto {
  // Optional, and the default lives in the controller. A @Transform would not
  // help here: class-transformer only runs it for keys present in the query
  // string, so an absent "status" never reaches it.
  // @IsIn rejects anything outside the ENUM before the value becomes a SQL
  // parameter, which keeps the service from querying a status that cannot exist.
  @IsOptional()
  @IsIn(ITEM_STATUSES, {
    message: `status must be one of: ${ITEM_STATUSES.join(', ')}`,
  })
  status?: ItemStatus;
}
