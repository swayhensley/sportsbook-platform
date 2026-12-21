import type { Redis } from "ioredis";
import { redis as redisSingleton } from "../redis.js";

// ── Constants ─────────────────────────────────────────────────────────────────

const OAUTH_KEY = "mpesa:oauth:token";
const TOKEN_CACHE_TTL = 3500; // Daraja tokens expire at 3600s — cache for 3500s

// ── Types ─────────────────────────────────────────────────────────────────────

interface DarajaOAuthResponse {
  access_token: string;
  expires_in: string;
}

interface DarajaStkPushResponse {
  MerchantRequestID: string;
  CheckoutRequestID: string;
  ResponseCode: string;
  ResponseDescription: string;
  CustomerMessage: string;
}

export interface DarajaClientDeps {
  redis?: Redis | null;
  baseUrl?: string;
}

// ── DarajaClient ──────────────────────────────────────────────────────────────

export class DarajaClient {
  private redis: Redis | null;
  private baseUrl: string;

  constructor(deps?: DarajaClientDeps) {
    this.redis = deps?.redis !== undefined ? deps.redis : redisSingleton;
    this.baseUrl =
      deps?.baseUrl ??
      process.env.DARAJA_BASE_URL ??
      "https://sandbox.safaricom.co.ke";
  }

  /**
   * Fetch or return a cached Daraja OAuth access token.
   * The token is cached in Redis for 3500s (Daraja tokens expire at 3600s).
   * Never fetches a new token if a valid one exists in Redis.
   */
  async getAccessToken(): Promise<string> {
    // Cache hit — return without hitting Daraja
    if (this.redis) {
      const cached = await this.redis.get(OAUTH_KEY);
      if (cached) return cached;
    }

    const consumerKey = process.env.DARAJA_CONSUMER_KEY;
    const consumerSecret = process.env.DARAJA_CONSUMER_SECRET;
    if (!consumerKey || !consumerSecret) {
      throw new Error("DARAJA_CONSUMER_KEY and DARAJA_CONSUMER_SECRET are required");
    }

    const credentials = Buffer.from(`${consumerKey}:${consumerSecret}`).toString("base64");
    const res = await fetch(
      `${this.baseUrl}/oauth/v1/generate?grant_type=client_credentials`,
      { headers: { Authorization: `Basic ${credentials}` } }
    );

    if (!res.ok) {
      throw new Error(`Daraja OAuth failed: ${res.status} ${res.statusText}`);
    }

    const body = (await res.json()) as DarajaOAuthResponse;
    const token = body.access_token;

    // Write to cache so subsequent calls within the TTL skip the network
    if (this.redis) {
      await this.redis.setex(OAUTH_KEY, TOKEN_CACHE_TTL, token);
    }

    return token;
  }

  /**
   * Initiate an STK Push prompt on the customer's phone.
   * Returns the CheckoutRequestID which is the correlation key for the callback.
   *
   * @param phone       - Customer phone in 254XXXXXXXXX format (no + sign)
   * @param amount      - Amount in KES (ceiled to integer — Daraja requirement)
   * @param accountRef  - Short reference shown on the phone prompt
   * @param callbackUrl - HTTPS URL Daraja will POST the result to
   */
  async stkPush(
    phone: string,
    amount: number,
    accountRef: string,
    callbackUrl: string
  ): Promise<string> {
    const shortcode = process.env.DARAJA_SHORTCODE;
    const passkey = process.env.DARAJA_PASSKEY;
    if (!shortcode || !passkey) {
      throw new Error("DARAJA_SHORTCODE and DARAJA_PASSKEY are required");
    }

    const token = await this.getAccessToken();
    const timestamp = formatTimestamp();
    const password = Buffer.from(`${shortcode}${passkey}${timestamp}`).toString("base64");

    const res = await fetch(`${this.baseUrl}/mpesa/stkpush/v1/processrequest`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        BusinessShortCode: shortcode,
        Password: password,
        Timestamp: timestamp,
        TransactionType: "CustomerPayBillOnline",
        Amount: Math.ceil(amount),
        PartyA: phone,
        PartyB: shortcode,
        PhoneNumber: phone,
        CallBackURL: callbackUrl,
        AccountReference: accountRef,
        TransactionDesc: `Sportsbook Platform deposit ${accountRef}`,
      }),
    });

    if (!res.ok) {
      throw new Error(`Daraja STK Push request failed: ${res.status} ${res.statusText}`);
    }

    const body = (await res.json()) as DarajaStkPushResponse;

    if (body.ResponseCode !== "0") {
      throw new Error(body.ResponseDescription ?? "STK Push initiation failed");
    }

    return body.CheckoutRequestID;
  }
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function formatTimestamp(): string {
  const now = new Date();
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
    String(now.getHours()).padStart(2, "0"),
    String(now.getMinutes()).padStart(2, "0"),
    String(now.getSeconds()).padStart(2, "0"),
  ].join("");
}
