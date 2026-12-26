/**
 * A visitor's own Gemini key. It arrives with a request, is held in memory only
 * while that request (and the background work it starts) runs, and is never
 * stored or logged.
 */
import { AsyncLocalStorage } from 'async_hooks';

export const USER_KEY_HEADER = 'x-gemini-key';

const storage = new AsyncLocalStorage<string>();

/** The shape of a Google API key; anything else is ignored. */
export function cleanUserKey(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const key = value.trim();
  return /^[A-Za-z0-9_\-.]{20,200}$/.test(key) ? key : undefined;
}

export function runWithUserKey<T>(key: unknown, work: () => T): T {
  const clean = cleanUserKey(key);
  return clean ? storage.run(clean, work) : work();
}

export function currentUserKey(): string | undefined {
  return storage.getStore();
}

/** Removes the current key from text that is about to be logged. */
export function redactKey(text: string): string {
  const key = currentUserKey();
  return key ? text.split(key).join('[key]') : text;
}

/** A message worth showing to someone whose own key failed. */
export function userKeyError(error: unknown): string | undefined {
  if (!currentUserKey()) return undefined;
  const text = error instanceof Error ? error.message : String(error);
  if (/api key|api_key|permission|unauthenticated|\b40[13]\b/i.test(text)) {
    return 'Google rejected your Gemini key. Check it under "AI replies".';
  }
  if (/quota|rate limit|resource.?exhausted|\b429\b/i.test(text)) {
    return 'Your Gemini key has reached its Google limit. Try again later.';
  }
  return undefined;
}
