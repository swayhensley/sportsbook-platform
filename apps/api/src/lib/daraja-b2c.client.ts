import type { Redis } from "ioredis";
import { redis as redisSingleton } from "../redis.js";

// ── Constants ─────────────────────────────────────────────────────────────────

const OAUTH_KEY = "mpesa:oauth:token";
const TOKEN_CACHE_TTL = 3500;

// ── Types ─────────────────────────────────────────────────────────────────────

interface DarajaOAuthResponse {
  access_token: string;
  expires_in: string;
}

interface DarajaB2CResponse {
  ConversationID: string;
  OriginatorConversationID: string;
  ResponseCode: string;
  ResponseDescription: string;
}

export interface DarajaB2CResultParameter {
  Key: string;
  Value: string | number;
}

export interface DarajaB2CCallbackBody {
  Result: {
    ResultType: number;
    ResultCode: number;
    ResultDesc: string;
    OriginatorConversationID: string;
    ConversationID: string;
    TransactionID?: string;
    ResultParameters?: {
      ResultParameter: DarajaB2CResultParameter[];
    };
  };
}

export interface DarajaB2CClientDeps {
  redis?: Redis | null;
  baseUrl?: string;
}

// ── DarajaB2CClient ───────────────────────────────────────────────────────────

export class DarajaB2CClient {
  private redis: Redis | null;
  private baseUrl: string;

  constructor(deps?: DarajaB2CClientDeps) {
    this.redis = deps?.redis !== undefined ? deps.redis : redisSingleton;
    this.baseUrl =
      deps?.baseUrl ??
      process.env.DARAJA_BASE_URL ??
      "https://sandbox.safaricom.co.ke";
  }

  async getAccessToken(): Promise<string> {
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

    if (this.redis) {
      await this.redis.setex(OAUTH_KEY, TOKEN_CACHE_TTL, token);
    }

    return token;
  }

  /**
   * Initiate a B2C payment to a customer's M-Pesa wallet.
   * Returns the ConversationID which is the correlation key for the callback.
   *
   * @param phone       - Customer phone in 254XXXXXXXXX format
   * @param amount      - Amount in KES (ceiled to integer — Daraja requirement)
   * @param withdrawalId - Used as the OriginatorConversationID for traceability
   * @param resultUrl   - HTTPS URL Daraja will POST the result to
   * @param timeoutUrl  - HTTPS URL Daraja will POST a timeout to
   */
  async paymentRequest(
    phone: string,
    amount: number,
    withdrawalId: string,
    resultUrl: string,
    timeoutUrl: string
  ): Promise<string> {
    const shortcode = process.env.DARAJA_B2C_SHORTCODE ?? process.env.DARAJA_SHORTCODE;
    const initiatorName = process.env.DARAJA_B2C_INITIATOR_NAME;
    const securityCredential = process.env.DARAJA_B2C_SECURITY_CREDENTIAL;

    if (!shortcode || !initiatorName || !securityCredential) {
      throw new Error(
        "DARAJA_B2C_SHORTCODE, DARAJA_B2C_INITIATOR_NAME, and DARAJA_B2C_SECURITY_CREDENTIAL are required"
      );
    }

    const token = await this.getAccessToken();

    const res = await fetch(`${this.baseUrl}/mpesa/b2c/v3/paymentrequest`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        OriginatorConversationID: withdrawalId,
        InitiatorName: initiatorName,
        SecurityCredential: securityCredential,
        CommandID: "BusinessPayment",
        Amount: Math.ceil(amount),
        PartyA: shortcode,
        PartyB: phone,
        Remarks: `Sportsbook Platform withdrawal ${withdrawalId.slice(0, 8)}`,
        QueueTimeOutURL: timeoutUrl,
        ResultURL: resultUrl,
        Occasion: "",
      }),
    });

    if (!res.ok) {
      throw new Error(`Daraja B2C request failed: ${res.status} ${res.statusText}`);
    }

    const body = (await res.json()) as DarajaB2CResponse;

    if (body.ResponseCode !== "0") {
      throw new Error(body.ResponseDescription ?? "B2C payment initiation failed");
    }

    return body.ConversationID;
  }
}

// ── Helpers ───────────────────────────────────────────────────────────────────

export function extractB2CReceipt(
  result: DarajaB2CCallbackBody["Result"]
): string | undefined {
  return (result.ResultParameters?.ResultParameter ?? []).find(
    (p) => p.Key === "TransactionReceipt"
  )?.Value as string | undefined;
}
