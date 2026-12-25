export function validate(config: Record<string, unknown>) {
  const errors: string[] = [];
  const has = (key: string) =>
    typeof config[key] === 'string' && (config[key] as string).trim() !== '';

  if (!has('DATABASE_URL')) errors.push('DATABASE_URL is required');

  if (!has('JWT_SECRET')) {
    errors.push('JWT_SECRET is required');
  } else if ((config.JWT_SECRET as string).length < 16) {
    errors.push('JWT_SECRET must be at least 16 characters');
  }

  const llm = config.LLM_PROVIDER ?? 'gemini';
  if (llm !== 'gemini' && llm !== 'mock') {
    errors.push('LLM_PROVIDER must be "gemini" or "mock"');
  }
  if (llm === 'gemini' && !has('GOOGLE_API_KEY')) {
    errors.push('GOOGLE_API_KEY is required unless LLM_PROVIDER=mock');
  }

  const embeddings = config.EMBEDDINGS_PROVIDER ?? 'local';
  if (embeddings !== 'local' && embeddings !== 'hash') {
    errors.push('EMBEDDINGS_PROVIDER must be "local" or "hash"');
  }

  if (errors.length > 0) {
    throw new Error(`Invalid environment: ${errors.join('; ')}`);
  }
  return config;
}
