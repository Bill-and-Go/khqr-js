import { describe, expect, it } from 'vitest';
import { BakongClient } from '../src/bakong';

/** A fake Bakong: answers by path, remembers what it was asked and with which token. */
function fakeBakong(answers: Record<string, (body: Record<string, unknown>, auth: string | undefined) => { status?: number; json: unknown }>) {
  const calls: { path: string; body: Record<string, unknown>; auth: string | undefined }[] = [];
  const fetch = (async (url: string, init: RequestInit) => {
    const path = new URL(url).pathname;
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    const auth = (init.headers as Record<string, string>).authorization;
    calls.push({ path, body, auth });
    const answer = answers[path]?.(body, auth) ?? { status: 404, json: {} };
    return new Response(JSON.stringify(answer.json), { status: answer.status ?? 200 });
  }) as unknown as typeof globalThis.fetch;
  return { fetch, calls };
}

const expected = { accountId: 'shop@aclb', amount: 450, currency: 'USD' };
const paid = { responseCode: 0, data: { toAccountId: 'SHOP@aclb', amount: 4.5, currency: 'USD' } };

describe('BakongClient', () => {
  it('says paid only when the account, the amount and the money match', async () => {
    const { fetch, calls } = fakeBakong({ '/v1/check_transaction_by_md5': () => ({ json: paid }) });
    const bakong = new BakongClient({ token: 'tok', fetch, baseUrl: 'https://bakong.test/' });
    expect(await bakong.check('abc', expected)).toBe('paid');
    expect(calls[0]).toEqual({ path: '/v1/check_transaction_by_md5', body: { md5: 'abc' }, auth: 'Bearer tok' });
    expect(await bakong.check('abc', { ...expected, amount: 451 })).toBe('pending');
    expect(await bakong.check('abc', { ...expected, accountId: 'other@aclb' })).toBe('pending');
    expect(await bakong.check('abc', { ...expected, currency: 'KHR', amount: 450 })).toBe('pending');
  });

  it('reads failed and not yet', async () => {
    let answer: unknown = { responseCode: 1, errorCode: 3 };
    const { fetch } = fakeBakong({ '/v1/check_transaction_by_md5': () => ({ json: answer }) });
    const bakong = new BakongClient({ token: 'tok', fetch });
    expect(await bakong.check('abc', expected)).toBe('failed');
    answer = { responseCode: 1, errorCode: 1 };
    expect(await bakong.check('abc', expected)).toBe('pending');
  });

  it('never asks with no token, and never throws on no answer', async () => {
    const { fetch, calls } = fakeBakong({});
    expect(await new BakongClient({ token: '', fetch }).check('abc', expected)).toBe('pending');
    expect(calls).toHaveLength(0);
    const down = (async () => {
      throw new Error('offline');
    }) as unknown as typeof globalThis.fetch;
    const logged: string[] = [];
    expect(await new BakongClient({ token: 'tok', fetch: down, log: (_l, m) => logged.push(m) }).check('abc', expected)).toBe('pending');
    expect(logged[0]).toMatch(/did not answer/);
  });

  it('renews a refused token once for the email, and hands it on', async () => {
    const { fetch, calls } = fakeBakong({
      '/v1/check_transaction_by_md5': (_b, auth) => (auth === 'Bearer fresh' ? { json: paid } : { status: 401, json: {} }),
      '/v1/renew_token': (body) => ({ json: body.email === 'me@shop.test' ? { data: { token: 'fresh' } } : {} }),
    });
    const kept: string[] = [];
    const bakong = new BakongClient({ token: 'old', email: 'me@shop.test', fetch, onTokenRenewed: (t) => kept.push(t) });
    expect(await bakong.check('abc', expected)).toBe('paid');
    expect(bakong.token).toBe('fresh');
    expect(kept).toEqual(['fresh']);
    expect(calls.find((c) => c.path === '/v1/renew_token')?.auth).toBeUndefined();
  });

  it('asks whether an account exists: yes, no, or could not tell', async () => {
    let answer: unknown = { responseCode: 0 };
    const { fetch } = fakeBakong({ '/v1/check_bakong_account': () => ({ json: answer }) });
    const bakong = new BakongClient({ token: 'tok', fetch });
    expect(await bakong.accountExists('shop@aclb')).toBe(true);
    answer = { responseCode: 1, errorCode: 11 };
    expect(await bakong.accountExists('nobody@aclb')).toBe(false);
    answer = { responseCode: 7 };
    expect(await bakong.accountExists('shop@aclb')).toBeNull();
    expect(await new BakongClient({ token: '' }).accountExists('shop@aclb')).toBeNull();
  });
});
