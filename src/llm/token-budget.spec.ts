import {
  compactContext,
  DailyCallLimit,
  LlmLimitError,
  trimHistory,
  worthExtracting,
} from './token-budget';

describe('token budget', () => {
  it('keeps only the newest history that fits', () => {
    const history = Array.from({ length: 10 }, (_, i) => ({
      role: 'user',
      content: `${i}`.repeat(900),
    }));
    const kept = trimHistory(history);

    expect(kept).toHaveLength(3);
    expect(kept[2].content.startsWith('9')).toBe(true);
    expect(kept.every((m) => m.content.length <= 600)).toBe(true);
  });

  it('does not send the model the same text twice', () => {
    const result = (content: string) => ({ content }) as never;
    const context = compactContext(
      'the new message',
      {
        semantic_results: [
          result('the new message'),
          result('said a moment ago'),
          result('Topic: work'),
          result('an old memory'),
          result('an old memory'),
        ],
        people_results: [],
      } as never,
      [{ role: 'user', content: 'said a moment ago' }],
    );

    expect(context).toBe('RELEVANT MEMORIES:\n- an old memory');
  });

  it.each(['hi', 'thank you so much', 'What do you know about Maya?', 'ok'])(
    'skips extraction for %p',
    (text) => expect(worthExtracting(text)).toBe(false),
  );

  it.each(['Maya rang today.', 'No, Maya is moving to Porto instead.'])(
    'extracts from %p',
    (text) => expect(worthExtracting(text)).toBe(true),
  );

  it('stops at the daily limit and resets the next day', () => {
    const limit = new DailyCallLimit(1);
    limit.take(new Date('2026-12-25T10:00:00Z'));

    expect(() => limit.take(new Date('2026-12-25T23:00:00Z'))).toThrow(
      LlmLimitError,
    );
    expect(() => limit.take(new Date('2026-12-26T00:00:00Z'))).not.toThrow();
  });
});
