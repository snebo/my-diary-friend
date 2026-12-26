import { LlmService } from './llm.service';

describe('requests sent to Gemini', () => {
  const realFetch = global.fetch;
  const sent: any[] = [];

  beforeAll(() => {
    global.fetch = jest.fn(async (input: any, init?: any) => {
      const request = new Request(input, init);
      sent.push(JSON.parse(await request.text()));
      return new Response('{"error":{"message":"busy"}}', { status: 503 });
    }) as never;
  });
  afterAll(() => {
    global.fetch = realFetch;
  });

  it('caps output, turns thinking off and does not retry in a loop', async () => {
    const service = new LlmService({
      get: (name: string) =>
        name === 'GOOGLE_MODEL_NAME' ? 'gemini-2.5-flash-lite' : undefined,
      getOrThrow: () => 'fake-key',
    } as never);
    service.onModuleInit();

    await expect(
      service.generateCompletion('Summarise: hello'),
    ).rejects.toThrow();

    expect(sent.length).toBeLessThanOrEqual(2);
    expect(sent[0].generationConfig).toMatchObject({
      maxOutputTokens: 700,
      thinkingConfig: { thinkingBudget: 0 },
    });
  }, 30_000);
});
