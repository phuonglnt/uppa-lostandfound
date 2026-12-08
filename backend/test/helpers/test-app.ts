import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { MailService } from '../../src/mail/mail.service';
import { MailStub } from './mail.stub';

// The environment is set in helpers/env.ts, which jest-e2e.json loads
// through setupFiles so that it runs before AppModule is imported.

export interface TestContext {
  app: INestApplication;
  dataSource: DataSource;
  mail: MailStub;
}

export async function createTestApp(): Promise<TestContext> {
  const mail = new MailStub();

  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  })
    // Replaces the real provider everywhere it is injected, in AuthService and
    // AdminService alike, without either of them knowing.
    .overrideProvider(MailService)
    .useValue(mail)
    .compile();

  const app = moduleRef.createNestApplication();
  // Exactly the configuration main.ts applies, so routes answer under /api and
  // the validation rules under test are the ones that ship.
  configureApp(app);
  await app.init();

  return { app, dataSource: app.get(DataSource), mail };
}

// Empties the tables between test files. TRUNCATE is refused while a foreign
// key points at the table, so the checks come off for the duration; the order
// still goes children first, to keep the intent readable.
export async function resetDatabase(dataSource: DataSource): Promise<void> {
  await dataSource.query('SET FOREIGN_KEY_CHECKS = 0');
  for (const table of [
    'user_warnings',
    'claims',
    'item_photos',
    'items',
    'users',
  ]) {
    await dataSource.query(`TRUNCATE TABLE ${table}`);
  }
  await dataSource.query('SET FOREIGN_KEY_CHECKS = 1');
}

// The admin account db/init.sql seeds. TRUNCATE removes it, so every suite
// that needs an administrator recreates it. The hash is bcrypt of
// "admin_password", generated the same way as in db/init.sql.
export const ADMIN_EMAIL = 'admin@univ-pau.fr';
export const ADMIN_PASSWORD = 'admin_password';
const ADMIN_HASH =
  '$2b$10$pYGXdv0PzGl2WplmCidaDuAQejX.oOAZUzejh3.aGPapmub1z6jR.';

export async function seedAdmin(dataSource: DataSource): Promise<number> {
  const result: { insertId: number } = await dataSource.query(
    `INSERT INTO users (email, password_hash, role, is_verified)
     VALUES (?, ?, 'ADMIN', TRUE)`,
    [ADMIN_EMAIL, ADMIN_HASH],
  );
  return result.insertId;
}

// Creates a found item directly in SQL. The items table belongs to the other
// half of the project and has no endpoint yet, so the claim tests seed their
// own fixtures instead of waiting for it. Swapping this for a real API call
// later changes one function rather than every test.
export async function seedItem(
  dataSource: DataSource,
  options: {
    ownerId: number;
    title?: string;
    type?: 'LOST' | 'FOUND';
    status?: string;
    privateNote?: string | null;
  },
): Promise<number> {
  const result: { insertId: number } = await dataSource.query(
    `INSERT INTO items (title, category, type, item_date, status,
                        private_note, user_id)
     VALUES (?, 'wallet', ?, '2026-11-28', ?, ?, ?)`,
    [
      options.title ?? 'Black leather wallet',
      options.type ?? 'FOUND',
      options.status ?? 'VALIDATED',
      options.privateNote ?? null,
      options.ownerId,
    ],
  );
  return result.insertId;
}
