# Items, photo upload, search and reminders

This bundle implements declarations, photo uploads and replacement, catalogue
search and in-app reminders for UPPA Lost & Found.

Everything below is relative to the repository root.

## What is here

```
new-files/       files that do not exist in the repository yet — copy them as they are
shared-files.patch   the edits to files that already exist and belong to both halves
```

### New files

| Path | What it does |
|---|---|
| `backend/src/entities/item.entity.ts` | maps the `items` table |
| `backend/src/entities/item-photo.entity.ts` | maps `item_photos` |
| `backend/src/items/upload.config.ts` | Multer: where files land, size and type limits |
| `backend/src/items/dto/*.ts` | validation for create, update, search and withdraw |
| `backend/src/items/items.service.ts` | the rules |
| `backend/src/items/items.controller.ts` | API endpoints |
| `backend/src/items/item-reminders.service.ts` | hourly check for ten-day reminders |
| `backend/src/items/items.service.spec.ts` | tests for search, private fields, reminders and photo replacement |
| `backend/src/items/items.module.ts` | wiring |
| `frontend/src/views/DeclareItemView.vue` | the declaration form, with photo previews |
| `frontend/src/views/MyItemsView.vue` | your declarations, photo replacement, withdrawals and reminders |

### Shared files

`shared-files.patch` touches ten files that both halves of the project use.
Read it rather than applying it blindly — three of them (`app.module.ts`,
`router/index.ts`, `App.vue`) only need a few lines inserted, and applying a
patch over a file that has moved on will conflict.

```sh
git apply --stat shared-files.patch    # what it would change
git apply --check shared-files.patch   # whether it still applies cleanly
git apply shared-files.patch           # apply it
```

The backend needs `@nestjs/mapped-types`, `@nestjs/schedule` and the
`@types/multer` dev dependency. Install any missing dependency and refresh the
backend lockfile after applying the patch. Keep a single
`ScheduleModule.forRoot()` registration in the root app module.

## Endpoints

| Method | Path | Who | Notes |
|---|---|---|---|
| GET | `/api/items` | anyone | validated items only; filters `q`, `category`, `type`, `page`, `pageSize` |
| GET | `/api/items/:id` | anyone | never returns `private_note` |
| GET | `/api/items/mine` | signed in | own non-withdrawn declarations, with `adminFeedback`, `privateNote` and `reminderSent` |
| POST | `/api/items` | signed in | `multipart/form-data` with `photos` |
| PATCH | `/api/items/:id` | owner | text fields while PENDING or TO_CORRECT |
| PATCH | `/api/items/:id/photos` | owner | replaces the complete photo set while PENDING or TO_CORRECT and queues review |
| DELETE | `/api/items/:id` | owner | needs a reason; marks DELETED |

The catalogue sends `page` starting at 1 and receives
`{ items, total, page, pageSize }`. The default page size is 20 and the
maximum is 100. Results are ordered newest first, with descending ID breaking
ties. Calls omitting both pagination parameters retain the array response.

## Four decisions worth keeping

**Photos go on disk, the database keeps the path.** Storing images as BLOBs
makes every query that touches the table heavier, and a web server streams a
file far better than an application can. They land in `backend/uploads/`,
served at `/uploads/...`.

**The server names the file, not the browser.** The name the browser sends
can contain `../`, a null byte, or simply collide with another upload. A
random name and an extension derived from an allowed MIME type avoid all
three. Multer accepts JPEG, PNG and WebP requests, capped at 5 MB per file and
six files per request.

**Multer writes the files to disk before the handler runs.** So a request
that is rejected afterwards — a found object with only one photo, say — has
to delete them itself, or `uploads/` fills with orphans nothing references.
`ItemsService.create` does that. It is easy to miss.

**Withdrawing marks the row DELETED instead of removing it.** The `claims`
table has a foreign key pointing at `items`; deleting the row for real would
make a student's claim vanish with no explanation.

## The photo rule

A found object needs at least two photos, front and back: that is what lets
an administrator tell two similar wallets apart when several people claim the
same one. A lost object needs one — its owner no longer has it in hand.

On the My declarations page, the owner can submit a complete new set while
the declaration is waiting for review or needs correction. The backend
applies the same photo limits and keeps the previous set until the database
transaction succeeds. The declaration returns to the review queue.

## private_note

The finder can leave a detail that administrators use to evaluate claims.
Keeping it out of public responses prevents claimants from copying that
detail into their proof.

It is available to administrators and to the declarer via
`/api/items/mine`. Public catalogue and detail responses omit it, as covered
by the tests.

## Ten-day reminders

An hourly scheduled job uses the existing `reminder_sent` column. A found
declaration qualifies when at least ten days have passed since it was created
and its status is still `VALIDATED`. The note appears on the declarer's My
declarations page while the item remains listed. Each qualifying row is marked
once. This reminder is delivered in the app.

## Verification

Run `npm test -- items.service.spec.ts` from the backend after integration. The
tests cover the pagination contract, private fields, reminder cutoff and
photo replacement, including permissions and database failure cleanup.
