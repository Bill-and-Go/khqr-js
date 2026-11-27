import { khqrDecimals, khqrTakes } from './money.js';

/**
 * @bill-and-go/khqr/bakong (#1687): NBC's Bakong Open API, asked whether a KHQR was paid. You make the
 * KHQR yourself (`encodeKhqr`); Bakong knows it by the md5 of its text (`khqrMd5`). Only `fetch`:
 * it runs wherever `fetch` does. Asking never throws: a dropped connection or a refusal is
 * "pending", and the caller asks again.
 *
 * Bakong's token is made for an email at api-bakong.nbc.gov.kh. When Bakong refuses it as run out
 * (HTTP 401) and an email is given, it is renewed once, kept by the client, and handed to
 * `onTokenRenewed` so it can be stored for the next start.
 */

export const BAKONG_URL = 'https://api-bakong.nbc.gov.kh';

/** What Bakong says of a KHQR: paid, failed, or not yet. */
export type BakongStatus = 'pending' | 'paid' | 'failed';

export type BakongLogLevel = 'info' | 'warn' | 'error';

export interface BakongConfig {
  /** Your Bakong Open API token. Empty: nothing is asked (`configured` is false). */
  token: string;
  /** The email the token was made for: a refused token is renewed for it. */
  email?: string;
  /** Bakong's address; NBC's production API unless given. */
  baseUrl?: string;
  /** Your `fetch`, for a test or a runtime without a global one. Read at each call otherwise. */
  fetch?: typeof fetch;
  /** How long one call may take, in milliseconds. 8 seconds unless given. */
  timeoutMs?: number;
  /** Told the new token after a renewal, to keep it. */
  onTokenRenewed?: (token: string) => void;
  /** Told what happened, without a secret in it. Silent unless given. */
  log?: (level: BakongLogLevel, message: string) => void;
}

/** What a payment must be for Bakong's answer to count: the account, the amount and the money the QR asked for. */
export interface BakongExpected {
  accountId: string;
  /** Integer minor units: riel whole, dollars in cents. */
  amount: number;
  /** `KHR` or `USD`. */
  currency: string;
}

/** What Bakong answers about one KHQR, by the md5 of its text. */
interface BakongCheck {
  responseCode?: number;
  responseMessage?: string;
  /** 1: no such transaction (yet); 3: it failed. */
  errorCode?: number | null;
  data?: { toAccountId?: string; amount?: number; currency?: string; hash?: string } | null;
}

export class BakongClient {
  private tokenNow: string;

  constructor(private readonly config: BakongConfig) {
    this.tokenNow = config.token;
  }

  /** A token is held: Bakong can be asked. */
  get configured(): boolean {
    return this.tokenNow !== '';
  }

  /** The token in use: the one given, or the one a renewal gave. */
  get token(): string {
    return this.tokenNow;
  }

  /**
   * Paid, failed or not yet — and paid only when the account, the amount and the money match what
   * the QR asked for. Real money that does not match is never "paid": it is "pending", and a person
   * confirms it.
   */
  async check(md5: string, expected: BakongExpected): Promise<BakongStatus> {
    if (!this.configured || !khqrTakes(expected.currency)) return 'pending';
    const res = await this.authorized('/v1/check_transaction_by_md5', { md5 });
    if (!res?.ok) {
      if (res) this.log('warn', `Bakong check answered ${res.status}`);
      return 'pending';
    }
    const body = (await res.json().catch(() => null)) as BakongCheck | null;
    if (!body) return 'pending';
    if (body.responseCode === 0 && body.data) {
      const d = body.data;
      const major = expected.amount / 10 ** khqrDecimals(expected.currency);
      const matches =
        (d.toAccountId ?? '').toLowerCase() === expected.accountId.toLowerCase() &&
        (d.currency ?? '').toUpperCase() === expected.currency &&
        Math.abs(Number(d.amount) - major) < 0.005;
      if (!matches) {
        this.log('error', `Bakong ${md5}: paid to ${d.toAccountId} ${d.amount} ${d.currency}, not what the QR asked`);
        return 'pending';
      }
      return 'paid';
    }
    if (body.errorCode === 3) return 'failed';
    return 'pending';
  }

  /**
   * Is `name@bank` a Bakong account? Bakong's `check_bakong_account`. It says only yes or no: Bakong
   * gives no account holder's name. True: it exists; false: Bakong said there is no such account;
   * null: it could not be asked (no token, no answer, an answer not read).
   */
  async accountExists(accountId: string): Promise<boolean | null> {
    if (!this.configured) return null;
    const res = await this.authorized('/v1/check_bakong_account', { accountId });
    if (!res?.ok) {
      if (res) this.log('warn', `Bakong account check answered ${res.status}`);
      return null;
    }
    const body = (await res.json().catch(() => null)) as BakongCheck | null;
    if (!body) return null;
    if (body.responseCode === 0) return true;
    // "No such account" is a refusal with its reason as an error code; anything else is not understood.
    if (body.responseCode === 1 && body.errorCode != null) return false;
    return null;
  }

  /** A fresh token for the email. False when there is no email or Bakong would not give one. */
  async renewToken(): Promise<boolean> {
    if (!this.config.email) return false;
    const res = await this.post('/v1/renew_token', { email: this.config.email }, false);
    const body = res?.ok ? ((await res.json().catch(() => null)) as { data?: { token?: string } } | null) : null;
    const token = body?.data?.token;
    if (!token) {
      this.log('error', 'Bakong refused the token and did not renew it: set a new token');
      return false;
    }
    this.tokenNow = token;
    this.log('info', 'Bakong token renewed');
    this.config.onTokenRenewed?.(token);
    return true;
  }

  /** One call with the token; a 401 renews it once and asks again. */
  private async authorized(path: string, body: unknown): Promise<Response | null> {
    const res = await this.post(path, body);
    if (res?.status === 401 && (await this.renewToken())) return this.post(path, body);
    return res;
  }

  private async post(path: string, body: unknown, auth = true): Promise<Response | null> {
    const send = this.config.fetch ?? globalThis.fetch;
    try {
      return await send(`${(this.config.baseUrl ?? BAKONG_URL).replace(/\/$/, '')}${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(auth ? { authorization: `Bearer ${this.tokenNow}` } : {}) },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(this.config.timeoutMs ?? 8000),
      });
    } catch (e) {
      this.log('warn', `Bakong ${path} did not answer: ${e instanceof Error ? e.message : String(e)}`);
      return null;
    }
  }

  private log(level: BakongLogLevel, message: string): void {
    this.config.log?.(level, message);
  }
}
