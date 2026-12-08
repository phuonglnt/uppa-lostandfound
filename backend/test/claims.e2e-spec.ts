import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { MailStub } from './helpers/mail.stub';
import { createTestApp, resetDatabase, seedItem } from './helpers/test-app';
import { registerAndLogin, SignedInStudent } from './helpers/students';

const PROOF =
  'Brown stitching on the left edge, my student card and a blue metro ticket inside.';

// A sentinel that cannot plausibly be written by a claimant. Asserting on a
// phrase that also appears in the proof would make the test pass or fail for
// the wrong reason: the claimant wrote that text and may of course read it.
const PRIVATE_NOTE = 'FINDER-ONLY-9c41ab: a blue metro ticket is inside';

describe('Claims (e2e)', () => {
  let app: INestApplication;
  let server: App;
  let dataSource: DataSource;
  let mail: MailStub;

  // alice declares the items, bob and carol compete for them.
  let alice: SignedInStudent;
  let bob: SignedInStudent;
  let carol: SignedInStudent;
  let wallet: number;

  beforeAll(async () => {
    ({ app, dataSource, mail } = await createTestApp());
    server = app.getHttpServer() as App;
  });

  beforeEach(async () => {
    await resetDatabase(dataSource);
    mail.reset();

    alice = await registerAndLogin(app, mail, 'alice@univ-pau.fr');
    bob = await registerAndLogin(app, mail, 'bob@univ-pau.fr');
    carol = await registerAndLogin(app, mail, 'carol@univ-pau.fr');

    wallet = await seedItem(dataSource, {
      ownerId: alice.id,
      privateNote: PRIVATE_NOTE,
    });
  });

  afterAll(async () => {
    await app.close();
  });

  describe('POST /api/claims', () => {
    it('files a claim and records who it belongs to', async () => {
      const response = await request(server)
        .post('/api/claims')
        .set('Authorization', `Bearer ${bob.token}`)
        .send({ itemId: wallet, proofDescription: PROOF })
        .expect(201);

      expect(response.body).toMatchObject({
        itemId: wallet,
        status: 'PENDING',
      });

      const [row] = await dataSource.query<{ claimant_id: number }[]>(
        'SELECT claimant_id FROM claims WHERE id = ?',
        [response.body.id],
      );
      // The claimant comes from the token, which is what makes it trustworthy.
      expect(row.claimant_id).toBe(bob.id);
    });

    it('lets a student report finding an item declared lost', async () => {
      const lostItem = await seedItem(dataSource, {
        ownerId: alice.id,
        type: 'LOST',
        title: 'Blue scarf',
      });

      const response = await request(server)
        .post('/api/claims')
        .set('Authorization', `Bearer ${bob.token}`)
        .send({
          itemId: lostItem,
          proofDescription: 'Found near the library entrance this afternoon.',
        })
        .expect(201);

      const mine = await request(server)
        .get('/api/claims/mine')
        .set('Authorization', `Bearer ${bob.token}`)
        .expect(200);

      expect(mine.body[0]).toMatchObject({
        itemId: lostItem,
        itemTitle: 'Blue scarf',
        itemType: 'LOST',
        status: 'PENDING',
      });
      expect(mine.body[0]).not.toHaveProperty('ownerEmail');
      expect(response.body.status).toBe('PENDING');
    });

    it('ignores a claimant supplied in the body', async () => {
      await request(server)
        .post('/api/claims')
        .set('Authorization', `Bearer ${bob.token}`)
        .send({
          itemId: wallet,
          claimantId: alice.id,
          proofDescription: PROOF,
        })
        // forbidNonWhitelisted turns the attempt into a visible failure
        // instead of silently dropping the field.
        .expect(400);

      const rows = await dataSource.query<unknown[]>('SELECT id FROM claims');
      expect(rows).toHaveLength(0);
    });

    it('refuses a second claim from the same student', async () => {
      const payload = { itemId: wallet, proofDescription: PROOF };
      await request(server)
        .post('/api/claims')
        .set('Authorization', `Bearer ${bob.token}`)
        .send(payload)
        .expect(201);

      await request(server)
        .post('/api/claims')
        .set('Authorization', `Bearer ${bob.token}`)
        .send(payload)
        .expect(409);
    });

    it('accepts a second claim from a different student', async () => {
      await request(server)
        .post('/api/claims')
        .set('Authorization', `Bearer ${bob.token}`)
        .send({ itemId: wallet, proofDescription: PROOF })
        .expect(201);

      await request(server)
        .post('/api/claims')
        .set('Authorization', `Bearer ${carol.token}`)
        .send({
          itemId: wallet,
          proofDescription: 'It is a black wallet, I lost mine last week.',
        })
        .expect(201);
    });

    it('refuses a claim on your own declaration', async () => {
      await request(server)
        .post('/api/claims')
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ itemId: wallet, proofDescription: PROOF })
        .expect(400);
    });

    it.each([
      ['an item still awaiting review', { status: 'PENDING' }],
      ['an item sent back for correction', { status: 'TO_CORRECT' }],
      ['an item already handed over', { status: 'CLAIMED' }],
    ])('refuses a claim on %s', async (_label, overrides) => {
      const itemId = await seedItem(dataSource, {
        ownerId: alice.id,
        ...overrides,
      });

      await request(server)
        .post('/api/claims')
        .set('Authorization', `Bearer ${bob.token}`)
        .send({ itemId, proofDescription: PROOF })
        .expect(400);
    });

    it('answers 404 for an item that does not exist', async () => {
      await request(server)
        .post('/api/claims')
        .set('Authorization', `Bearer ${bob.token}`)
        .send({ itemId: 999999, proofDescription: PROOF })
        .expect(404);
    });

    it.each([
      ['a proof under 20 characters', { proofDescription: 'it is mine' }],
      ['an itemId that is not a number', { itemId: 'abc' }],
      ['a negative itemId', { itemId: -1 }],
    ])('rejects %s', async (_label, overrides) => {
      await request(server)
        .post('/api/claims')
        .set('Authorization', `Bearer ${bob.token}`)
        .send({ itemId: wallet, proofDescription: PROOF, ...overrides })
        .expect(400);
    });

    it('requires a token', async () => {
      await request(server)
        .post('/api/claims')
        .send({ itemId: wallet, proofDescription: PROOF })
        .expect(401);
    });
  });

  describe('GET /api/claims/mine', () => {
    it('returns only your own claims, with the item title', async () => {
      await request(server)
        .post('/api/claims')
        .set('Authorization', `Bearer ${bob.token}`)
        .send({ itemId: wallet, proofDescription: PROOF })
        .expect(201);

      const bobsClaims = await request(server)
        .get('/api/claims/mine')
        .set('Authorization', `Bearer ${bob.token}`)
        .expect(200);

      expect(bobsClaims.body).toHaveLength(1);
      expect(bobsClaims.body[0]).toMatchObject({
        itemId: wallet,
        itemTitle: 'Black leather wallet',
        status: 'PENDING',
      });

      // carol filed nothing, so she must not see bob's claim.
      const carolsClaims = await request(server)
        .get('/api/claims/mine')
        .set('Authorization', `Bearer ${carol.token}`)
        .expect(200);
      expect(carolsClaims.body).toEqual([]);
    });

    it('never exposes the private note the finder wrote', async () => {
      await request(server)
        .post('/api/claims')
        .set('Authorization', `Bearer ${bob.token}`)
        .send({ itemId: wallet, proofDescription: PROOF })
        .expect(201);

      const response = await request(server)
        .get('/api/claims/mine')
        .set('Authorization', `Bearer ${bob.token}`)
        .expect(200);

      // The note is what the admin checks the competing proofs against. If a
      // claimant could read it, the whole comparison would be worthless.
      expect(JSON.stringify(response.body)).not.toContain('FINDER-ONLY-9c41ab');
      expect(response.body[0]).not.toHaveProperty('privateNote');
    });
  });

  describe('PATCH /api/claims/:id/reply', () => {
    let claimId: number;

    beforeEach(async () => {
      const response = await request(server)
        .post('/api/claims')
        .set('Authorization', `Bearer ${bob.token}`)
        .send({ itemId: wallet, proofDescription: PROOF })
        .expect(201);
      claimId = response.body.id;
    });

    const answer = { reply: 'A blue metro ticket from November.' };

    it('refuses an answer when nothing was asked', async () => {
      await request(server)
        .patch(`/api/claims/${claimId}/reply`)
        .set('Authorization', `Bearer ${bob.token}`)
        .send(answer)
        .expect(409);
    });

    it('stores the answer and returns the claim to the review queue', async () => {
      await dataSource.query(
        `UPDATE claims SET status = 'INFO_REQUESTED',
                           admin_question = 'What was inside?'
          WHERE id = ?`,
        [claimId],
      );

      const response = await request(server)
        .patch(`/api/claims/${claimId}/reply`)
        .set('Authorization', `Bearer ${bob.token}`)
        .send(answer)
        .expect(200);

      // Back to PENDING, or the admin's "waiting for the student" filter
      // would hide the answer that just arrived.
      expect(response.body).toMatchObject({
        status: 'PENDING',
        claimantReply: answer.reply,
      });

      // And only once: the question has been answered.
      await request(server)
        .patch(`/api/claims/${claimId}/reply`)
        .set('Authorization', `Bearer ${bob.token}`)
        .send(answer)
        .expect(409);
    });

    it("answers 404, not 403, on somebody else's claim", async () => {
      await dataSource.query(
        `UPDATE claims SET status = 'INFO_REQUESTED' WHERE id = ?`,
        [claimId],
      );

      const response = await request(server)
        .patch(`/api/claims/${claimId}/reply`)
        .set('Authorization', `Bearer ${carol.token}`)
        .send(answer)
        .expect(404);

      // 403 would confirm the claim exists, which is enough to count other
      // people's claims by walking through the ids.
      const missing = await request(server)
        .patch('/api/claims/999999/reply')
        .set('Authorization', `Bearer ${carol.token}`)
        .send(answer)
        .expect(404);

      expect(response.body.message).toBe(missing.body.message);
    });

    it.each([
      ['an answer under 10 characters', 'short'],
      ['an empty answer', ''],
    ])('rejects %s', async (_label, reply) => {
      await request(server)
        .patch(`/api/claims/${claimId}/reply`)
        .set('Authorization', `Bearer ${bob.token}`)
        .send({ reply })
        .expect(400);
    });

    it('rejects an id that is not a number', async () => {
      await request(server)
        .patch('/api/claims/abc/reply')
        .set('Authorization', `Bearer ${bob.token}`)
        .send(answer)
        .expect(400);
    });
  });
});
