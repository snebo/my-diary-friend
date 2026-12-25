/**
 * A tiny deterministic "embedding" for demos and tests: words are hashed into
 * a fixed number of buckets, so texts that share words end up close together.
 * It needs no model download and almost no memory. It does not understand
 * meaning; use EMBEDDINGS_PROVIDER=local for that.
 */
const DIMENSIONS = 384;

const STOP_WORDS = new Set(
  (
    'a an and are as at be been but by did do for from had has have he her him his ' +
    'i in is it its me my of on or our she so that the their them then there they ' +
    'this to was we were what when where which who will with you your about just ' +
    'really very am im ive'
  ).split(' '),
);

function stem(word: string): string {
  return word.length > 4 ? word.replace(/(ing|ed|es|s)$/, '') : word;
}

function fnv1a(value: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function hashEmbedding(text: string): number[] {
  const vector = new Array<number>(DIMENSIONS).fill(0);
  const words = text
    .toLowerCase()
    .replace(/['’]/g, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word && !STOP_WORDS.has(word));

  for (const word of words) {
    vector[1 + (fnv1a(stem(word)) % (DIMENSIONS - 1))] += 1;
  }
  // A small constant keeps the vector non-zero (cosine distance needs that).
  vector[0] = 0.1;

  const length = Math.hypot(...vector);
  return vector.map((value) => value / length);
}
