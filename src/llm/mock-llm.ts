/**
 * Stand-ins for Gemini so the app can be tried without an API key. Everything
 * here is rule based: it is meant to show the diary's plumbing (recall, people,
 * memories), not to hold a real conversation.
 */
import type {
  ExtractedData,
  ExtractedPerson,
} from '../pipeline/pipeline.types';
import type { RetrievalContextResult } from '../retrieval/retrieval.service';

const RELATIONS =
  'best friend|friend|sister|brother|mum|mom|dad|mother|father|boss|manager|colleague|coworker|partner|wife|husband|girlfriend|boyfriend|flatmate|roommate|neighbour|neighbor|cousin|aunt|uncle|daughter|son|teacher|mentor';

const FEELINGS: Record<string, RegExp> = {
  happy: /\b(happy|glad|great|excited|proud|fun|enjoyed|lovely)\b/i,
  stressed:
    /\b(stressed|stress|anxious|worried|nervous|overwhelmed|deadline)\b/i,
  sad: /\b(sad|upset|lonely|miss|disappointed|cried)\b/i,
  tired: /\b(tired|exhausted|drained|sleepy)\b/i,
};

const TOPICS: Record<string, RegExp> = {
  work: /\b(work|office|boss|meeting|project|deadline|job)\b/i,
  health: /\b(run|running|gym|sleep|walk|doctor|health|exercise)\b/i,
  family: /\b(mum|mom|dad|sister|brother|family)\b/i,
  learning: /\b(learn|learning|course|study|studying|book|reading)\b/i,
  cooking: /\b(cook|cooking|recipe|dinner|baked?|baking)\b/i,
};

const sentences = (text: string) =>
  text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);

export function mockExtract(
  text: string,
  knownNames: string[] = [],
): ExtractedData {
  const people = new Map<string, ExtractedPerson>();
  const add = (name: string, relationship?: string) => {
    const person = people.get(name) ?? { name, facts: [] };
    person.relationship = relationship?.toLowerCase() ?? person.relationship;
    people.set(name, person);
  };

  const before = new RegExp(`\\b[Mm]y (${RELATIONS}),? ([A-Z][a-z]+)\\b`, 'g');
  for (const match of text.matchAll(before)) add(match[2], match[1]);

  const after = new RegExp(
    `\\b([A-Z][a-z]+)(?:,| is) my (${RELATIONS})\\b`,
    'g',
  );
  for (const match of text.matchAll(after)) add(match[1], match[2]);

  for (const name of knownNames) {
    if (new RegExp(`\\b${name.replace(/\W/g, '.')}\\b`, 'i').test(text)) {
      add(name);
    }
  }

  const all = sentences(text);
  for (const person of people.values()) {
    person.facts = all.filter(
      (sentence) => sentence.includes(person.name) && !sentence.endsWith('?'),
    );
  }

  return {
    people: [...people.values()],
    emotional_tone: Object.keys(FEELINGS).filter((k) => FEELINGS[k].test(text)),
    topics_discussed: Object.keys(TOPICS).filter((k) => TOPICS[k].test(text)),
    key_facts: all.filter(
      (sentence) =>
        !sentence.endsWith('?') &&
        /^(i|i'm|i've|my)\b/i.test(sentence) &&
        /\b(like|love|hate|prefer|started|joined|moved|want|decided|am|i'm|work|got|finished|learning|signed|plan)\b/i.test(
          sentence,
        ),
    ),
  };
}

export function mockReply(
  input: string,
  retrieval: RetrievalContextResult,
): string {
  const parts: string[] = [];
  const tone = mockExtract(input).emotional_tone[0];
  const isQuestion = input.trim().endsWith('?');

  if (tone === 'happy') parts.push('That sounds like a good moment.');
  else if (tone === 'stressed') parts.push('That sounds like a lot to carry.');
  else if (tone === 'sad') parts.push("I'm sorry, that sounds hard.");
  else if (tone === 'tired')
    parts.push('It sounds like you could use some rest.');
  else if (!isQuestion) parts.push("Thanks for telling me. I've noted it.");

  const person = retrieval.people_results.find((p) => p.facts.length > 0);
  if (person) {
    const who = person.relationship ? ` (your ${person.relationship})` : '';
    parts.push(
      `Here is what I remember about ${person.name}${who}:\n\n` +
        person.facts
          .slice(-3)
          .map((fact) => `- ${fact}`)
          .join('\n'),
    );
  } else {
    const related = retrieval.semantic_results.find(
      (result) =>
        result.content !== input &&
        !result.content.startsWith('Topic: ') &&
        (result.score ?? 1) < 0.75,
    );
    if (related) {
      parts.push(
        `This reminds me of something you wrote: "${related.content}"`,
      );
    } else if (isQuestion) {
      parts.push("I don't have anything about that in your diary yet.");
    }
  }

  parts.push(
    isQuestion
      ? 'Is there anything you would like to add?'
      : 'How are you feeling about it?',
  );
  return parts.join('\n\n');
}

export function mockSummary(prompt: string): string {
  const body = prompt.slice(prompt.indexOf('\n\n') + 2);
  const summary = sentences(body.replace(/^#+.*$/gm, ''))
    .slice(0, 2)
    .join(' ');
  return summary.slice(0, 300) || 'The document has been added to your diary.';
}
