import { INestApplication, ValidationPipe } from '@nestjs/common';

// Shared by main.ts and the end-to-end tests. Keeping this in one place is
// what makes the tests trustworthy: a prefix or a pipe configured only in
// main.ts would be missing under test, so the suite would exercise an
// application that does not exist in production.
export function configureApp(app: INestApplication): void {
  app.setGlobalPrefix('api');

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
