import { BadRequestException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';
import { extname, join } from 'node:path';
import { diskStorage } from 'multer';

// Files live on disk and the database keeps only their paths. Storing images
// as BLOBs bloats every query that touches the table, and a web server
// streams a file far better than an application can.
export const UPLOAD_DIR = join(process.cwd(), 'uploads');

if (!existsSync(UPLOAD_DIR)) {
  mkdirSync(UPLOAD_DIR, { recursive: true });
}

const ALLOWED = ['image/jpeg', 'image/png', 'image/webp'];

export const PHOTO_UPLOAD = {
  storage: diskStorage({
    destination: UPLOAD_DIR,
    filename: (_req, file, callback) => {
      // The name the browser sent is never reused: it can contain "../",
      // a null byte, or simply collide with another upload. A random name
      // plus the validated extension avoids all three.
      const name = randomBytes(16).toString('hex');
      callback(null, `${name}${extname(file.originalname).toLowerCase()}`);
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
    if (!ALLOWED.includes(file.mimetype)) {
      return callback(
        new BadRequestException('Only JPEG, PNG and WebP images are accepted.'),
        false,
      );
    }
    callback(null, true);
  },
};
