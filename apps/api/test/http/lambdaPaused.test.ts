import { describe, expect, it } from 'vitest';

// Paused: the database is gone, so even settings that would fail to load must not be read.
process.env.SERVICE_PAUSED = 'true';
process.env.DATA_STORE = 'postgres';
delete process.env.DATABASE_URL;
const { handler } = await import('../../src/lambda.js');

describe('lambda handler while the service is paused', () => {
  it('answers HTTP requests with 503 and a message, without touching the database', async () => {
    const res = (await handler({ rawPath: '/api/rooms', requestContext: { http: { method: 'GET' } } }, {} as never)) as {
      statusCode: number;
      headers: Record<string, string>;
      body: string;
    };
    expect(res.statusCode).toBe(503);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(JSON.parse(res.body).error.message).toContain('停止');
  });

  it('skips scheduled maintenance events', async () => {
    expect(await handler({ action: 'close-due' }, {} as never)).toEqual({ paused: true });
  });
});
