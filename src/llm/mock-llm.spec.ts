import { hashEmbedding } from '../embeddings/hash-embedding';
import { mockExtract, mockSummary } from './mock-llm';

describe('mockExtract', () => {
  it('finds people, their facts, feelings and first-person facts', () => {
    const data = mockExtract(
      'I started a pottery class with my friend Ada. Ada brought snacks. I was excited.',
    );

    expect(data.people).toEqual([
      {
        name: 'Ada',
        relationship: 'friend',
        facts: [
          'I started a pottery class with my friend Ada.',
          'Ada brought snacks.',
        ],
      },
    ]);
    expect(data.emotional_tone).toContain('happy');
    expect(data.key_facts).toEqual([
      'I started a pottery class with my friend Ada.',
    ]);
  });

  it('recognises people it already knows', () => {
    expect(mockExtract('Maya rang today.', ['Maya']).people[0].name).toBe(
      'Maya',
    );
  });

  it('summarises a document from its first sentences', () => {
    expect(mockSummary('Summarise:\n\n# Notes\nOne. Two. Three.')).toBe(
      'One. Two.',
    );
  });
});

describe('hashEmbedding', () => {
  const similarity = (a: string, b: string) => {
    const other = hashEmbedding(b);
    return hashEmbedding(a).reduce((sum, x, i) => sum + x * other[i], 0);
  };

  it('is a 384-dimension unit vector, even for empty text', () => {
    const vector = hashEmbedding('');
    expect(vector).toHaveLength(384);
    expect(Math.hypot(...vector)).toBeCloseTo(1);
  });

  it('places texts that share words closer together', () => {
    expect(
      similarity('my sister likes running', 'running with my sister'),
    ).toBeGreaterThan(
      similarity('my sister likes running', 'the bakery had a good weekend'),
    );
  });
});
