/** Keeps what is sent to the model, and how often, small. */
import type { RetrievalContextResult } from '../retrieval/retrieval.service';

export interface HistoryMessage {
  role: string;
  content: string;
}

const HISTORY_CHARS = 2000;
const HISTORY_MESSAGE_CHARS = 600;
const SNIPPETS = 4;
const SNIPPET_CHARS = 300;
const FACTS_PER_PERSON = 5;
const FACT_CHARS = 150;

const clip = (text: string, max: number) =>
  text.length <= max ? text : `${text.slice(0, max - 3)}...`;

/** The newest messages that fit the budget, oldest first. */
export function trimHistory(history: HistoryMessage[]): HistoryMessage[] {
  const kept: HistoryMessage[] = [];
  let used = 0;
  for (const message of [...history].reverse()) {
    const content = clip(message.content, HISTORY_MESSAGE_CHARS);
    if (used + content.length > HISTORY_CHARS) break;
    used += content.length;
    kept.unshift({ role: message.role, content });
  }
  return kept;
}

/**
 * Recalled memories and people, leaving out anything the model already gets
 * (the message itself, recent history, repeats and bare topic labels).
 */
export function compactContext(
  input: string,
  retrieval: RetrievalContextResult,
  history: HistoryMessage[],
): string {
  const seen = new Set([input, ...history.map((message) => message.content)]);
  const snippets: string[] = [];
  for (const { content } of retrieval.semantic_results) {
    if (snippets.length === SNIPPETS) break;
    if (content.startsWith('Topic: ') || seen.has(content)) continue;
    seen.add(content);
    snippets.push(`- ${clip(content, SNIPPET_CHARS)}`);
  }

  const people = retrieval.people_results.map((person) => {
    const facts = person.facts
      .slice(-FACTS_PER_PERSON)
      .map((fact) => clip(fact, FACT_CHARS))
      .join('; ');
    return `- ${person.name} (${person.relationship ?? 'unknown'}): ${facts}`;
  });

  return [
    snippets.length ? `RELEVANT MEMORIES:\n${snippets.join('\n')}` : '',
    people.length ? `KNOWN PEOPLE FACTS:\n${people.join('\n')}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');
}

const SMALL_TALK =
  /^(hi|hello|hey|thanks|thank you|ok|okay|yes|no|sure|cool|nice|good (morning|night|evening))\b/i;

/**
 * False for messages with nothing to remember (greetings, bare questions), so
 * they do not cost a second model call.
 */
export function worthExtracting(text: string): boolean {
  const statements = text
    .split(/(?<=[.!?])\s+|\n+/)
    .filter((sentence) => !sentence.trim().endsWith('?'))
    .join(' ')
    .trim();
  const words = statements.split(/\s+/).filter(Boolean).length;
  if (words < 3) return false;
  return !(words <= 4 && SMALL_TALK.test(statements));
}

export class LlmLimitError extends Error {
  constructor() {
    super('The daily AI limit has been reached. Please try again tomorrow.');
  }
}

/** A ceiling on model calls per UTC day for this process. 0 turns it off. */
export class DailyCallLimit {
  private day = '';
  private used = 0;

  constructor(private readonly limit: number) {}

  take(now: Date = new Date()) {
    const today = now.toISOString().slice(0, 10);
    if (today !== this.day) {
      this.day = today;
      this.used = 0;
    }
    if (this.limit > 0 && this.used >= this.limit) throw new LlmLimitError();
    this.used += 1;
  }
}
