import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import { createTestApp } from './helpers/test-app';

// Smoke test: the application boots, the global prefix is in place and the
// database answers. If this fails, the suites that follow cannot be trusted,
// so it is the cheapest useful signal in the pipeline.
describe('Application (e2e)', () => {
  let app: INestApplication;
  let server: App;

  beforeAll(async () => {
    ({ app } = await createTestApp());
    server = app.getHttpServer() as App;
  });

  afterAll(async () => {
    await app.close();
  });

  it('reports the database as reachable', async () => {
    const response = await request(server).get('/api/health').expect(200);

    // The endpoint runs a real SELECT 1, so "up" means the connection works,
    // not merely that the process is alive. This is what the Docker
    // healthcheck and depends_on rely on.
    expect(response.body).toEqual({ status: 'ok', database: 'up' });
  });

  it('serves every route under the /api prefix', async () => {
    await request(server).get('/health').expect(404);
  });
});
