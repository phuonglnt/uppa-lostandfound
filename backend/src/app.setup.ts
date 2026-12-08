import { INestApplication, ValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { join } from 'node:path';

// Shared by main.ts and the end-to-end tests. Keeping this in one place is
// what makes the tests trustworthy: a prefix or a pipe configured only in
// main.ts would be missing under test, so the suite would exercise an
// application that does not exist in production.
export function configureApp(app: INestApplication): void {
  app.setGlobalPrefix('api');

  // Uploaded pictures are served straight from disk, outside the /api prefix.
  // Everything under this directory arrived from a browser, so it is served
  // as inert static content and never executed.
  (app as NestExpressApplication).useStaticAssets(
    join(process.cwd(), 'uploads'),
    { prefix: '/uploads/' },
  );

  app.useGlobalPipes(
    new ValidationPipe({
      // Strip any property the DTO does not declare.
      whitelist: true,
      // And reject the request outright instead of ignoring it silently, so
      // an attempt to inject a field such as claimantId is visible.
      forbidNonWhitelisted: true,
      // Let @Transform run and turn query strings into numbers.
      transform: true,
    }),
  );
}
