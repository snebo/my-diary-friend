# My Diary Friend

**Live demo:** https://personalized-ai-frontend.vercel.app (click "Try the demo"; replies are simulated, and the free server can take a minute to wake)

A diary you can talk to. You write to it like a chat; it picks out the people and facts you
mention, stores them with vector embeddings, and brings them back when they matter.

This is the API. The web app is
[personalized_ai_frontend](https://github.com/snebo/personalized_ai_frontend).

## What it does

- **Streaming chat** over Socket.IO, with the last few messages and relevant memories as context
- **Recall** with pgvector similarity search, scoped to the signed-in user
- **Extraction pipeline** (LangGraph) that turns entries into people, facts and topics
- **Document upload** (`.txt`, `.md`, up to 50 KB): chunked, embedded and summarised
- **Forgetting**: delete a conversation, a memory or a person
- **Demo mode**: each visitor gets a private sample diary that expires after 24 hours
- **Runs without API keys** using a rule-based mock model and keyword embeddings

## Stack

NestJS 11, TypeScript, PostgreSQL + pgvector, TypeORM, LangChain / LangGraph, Google Gemini,
Transformers.js (all-MiniLM-L6-v2), Socket.IO, JWT, Jest.

## How a message flows

```
client ── chat:send ──> gateway ── ownership + rate check ── save message
                          │
                          ├─> retrieval: embed, vector search, look up people ─> LLM ─> chat:chunk … chat:complete
                          │
                          └─> pipeline (in the background): extract ─> people, memories, embeddings
```

## Quick start

With Docker (database and API, no keys needed):

```bash
docker compose up --build
```

Or with your own Postgres that has pgvector:

```bash
cp .env.example .env      # set DATABASE_URL and JWT_SECRET
pnpm install
pnpm start:dev
```

Migrations in `supabase/migrations` are applied on startup (`RUN_MIGRATIONS=false` to skip).

## Configuration

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Postgres with pgvector (required) |
| `JWT_SECRET` | Signs sessions, at least 16 characters (required) |
| `CORS_ORIGINS` | Comma-separated web app origins |
| `LLM_PROVIDER` | `gemini` (default) or `mock` |
| `GOOGLE_API_KEY`, `GOOGLE_MODEL_NAME` | Needed for `gemini` |
| `LLM_DAILY_CALL_LIMIT` | Model calls allowed per day, default 500, `0` for no limit |
| `EMBEDDINGS_PROVIDER` | `local` (default, runs a model in process) or `hash` |
| `DEMO_MODE` | `true` enables throwaway sample diaries |

The two embedding providers produce vectors that are not comparable. Pick one per database.

## Keeping model usage low

- A chat message costs one call for the reply and one for extraction; greetings and bare
  questions skip extraction
- Documents are extracted in batches of 12,000 characters, and re-uploading a file to the
  same chat costs nothing
- History and recalled context are capped by length and deduplicated
- Output length, retries and thinking are limited, and each call logs its token count
- Embeddings run in the app, not through the API

## API

All routes except `/`, `/health`, `/auth/*` and `/demo/*` need `Authorization: Bearer <token>`.

| Method and path | What it does |
| --- | --- |
| `POST /auth/sign-up`, `POST /auth/sign-in` | Get a token |
| `GET /demo/config`, `POST /demo/session` | Demo availability, start a demo diary |
| `GET, POST /conversations` | List and create conversations |
| `GET, DELETE /conversations/:id` | Read or delete one |
| `GET, POST /conversations/:id/messages` | Read or add messages |
| `POST /conversations/:id/upload` | Upload a document (multipart field `file`) |
| `GET /people?q=`, `POST /people` | List, search and add people |
| `GET, PATCH, DELETE /people/:id` | One person |
| `GET, POST /memories`, `DELETE /memories/:id` | Memories |
| `GET /memories/entity/:id` | Memories about a person |
| `POST /retrieval/context` | See what would be recalled for a message |

**WebSocket:** connect with `io(url, { auth: { token } })`, send
`chat:send { conversationId, content, requestId }`, and listen for `chat:ack`, `chat:chunk`,
`chat:complete` and `chat:error`.

## Privacy and security

- Every read and write is checked against the signed-in user; other users' records return 404
- Passwords are hashed with bcrypt and never returned
- Sign-in, demo, upload and chat are rate limited
- Entries are stored unencrypted in your database, and with `LLM_PROVIDER=gemini` they are sent to Google
- Deleting a conversation removes its messages and embeddings. Facts already saved as
  memories or people stay until you delete them

## Tests

```bash
pnpm test
E2E_DATABASE_URL=postgresql://postgres:postgres@localhost:54322/postgres pnpm test:e2e
```

The end-to-end tests write to the database, so point them at a throwaway one.

## Deploy

The demo needs a Postgres with pgvector, the API, and the web app.

1. **Database:** create a free project on Neon or Supabase. Copy the connection string
   (on Supabase use the *session pooler*, port 5432).
2. **API (Render):** New > Blueprint, choose this repository. `render.yaml` sets up mock mode;
   paste `DATABASE_URL` and `CORS_ORIGINS` when asked.
3. **Web app (Vercel):** import the frontend repository and set `NEXT_PUBLIC_API_URL`.

For real AI replies set `LLM_PROVIDER=gemini` and `GOOGLE_API_KEY`. A public demo with a real
key lets any visitor spend your quota.

## Bring your own Gemini key

The hosted demo runs with `LLM_PROVIDER=mock`, so it costs its owner nothing. A
signed-in visitor can add their own Gemini key in the web app under "AI replies".

- The key is kept in the visitor's browser and sent with each message and upload
  (`apiKey` on `chat:send`, the `x-gemini-key` header over HTTP).
- The API holds it in memory for that request only. It is not stored or logged.
- Without a key, replies are simulated. The server's `GOOGLE_API_KEY` is only
  used when the server is run with `LLM_PROVIDER=gemini`; leave it unset on a
  public demo.
