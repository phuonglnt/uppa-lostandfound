import { BadRequestException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { diskStorage, memoryStorage } from 'multer';

// Files live on disk and the database keeps only their paths. Storing images
// as BLOBs bloats every query that touches the table, and a web server
// streams a file far better than an application can.
export const UPLOAD_DIR = join(process.cwd(), 'uploads');

if (!existsSync(UPLOAD_DIR)) {
  mkdirSync(UPLOAD_DIR, { recursive: true });
}

const EXTENSIONS: ReadonlyMap<string, string> = new Map([
  ['image/jpeg', '.jpg'],
  ['image/png', '.png'],
  ['image/webp', '.webp'],
]);

export function newPhotoFilename(mimetype: string): string {
  const extension = EXTENSIONS.get(mimetype);
  if (!extension) {
    throw new BadRequestException('Only JPEG, PNG and WebP images are accepted.');
  }
  return `${randomBytes(16).toString('hex')}${extension}`;
}

export const PHOTO_UPLOAD = {
  storage: diskStorage({
    destination: UPLOAD_DIR,
    filename: (_req, file, callback) => {
      callback(null, newPhotoFilename(file.mimetype));
    },
  }),
  limits: {
    fileSize: 5 * 1024 * 1024,
    // Without a ceiling, one request could open thousands of file handles.
    files: 6,
  },
  fileFilter: (
    _req: unknown,
    file: { mimetype: string },
    callback: (error: Error | null, accept: boolean) => void,
  ) => {
    // The browser supplies this header, so it is a convenience check, not a
    // guarantee. Treat everything under uploads/ as untrusted: it is served
    // as a static file and never executed.
    if (!EXTENSIONS.has(file.mimetype)) {
      return callback(
        new BadRequestException('Only JPEG, PNG and WebP images are accepted.'),
        false,
      );
    }
    callback(null, true);
  },
};

// Keep replacements off disk until the owner and declaration state are checked.
export const PHOTO_REPLACEMENT_UPLOAD = { ...PHOTO_UPLOAD, storage: memoryStorage() };
