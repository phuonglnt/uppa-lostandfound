// The statuses declared on the items table in db/init.sql. Kept as a plain
// union instead of a TypeORM entity: the items table belongs to the other half
// of the project, and two entities mapping one table would collide. Admin
// moderation only ever reads a few columns and writes status / admin_feedback.
export const ITEM_STATUSES = [
  'PENDING',
  'VALIDATED',
  'TO_CORRECT',
  'CLAIMED',
  'RECOVERED',
  'ARCHIVED',
  'DELETED',
] as const;

export type ItemStatus = (typeof ITEM_STATUSES)[number];

// A declaration can still be moderated while it is waiting for a first review
// or has been sent back for correction. Once it is CLAIMED or RECOVERED the
// story is over and moderation must not reopen it.
export const MODERATABLE_STATUSES: ItemStatus[] = ['PENDING', 'TO_CORRECT'];
