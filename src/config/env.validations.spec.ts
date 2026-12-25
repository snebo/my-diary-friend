import { validate } from './env.validations';

const base = {
  DATABASE_URL: 'postgresql://localhost/diary',
  JWT_SECRET: 'a-long-enough-test-secret',
  LLM_PROVIDER: 'mock',
};

describe('environment validation', () => {
  it('refuses to start without JWT_SECRET', () => {
    expect(() => validate({ ...base, JWT_SECRET: undefined })).toThrow(
      'JWT_SECRET is required',
    );
  });

  it('needs no Google key in mock mode', () => {
    expect(() => validate(base)).not.toThrow();
  });

  it('needs a Google key otherwise', () => {
    expect(() => validate({ ...base, LLM_PROVIDER: 'gemini' })).toThrow(
      'GOOGLE_API_KEY',
    );
  });
});
