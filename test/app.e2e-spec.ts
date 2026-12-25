import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { io, Socket } from 'socket.io-client';
import request from 'supertest';

// Needs a throwaway Postgres with pgvector: E2E_DATABASE_URL=postgresql://...
const url =
  process.env.E2E_DATABASE_URL ??
  'postgresql://postgres:postgres@localhost:54322/postgres';
Object.assign(process.env, {
  DATABASE_URL: url,
  JWT_SECRET: 'e2e-secret-that-is-long-enough',
  LLM_PROVIDER: 'mock',
  EMBEDDINGS_PROVIDER: 'hash',
  DEMO_MODE: 'true',
});

describe('Diary API (e2e)', () => {
  let app: NestExpressApplication;
  let base: string;
  let alice: { token: string; conversationId: string };
  let mallory: { token: string };
  const sockets: Socket[] = [];

  const api = () => request(app.getHttpServer());
  const auth = (user: { token: string }) => ({
    Authorization: `Bearer ${user.token}`,
  });

  async function signUp(email: string) {
    const response = await api()
      .post('/auth/sign-up')
      .send({ email, password: 'password-123', name: 'Test' })
      .expect(201);
    expect(response.body.data.user.password).toBeUndefined();
    return { token: response.body.data.access_token as string };
  }

  function connect(token: string) {
    const socket = io(base, { auth: { token }, transports: ['websocket'] });
    sockets.push(socket);
    return socket;
  }

  function send(socket: Socket, conversationId: string, content: string) {
    return new Promise<{ event: string; data: any }>((resolve) => {
      for (const event of ['chat:complete', 'chat:error']) {
        socket.once(event, (data) => resolve({ event, data }));
      }
      socket.emit('chat:send', { conversationId, content, requestId: 'r1' });
    });
  }

  beforeAll(async () => {
    const { runMigrations } = await import('../src/database/migrate');
    await runMigrations(url);
    const { AppModule } = await import('../src/app.module');
    const { configureApp } = await import('../src/app.setup');

    const fixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = fixture.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.listen(0);
    base = (await app.getUrl()).replace('[::1]', 'localhost');

    const run = Date.now();
    alice = {
      ...(await signUp(`alice-${run}@example.com`)),
      conversationId: '',
    };
    mallory = await signUp(`mallory-${run}@example.com`);

    const conversation = await api()
      .post('/conversations')
      .set(auth(alice))
      .send({ title: 'Private' })
      .expect(201);
    alice.conversationId = conversation.body.data.id;
  });

  afterAll(async () => {
    sockets.forEach((socket) => socket.close());
    await app?.close();
  });

  it('chats, remembers a person and recalls them', async () => {
    const socket = connect(alice.token);

    const first = await send(
      socket,
      alice.conversationId,
      'My sister Zainab is moving to Accra. I am excited for her.',
    );
    expect(first.event).toBe('chat:complete');

    // Extraction runs in the background.
    let people: any[] = [];
    for (let i = 0; i < 40 && people.length === 0; i++) {
      await new Promise((resolve) => setTimeout(resolve, 100));
      people = (await api().get('/people?q=zai').set(auth(alice))).body.data;
    }
    expect(people[0]).toMatchObject({ name: 'Zainab', relationship: 'sister' });

    const second = await send(
      socket,
      alice.conversationId,
      'What do you know about Zainab?',
    );
    expect(second.data.content).toContain('moving to Accra');
    expect(second.data.metadata.retrieval_meta.is_fallback).toBe(false);
  });

  it('keeps one user out of another user diary', async () => {
    const id = alice.conversationId;
    await api().get(`/conversations/${id}`).set(auth(mallory)).expect(404);
    await api()
      .get(`/conversations/${id}/messages`)
      .set(auth(mallory))
      .expect(404);
    await api().delete(`/conversations/${id}`).set(auth(mallory)).expect(404);
    await api()
      .post(`/conversations/${id}/messages`)
      .set(auth(mallory))
      .send({ role: 'user', content: 'hi' })
      .expect(404);
    await api()
      .post(`/conversations/${id}/upload`)
      .set(auth(mallory))
      .attach('file', Buffer.from('hello'), 'note.txt')
      .expect(400);

    const reply = await send(connect(mallory.token), id, 'Zainab?');
    expect(reply.event).toBe('chat:error');

    const people = await api().get('/people').set(auth(mallory)).expect(200);
    expect(people.body.data).toEqual([]);
  });

  it('requires a login for retrieval and ignores a user_id in the body', async () => {
    const body = { text: 'Zainab', conversation_id: alice.conversationId };
    await api().post('/retrieval/context').send(body).expect(401);
    await api()
      .post('/retrieval/context')
      .set(auth(mallory))
      .send(body)
      .expect(404);
    await api()
      .post('/retrieval/context')
      .set(auth(mallory))
      .send({ ...body, user_id: 'someone-else' })
      .expect(400);
    await api()
      .post('/retrieval/context')
      .set(auth(alice))
      .send(body)
      .expect(201);
  });

  it('does not process the same file twice', async () => {
    const upload = async () =>
      (
        await api()
          .post(`/conversations/${alice.conversationId}/upload`)
          .set(auth(alice))
          .attach(
            'file',
            Buffer.from('A short note about the garden.'),
            'n.txt',
          )
          .expect(201)
      ).body.data;

    const first = await upload();
    await new Promise((resolve) => setTimeout(resolve, 1000));
    const second = await upload();

    expect(second.documentId).toBe(first.documentId);
    expect(second.message).toContain('already processed');
  });

  it('lets the owner forget a memory and delete a conversation', async () => {
    const memories = await api().get('/memories').set(auth(alice)).expect(200);
    const [memory] = memories.body.data;
    await api().delete(`/memories/${memory.id}`).set(auth(mallory)).expect(404);
    await api().delete(`/memories/${memory.id}`).set(auth(alice)).expect(200);
    await api()
      .delete(`/conversations/${alice.conversationId}`)
      .set(auth(alice))
      .expect(200);
  });

  it('gives each demo visitor a private, pre-filled diary', async () => {
    const start = async () =>
      (await api().post('/demo/session').expect(201)).body.data;
    const one = await start();
    const two = await start();
    expect(one.user.id).not.toBe(two.user.id);

    const headers = { token: one.access_token };
    const conversations = await api().get('/conversations').set(auth(headers));
    expect(conversations.body.data).toHaveLength(3);
    const people = await api().get('/people').set(auth(headers));
    expect(people.body.data.map((p: any) => p.name)).toEqual([
      'Maya',
      'Tobi',
      'Priya',
    ]);
    const memories = await api().get('/memories').set(auth(headers));
    expect(memories.body.data).toHaveLength(4);
  });
});
