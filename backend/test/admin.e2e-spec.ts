import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { MailStub } from './helpers/mail.stub';
import {
  createTestApp,
  resetDatabase,
  seedAdmin,
  seedItem,
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
} from './helpers/test-app';
import { login, registerAndLogin, SignedInStudent } from './helpers/students';

const PRIVATE_NOTE = 'FINDER-ONLY-9c41ab: a blue metro ticket is inside';
const GOOD_PROOF =
  'Brown stitching on the left edge and a blue metro ticket inside.';
const WEAK_PROOF = 'It is a black wallet, I lost mine last week on campus.';

describe('Admin (e2e)', () => {
  let app: INestApplication;
  let server: App;
  let dataSource: DataSource;
  let mail: MailStub;

  let admin: SignedInStudent;
  let alice: SignedInStudent;
  let bob: SignedInStudent;
  let carol: SignedInStudent;
  let wallet: number;

  const asAdmin = (call: request.Test) =>
    call.set('Authorization', `Bearer ${admin.token}`);

  beforeAll(async () => {
    ({ app, dataSource, mail } = await createTestApp());
    server = app.getHttpServer() as App;
  });

  beforeEach(async () => {
    await resetDatabase(dataSource);
    mail.reset();

    await seedAdmin(dataSource);
    admin = await login(app, ADMIN_EMAIL, ADMIN_PASSWORD);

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

  // Files a claim through the real endpoint and hands back its id.
  const fileClaim = async (
    student: SignedInStudent,
    itemId: number,
    proofDescription: string,
  ): Promise<number> => {
    const response = await request(server)
      .post('/api/claims')
      .set('Authorization', `Bearer ${student.token}`)
      .send({ itemId, proofDescription })
      .expect(201);
    return response.body.id as number;
  };

  const itemStatus = async (id: number): Promise<string> => {
    const [row] = await dataSource.query<{ status: string }[]>(
      'SELECT status FROM items WHERE id = ?',
      [id],
    );
    return row.status;
  };

  const claimRow = async (id: number) => {
    const [row] = await dataSource.query<
      { status: string; rejection_reason: string | null }[]
    >('SELECT status, rejection_reason FROM claims WHERE id = ?', [id]);
    return row;
  };

  describe('access control', () => {
    it.each([
      ['GET', '/api/admin/items'],
      ['GET', '/api/admin/items/1/claims'],
      ['PATCH', '/api/admin/items/1/validate'],
      ['PATCH', '/api/admin/claims/1/approve'],
    ])('answers 403 to a student on %s %s', async (method, path) => {
      const call =
        method === 'GET'
          ? request(server).get(path)
          : request(server).patch(path);

      // 403, not 401: the caller is identified, they are simply not allowed.
      await call.set('Authorization', `Bearer ${bob.token}`).expect(403);
    });

    it('answers 401 without a token', async () => {
      await request(server).get('/api/admin/items').expect(401);
    });
  });

  describe('moderating declarations', () => {
    it('lists the queue oldest first and defaults to PENDING', async () => {
      const first = await seedItem(dataSource, {
        ownerId: alice.id,
        title: 'Waiting longest',
        status: 'PENDING',
      });
      const second = await seedItem(dataSource, {
        ownerId: alice.id,
        title: 'Waiting less',
        status: 'PENDING',
      });

      const response = await asAdmin(
        request(server).get('/api/admin/items'),
      ).expect(200);

      // The validated wallet is absent; a queue is work to get through, so the
      // oldest declaration comes first.
      expect(response.body.map((i: { id: number }) => i.id)).toEqual([
        first,
        second,
      ]);
    });

    it('rejects a status outside the enum', async () => {
      await asAdmin(
        request(server).get('/api/admin/items?status=BANANA'),
      ).expect(400);
    });

    it('sends a declaration back with a reason, then validates it', async () => {
      const item = await seedItem(dataSource, {
        ownerId: alice.id,
        status: 'PENDING',
      });

      await asAdmin(
        request(server)
          .patch(`/api/admin/items/${item}/request-correction`)
          .send({ reason: 'Please add photos of the front and the back.' }),
      ).expect(200);

      const [sentBack] = await dataSource.query<
        { status: string; admin_feedback: string | null }[]
      >('SELECT status, admin_feedback FROM items WHERE id = ?', [item]);
      expect(sentBack.status).toBe('TO_CORRECT');
      expect(sentBack.admin_feedback).toMatch(/photos/);

      await asAdmin(
        request(server).patch(`/api/admin/items/${item}/validate`),
      ).expect(200);

      const [validated] = await dataSource.query<
        { status: string; admin_feedback: string | null }[]
      >('SELECT status, admin_feedback FROM items WHERE id = ?', [item]);
      expect(validated.status).toBe('VALIDATED');
      // The old complaint is cleared, or the student would keep seeing a
      // request to fix something they already fixed.
      expect(validated.admin_feedback).toBeNull();
    });

    it('rejects a correction request without a real reason', async () => {
      const item = await seedItem(dataSource, {
        ownerId: alice.id,
        status: 'PENDING',
      });

      await asAdmin(
        request(server)
          .patch(`/api/admin/items/${item}/request-correction`)
          .send({ reason: 'no' }),
      ).expect(400);
    });

    it.each([['VALIDATED'], ['CLAIMED']])(
      'refuses to moderate an item that is %s',
      async (status) => {
        const item = await seedItem(dataSource, {
          ownerId: alice.id,
          status,
        });

        await asAdmin(
          request(server).patch(`/api/admin/items/${item}/validate`),
        ).expect(409);
      },
    );

    it('answers 404 for an item that does not exist', async () => {
      await asAdmin(
        request(server).patch('/api/admin/items/999999/validate'),
      ).expect(404);
    });
  });

  describe('comparing claims on one item', () => {
    it('shows every claim with its author and the private note', async () => {
      const bobsClaim = await fileClaim(bob, wallet, GOOD_PROOF);
      const carolsClaim = await fileClaim(carol, wallet, WEAK_PROOF);

      const response = await asAdmin(
        request(server).get(`/api/admin/items/${wallet}/claims`),
      ).expect(200);

      // This is the one endpoint allowed to return the note, because it is
      // the only thing the competing proofs can be checked against.
      expect(response.body.item.privateNote).toBe(PRIVATE_NOTE);
      expect(response.body.claims.map((c: { id: number }) => c.id)).toEqual([
        bobsClaim,
        carolsClaim,
      ]);
      expect(response.body.claims[0].claimantEmail).toBe('bob@univ-pau.fr');
      expect(response.body.claims[1].claimantEmail).toBe('carol@univ-pau.fr');
    });

    it('asks a claimant for details, and only once', async () => {
      const claim = await fileClaim(carol, wallet, WEAK_PROOF);
      const question = { question: 'What exactly was inside the wallet?' };

      await asAdmin(
        request(server)
          .patch(`/api/admin/claims/${claim}/request-info`)
          .send(question),
      ).expect(200);

      expect((await claimRow(claim)).status).toBe('INFO_REQUESTED');

      // Asking again would overwrite a question the student has not seen yet.
      await asAdmin(
        request(server)
          .patch(`/api/admin/claims/${claim}/request-info`)
          .send(question),
      ).expect(409);
    });

    it('rejects a question that says nothing', async () => {
      const claim = await fileClaim(carol, wallet, WEAK_PROOF);

      await asAdmin(
        request(server)
          .patch(`/api/admin/claims/${claim}/request-info`)
          .send({ question: 'details?' }),
      ).expect(400);
    });
  });

  describe('lost-item finding reports', () => {
    it('shares the lost declarer contact only after admin approval', async () => {
      const lostItem = await seedItem(dataSource, {
        ownerId: alice.id,
        type: 'LOST',
        title: 'Blue scarf',
      });
      const reportId = await fileClaim(
        bob,
        lostItem,
        'Found near the library entrance this afternoon.',
      );

      const bobsRequests = await request(server)
        .get('/api/claims/mine')
        .set('Authorization', `Bearer ${bob.token}`)
        .expect(200);
      expect(bobsRequests.body[0]).not.toHaveProperty('ownerEmail');
      expect(mail.foundReportApprovals).toHaveLength(0);

      const review = await asAdmin(
        request(server).get(`/api/admin/items/${lostItem}/claims`),
      ).expect(200);
      expect(review.body.item.type).toBe('LOST');
      expect(review.body.claims[0].claimantEmail).toBe('bob@univ-pau.fr');

      await asAdmin(
        request(server).patch(`/api/admin/claims/${reportId}/approve`),
      ).expect(200);

      expect(await itemStatus(lostItem)).toBe('CLAIMED');
      expect(mail.foundReportApprovals).toEqual([
        {
          reporterEmail: 'bob@univ-pau.fr',
          itemTitle: 'Blue scarf',
          ownerEmail: 'alice@univ-pau.fr',
        },
      ]);
      expect(mail.approvals).toHaveLength(0);
    });
  });

  describe('deciding a claim', () => {
    it('approves one claim, closes the item and turns down the others', async () => {
      const winner = await fileClaim(bob, wallet, GOOD_PROOF);
      const loser = await fileClaim(carol, wallet, WEAK_PROOF);

      await asAdmin(
        request(server).patch(`/api/admin/claims/${winner}/approve`),
      ).expect(200);

      // All three writes happen in one transaction, so the item can never stay
      // open with an approved claim on it.
      expect((await claimRow(winner)).status).toBe('APPROVED');
      expect(await itemStatus(wallet)).toBe('CLAIMED');

      const rejected = await claimRow(loser);
      expect(rejected.status).toBe('REJECTED');
      expect(rejected.rejection_reason).toMatch(/another claim/i);
    });

    it('emails the finder’s address to the winner, and nobody else', async () => {
      const winner = await fileClaim(bob, wallet, GOOD_PROOF);
      await fileClaim(carol, wallet, WEAK_PROOF);

      await asAdmin(
        request(server).patch(`/api/admin/claims/${winner}/approve`),
      ).expect(200);

      // This is the moment the two parties learn about each other, and the
      // only one: the losing claimant gets no address.
      expect(mail.approvals).toEqual([
        {
          claimantEmail: 'bob@univ-pau.fr',
          itemTitle: 'Black leather wallet',
          finderEmail: 'alice@univ-pau.fr',
        },
      ]);
    });

    it('closes the item for new claims once it is awarded', async () => {
      const winner = await fileClaim(bob, wallet, GOOD_PROOF);
      await asAdmin(
        request(server).patch(`/api/admin/claims/${winner}/approve`),
      ).expect(200);

      await request(server)
        .post('/api/claims')
        .set('Authorization', `Bearer ${carol.token}`)
        .send({ itemId: wallet, proofDescription: WEAK_PROOF })
        .expect(400);
    });

    it('cannot approve a claim twice, nor one already rejected', async () => {
      const winner = await fileClaim(bob, wallet, GOOD_PROOF);
      const loser = await fileClaim(carol, wallet, WEAK_PROOF);

      await asAdmin(
        request(server).patch(`/api/admin/claims/${winner}/approve`),
      ).expect(200);

      await asAdmin(
        request(server).patch(`/api/admin/claims/${winner}/approve`),
      ).expect(409);
      await asAdmin(
        request(server).patch(`/api/admin/claims/${loser}/approve`),
      ).expect(409);

      // One approval, not two.
      expect(mail.approvals).toHaveLength(1);
    });

    it('refuses to approve a claim that still owes an answer', async () => {
      const claim = await fileClaim(carol, wallet, WEAK_PROOF);
      await asAdmin(
        request(server)
          .patch(`/api/admin/claims/${claim}/request-info`)
          .send({ question: 'What exactly was inside the wallet?' }),
      ).expect(200);

      // Approving now would skip the very check the question was asked for.
      await asAdmin(
        request(server).patch(`/api/admin/claims/${claim}/approve`),
      ).expect(409);
    });

    it('rejects a claim with a reason and leaves the item open', async () => {
      const claim = await fileClaim(carol, wallet, WEAK_PROOF);

      await asAdmin(
        request(server)
          .patch(`/api/admin/claims/${claim}/reject`)
          .send({ reason: 'The description does not match the object found.' }),
      ).expect(200);

      const row = await claimRow(claim);
      expect(row.status).toBe('REJECTED');
      expect(row.rejection_reason).toMatch(/does not match/);

      // One wrong claim says nothing about the others: the object stays
      // available for its real owner.
      expect(await itemStatus(wallet)).toBe('VALIDATED');

      // And no email: only an approval hands over contact details.
      expect(mail.approvals).toHaveLength(0);
    });

    it('rejects a rejection with no usable reason', async () => {
      const claim = await fileClaim(carol, wallet, WEAK_PROOF);

      await asAdmin(
        request(server)
          .patch(`/api/admin/claims/${claim}/reject`)
          .send({ reason: 'nope' }),
      ).expect(400);
    });

    it('cannot reject the same claim twice', async () => {
      const claim = await fileClaim(carol, wallet, WEAK_PROOF);
      const body = { reason: 'The description does not match the object.' };

      await asAdmin(
        request(server).patch(`/api/admin/claims/${claim}/reject`).send(body),
      ).expect(200);
      await asAdmin(
        request(server).patch(`/api/admin/claims/${claim}/reject`).send(body),
      ).expect(409);
    });

    it('answers 404 for a claim that does not exist', async () => {
      await asAdmin(
        request(server).patch('/api/admin/claims/999999/approve'),
      ).expect(404);
    });
  });

  describe('account warnings', () => {
    it('sends and records a warning in the account history', async () => {
      const reason = 'Several claims did not match the objects described.';

      await asAdmin(
        request(server)
          .post(`/api/admin/users/${bob.id}/warn`)
          .send({ reason }),
      ).expect(200);

      expect(mail.warnings).toEqual([{ email: 'bob@univ-pau.fr', reason }]);

      const history = await asAdmin(
        request(server).get(`/api/admin/users/${bob.id}/warnings`),
      ).expect(200);

      expect(history.body).toHaveLength(1);
      expect(history.body[0]).toMatchObject({
        reason,
        adminEmail: ADMIN_EMAIL,
      });
      expect(history.body[0].createdAt).toBeTruthy();
    });
  });

  describe('the full story, end to end', () => {
    it('runs from two competing claims to a handover', async () => {
      // alice declares, an admin validates.
      const umbrella = await seedItem(dataSource, {
        ownerId: alice.id,
        title: 'Blue umbrella',
        status: 'PENDING',
        privateNote: 'Wooden handle with initials carved in it',
      });
      await asAdmin(
        request(server).patch(`/api/admin/items/${umbrella}/validate`),
      ).expect(200);

      // Two students claim it.
      const bobsClaim = await fileClaim(
        bob,
        umbrella,
        'Blue umbrella with a wooden handle, my initials are carved in it.',
      );
      const carolsClaim = await fileClaim(
        carol,
        umbrella,
        'I lost a blue umbrella somewhere around the B1 lecture hall.',
      );

      // The admin questions the vaguer one.
      await asAdmin(
        request(server)
          .patch(`/api/admin/claims/${carolsClaim}/request-info`)
          .send({ question: 'What is the handle made of, and is it marked?' }),
      ).expect(200);

      // carol answers, which puts her claim back in the queue.
      await request(server)
        .patch(`/api/claims/${carolsClaim}/reply`)
        .set('Authorization', `Bearer ${carol.token}`)
        .send({ reply: 'Plastic I think, I do not remember any marking.' })
        .expect(200);
      expect((await claimRow(carolsClaim)).status).toBe('PENDING');

      // The note says the handle is wooden and carved, so bob wins.
      await asAdmin(
        request(server).patch(`/api/admin/claims/${bobsClaim}/approve`),
      ).expect(200);

      expect(await itemStatus(umbrella)).toBe('CLAIMED');
      expect(mail.approvals.at(-1)).toMatchObject({
        claimantEmail: 'bob@univ-pau.fr',
        finderEmail: 'alice@univ-pau.fr',
      });

      // carol sees the outcome and the reason, on her own claim only.
      const carolsView = await request(server)
        .get('/api/claims/mine')
        .set('Authorization', `Bearer ${carol.token}`)
        .expect(200);
      const hers = carolsView.body.find(
        (c: { id: number }) => c.id === carolsClaim,
      );
      expect(hers.status).toBe('REJECTED');
      expect(hers.rejectionReason).toMatch(/another claim/i);
      expect(carolsView.body).toHaveLength(1);
    });
  });
});
