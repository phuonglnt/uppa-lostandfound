import { INestApplication } from '@nestjs/common';
import * as jwt from 'jsonwebtoken';
import request from 'supertest';
import type { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { MailStub } from './helpers/mail.stub';
import {
  createTestApp,
  resetDatabase,
  seedAdmin,
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
} from './helpers/test-app';
import { registerAndLogin, STUDENT_PASSWORD } from './helpers/students';

describe('Auth (e2e)', () => {
  let app: INestApplication;
  let server: App;
  let dataSource: DataSource;
  let mail: MailStub;

  beforeAll(async () => {
    ({ app, dataSource, mail } = await createTestApp());
    server = app.getHttpServer() as App;
  });

  beforeEach(async () => {
    await resetDatabase(dataSource);
    mail.reset();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('POST /api/auth/register', () => {
    it('creates an inactive account and emails a token', async () => {
      await request(server)
        .post('/api/auth/register')
        .send({ email: 'bob@univ-pau.fr', password: STUDENT_PASSWORD })
        .expect(201);

      const [row] = await dataSource.query<
        { is_verified: number; verification_token: string }[]
      >('SELECT is_verified, verification_token FROM users WHERE email = ?', [
        'bob@univ-pau.fr',
      ]);

      expect(row.is_verified).toBe(0);
      expect(row.verification_token).toHaveLength(64);
      expect(mail.verifications).toHaveLength(1);
      // The token in the email is the one stored, or activation could not work.
      expect(mail.tokenFor('bob@univ-pau.fr')).toBe(row.verification_token);
    });

    it('stores a bcrypt hash and never the password itself', async () => {
      await request(server)
        .post('/api/auth/register')
        .send({ email: 'bob@univ-pau.fr', password: STUDENT_PASSWORD })
        .expect(201);

      const [row] = await dataSource.query<{ password_hash: string }[]>(
        'SELECT password_hash FROM users WHERE email = ?',
        ['bob@univ-pau.fr'],
      );

      expect(row.password_hash).toMatch(/^\$2b\$10\$/);
      expect(row.password_hash).toHaveLength(60);
      expect(row.password_hash).not.toContain(STUDENT_PASSWORD);
    });

    it.each([
      ['an address outside the university', 'bob@gmail.com'],
      ['a malformed address', 'not-an-email'],
    ])('rejects %s', async (_label, email) => {
      await request(server)
        .post('/api/auth/register')
        .send({ email, password: STUDENT_PASSWORD })
        .expect(400);
    });

    it('rejects a password under 10 characters', async () => {
      await request(server)
        .post('/api/auth/register')
        .send({ email: 'bob@univ-pau.fr', password: 'short' })
        .expect(400);
    });

    it('normalises case and surrounding spaces', async () => {
      await request(server)
        .post('/api/auth/register')
        .send({ email: '  BOB@Univ-Pau.FR ', password: STUDENT_PASSWORD })
        .expect(201);

      const rows = await dataSource.query<{ email: string }[]>(
        'SELECT email FROM users',
      );
      expect(rows).toEqual([{ email: 'bob@univ-pau.fr' }]);
    });

    it('answers the same for a known address, and creates no second account', async () => {
      const payload = {
        email: 'bob@univ-pau.fr',
        password: STUDENT_PASSWORD,
      };
      const first = await request(server)
        .post('/api/auth/register')
        .send(payload)
        .expect(201);
      const second = await request(server)
        .post('/api/auth/register')
        .send(payload)
        .expect(201);

      // Identical responses: the endpoint must not reveal which accounts exist.
      expect(second.body).toEqual(first.body);

      const rows = await dataSource.query<unknown[]>('SELECT id FROM users');
      expect(rows).toHaveLength(1);
    });

    it('sends a fresh link when the account is not activated yet', async () => {
      const payload = {
        email: 'bob@univ-pau.fr',
        password: STUDENT_PASSWORD,
      };
      await request(server).post('/api/auth/register').send(payload).expect(201);
      const firstToken = mail.tokenFor('bob@univ-pau.fr');

      await request(server).post('/api/auth/register').send(payload).expect(201);
      const secondToken = mail.tokenFor('bob@univ-pau.fr');

      // Without this, losing the first email leaves the student stuck: a
      // second registration says nothing and signing in is refused.
      expect(mail.verifications).toHaveLength(2);
      expect(secondToken).not.toBe(firstToken);

      // Issuing a new link retires the old one, so a resend never leaves two
      // working links behind.
      await request(server)
        .post('/api/auth/verify')
        .send({ token: firstToken })
        .expect(400);
      await request(server)
        .post('/api/auth/verify')
        .send({ token: secondToken })
        .expect(200);
    });

    it('sends nothing when the account is already activated', async () => {
      await registerAndLogin(app, mail, 'bob@univ-pau.fr');
      const before = mail.verifications.length;

      await request(server)
        .post('/api/auth/register')
        .send({ email: 'bob@univ-pau.fr', password: STUDENT_PASSWORD })
        .expect(201);

      // An activated account must not be disturbed by somebody typing its
      // address into the registration form.
      expect(mail.verifications).toHaveLength(before);

      const [row] = await dataSource.query<{ is_verified: number }[]>(
        'SELECT is_verified FROM users WHERE email = ?',
        ['bob@univ-pau.fr'],
      );
      expect(row.is_verified).toBe(1);
    });

    it('lets a resend change the password while the account is inactive', async () => {
      await request(server)
        .post('/api/auth/register')
        .send({ email: 'bob@univ-pau.fr', password: STUDENT_PASSWORD })
        .expect(201);

      // Registering again really does start over, so whoever can read the
      // mailbox ends up owning the account rather than whoever typed the
      // address in first.
      await request(server)
        .post('/api/auth/register')
        .send({ email: 'bob@univ-pau.fr', password: 'another_password' })
        .expect(201);

      await request(server)
        .post('/api/auth/verify')
        .send({ token: mail.tokenFor('bob@univ-pau.fr') })
        .expect(200);

      await request(server)
        .post('/api/auth/login')
        .send({ email: 'bob@univ-pau.fr', password: STUDENT_PASSWORD })
        .expect(401);
      await request(server)
        .post('/api/auth/login')
        .send({ email: 'bob@univ-pau.fr', password: 'another_password' })
        .expect(200);
    });

    it('refuses a role sent in the body', async () => {
      await request(server)
        .post('/api/auth/register')
        .send({
          email: 'bob@univ-pau.fr',
          password: STUDENT_PASSWORD,
          role: 'ADMIN',
        })
        .expect(400);
    });
  });

  describe('POST /api/auth/verify', () => {
    it('activates the account and burns the token', async () => {
      await request(server)
        .post('/api/auth/register')
        .send({ email: 'bob@univ-pau.fr', password: STUDENT_PASSWORD })
        .expect(201);

      const token = mail.tokenFor('bob@univ-pau.fr');
      await request(server)
        .post('/api/auth/verify')
        .send({ token })
        .expect(200);

      const [row] = await dataSource.query<
        { is_verified: number; verification_token: string | null }[]
      >('SELECT is_verified, verification_token FROM users WHERE email = ?', [
        'bob@univ-pau.fr',
      ]);
      expect(row.is_verified).toBe(1);
      expect(row.verification_token).toBeNull();

      // Replaying the link from the mailbox must not work a second time.
      await request(server)
        .post('/api/auth/verify')
        .send({ token })
        .expect(400);
    });

    it('rejects a token that is not 64 hexadecimal characters', async () => {
      await request(server)
        .post('/api/auth/verify')
        .send({ token: 'abc' })
        .expect(400);
    });

    it('rejects a well-formed token that belongs to nobody', async () => {
      await request(server)
        .post('/api/auth/verify')
        .send({ token: 'a'.repeat(64) })
        .expect(400);
    });
  });

  describe('POST /api/auth/login', () => {
    it('returns a token carrying the identity and the role', async () => {
      const student = await registerAndLogin(app, mail, 'bob@univ-pau.fr');

      const payload = jwt.verify(
        student.token,
        process.env.JWT_SECRET as string,
      ) as jwt.JwtPayload;

      expect(payload.sub).toBe(student.id);
      expect(payload.email).toBe('bob@univ-pau.fr');
      expect(payload.role).toBe('STUDENT');
      // Nothing secret may travel in a payload anyone can decode.
      expect(JSON.stringify(payload)).not.toContain('$2b$');
      expect(payload).not.toHaveProperty('passwordHash');
    });

    it('gives the same answer for a wrong password and an unknown address', async () => {
      await registerAndLogin(app, mail, 'bob@univ-pau.fr');

      const wrongPassword = await request(server)
        .post('/api/auth/login')
        .send({ email: 'bob@univ-pau.fr', password: 'wrong_password' })
        .expect(401);

      const unknownEmail = await request(server)
        .post('/api/auth/login')
        .send({ email: 'nobody@univ-pau.fr', password: STUDENT_PASSWORD })
        .expect(401);

      expect(unknownEmail.body.message).toBe(wrongPassword.body.message);
    });

    it('refuses an account that has not been activated', async () => {
      await request(server)
        .post('/api/auth/register')
        .send({ email: 'bob@univ-pau.fr', password: STUDENT_PASSWORD })
        .expect(201);

      const response = await request(server)
        .post('/api/auth/login')
        .send({ email: 'bob@univ-pau.fr', password: STUDENT_PASSWORD })
        .expect(401);

      // A distinct message here is deliberate: the caller already proved the
      // account is theirs, and they need to know to look for the email.
      expect(response.body.message).toMatch(/not activated/i);
    });

    it('signs in the seeded administrator', async () => {
      await seedAdmin(dataSource);

      const response = await request(server)
        .post('/api/auth/login')
        .send({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD })
        .expect(200);

      expect(response.body.user.role).toBe('ADMIN');
    });
  });

  describe('GET /api/auth/me', () => {
    it('answers from the token', async () => {
      const student = await registerAndLogin(app, mail, 'bob@univ-pau.fr');

      const response = await request(server)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${student.token}`)
        .expect(200);

      expect(response.body).toEqual({
        id: student.id,
        email: 'bob@univ-pau.fr',
        role: 'STUDENT',
      });
    });

    it.each([
      ['no Authorization header', undefined],
      ['a header without the Bearer scheme', 'sometoken'],
      ['a token that is not a JWT', 'Bearer not.a.jwt'],
    ])('rejects a request with %s', async (_label, header) => {
      const call = request(server).get('/api/auth/me');
      if (header) {
        call.set('Authorization', header);
      }
      await call.expect(401);
    });

    it('rejects a payload edited to claim the admin role', async () => {
      const student = await registerAndLogin(app, mail, 'bob@univ-pau.fr');
      const [header, payload, signature] = student.token.split('.');

      const decoded = JSON.parse(
        Buffer.from(payload, 'base64url').toString(),
      ) as Record<string, unknown>;
      decoded.role = 'ADMIN';
      const forged = Buffer.from(JSON.stringify(decoded)).toString('base64url');

      await request(server)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${header}.${forged}.${signature}`)
        .expect(401);
    });

    it('rejects a correctly signed token that has expired', async () => {
      const expired = jwt.sign(
        { sub: 1, email: 'bob@univ-pau.fr', role: 'STUDENT' },
        process.env.JWT_SECRET as string,
        { expiresIn: '-1h' },
      );

      await request(server)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${expired}`)
        .expect(401);
    });
  });
});
