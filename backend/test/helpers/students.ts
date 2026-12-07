import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import { MailStub } from './mail.stub';

export const STUDENT_PASSWORD = 'matkhaudai123';

export interface SignedInStudent {
  email: string;
  token: string;
  id: number;
}

// Walks a student through the real flow: register, pick the token out of the
// email that was sent, activate, sign in. Going through the endpoints rather
// than inserting rows means the fixtures themselves keep the happy path
// honest: if activation breaks, every suite that needs a student fails.
export async function registerAndLogin(
  app: INestApplication,
  mail: MailStub,
  email: string,
): Promise<SignedInStudent> {
  const server = app.getHttpServer() as App;

  await request(server)
    .post('/api/auth/register')
    .send({ email, password: STUDENT_PASSWORD })
    .expect(201);

  await request(server)
    .post('/api/auth/verify')
    .send({ token: mail.tokenFor(email) })
    .expect(200);

  const login = await request(server)
    .post('/api/auth/login')
    .send({ email, password: STUDENT_PASSWORD })
    .expect(200);

  return {
    email,
    token: login.body.access_token as string,
    id: login.body.user.id as number,
  };
}

export async function login(
  app: INestApplication,
  email: string,
  password: string,
): Promise<SignedInStudent> {
  const response = await request(app.getHttpServer() as App)
    .post('/api/auth/login')
    .send({ email, password })
    .expect(200);

  return {
    email,
    token: response.body.access_token as string,
    id: response.body.user.id as number,
  };
}

// Shorthand for the header every protected route needs.
export function bearer(student: SignedInStudent): [string, string] {
  return ['Authorization', `Bearer ${student.token}`];
}
