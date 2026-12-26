import { LlmService } from './llm.service';
import { redactKey, runWithUserKey, userKeyError } from './user-key';

const KEY = 'AIzaUSERKEY-0123456789abcdefghij';

describe("a visitor's own Gemini key", () => {
  const realFetch = global.fetch;
  const sent: { url: string; key: string | null }[] = [];
  const server = new LlmService({
    get: (name: string) => (name === 'LLM_PROVIDER' ? 'mock' : undefined),
    getOrThrow: () => {
      throw new Error("the server's key must not be read");
    },
  } as never);

  beforeAll(() => {
    server.onModuleInit();
    global.fetch = jest.fn(async (input: any, init?: any) => {
      const request = new Request(input, init);
      sent.push({
        url: request.url,
        key: request.headers.get('x-goog-api-key'),
      });
      return new Response('{"error":{"message":"busy"}}', { status: 503 });
    }) as never;
  });
  afterAll(() => {
    global.fetch = realFetch;
  });
  beforeEach(() => sent.splice(0));

  it('is simulated, with no call to Google, when there is no key', async () => {
    expect(server.isMock).toBe(true);
    await server.generateCompletion('Summarise: hello');
    expect(sent).toHaveLength(0);
  });

  it('calls Google with that key, only inside its own request', async () => {
    await runWithUserKey(KEY, async () => {
      expect(server.isMock).toBe(false);
      await expect(server.generateCompletion('hello')).rejects.toThrow();
    });
    expect(sent[0].key).toBe(KEY);
    expect(sent[0].url).not.toContain(KEY);
    expect(sent[0].url).toContain('gemini-3.5-flash-lite');
    expect(server.isMock).toBe(true);
  }, 30_000);

  it('follows background work started by the request', async () => {
    const later = runWithUserKey(
      KEY,
      () =>
        new Promise<boolean>((resolve) =>
          setTimeout(() => resolve(server.isMock), 5),
        ),
    );
    expect(await later).toBe(false);
  });

  it('ignores values that are not keys, and hides keys in logs', () => {
    runWithUserKey('short', () => expect(server.isMock).toBe(true));
    runWithUserKey(KEY, () => {
      expect(redactKey(`bad ${KEY}!`)).toBe('bad [key]!');
      expect(userKeyError(new Error('400 API key not valid'))).toContain(
        'rejected',
      );
      expect(userKeyError(new Error('429 quota'))).toContain('limit');
    });
    expect(userKeyError(new Error('API key not valid'))).toBeUndefined();
  });
});
