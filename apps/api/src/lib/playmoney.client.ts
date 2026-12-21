import crypto from "node:crypto";

/**
 * Play-money payment clients (PAYMENT_PROVIDER=playmoney).
 *
 * They stand in for the Daraja STK (deposit) and B2C (withdrawal) clients with
 * the same method signatures, but never call a payment network. The services
 * see `instant === true` and settle the transaction straight away through the
 * same callback path a real provider would use, so the ledger, idempotency
 * fences and double-entry postings are exercised exactly as in production.
 *
 * No real money moves and no provider account or API key is needed.
 */

export interface InstantPaymentClient {
  readonly instant: true;
}

export class PlayMoneyStkClient implements InstantPaymentClient {
  readonly instant = true as const;

  async stkPush(
    _phone: string,
    _amount: number,
    _reference: string,
    _callbackUrl: string
  ): Promise<string> {
    return `PLAY-DEP-${crypto.randomUUID()}`;
  }
}

export class PlayMoneyB2CClient implements InstantPaymentClient {
  readonly instant = true as const;

  async paymentRequest(
    _phone: string,
    _amount: number,
    _withdrawalId: string,
    _resultUrl: string,
    _timeoutUrl: string
  ): Promise<string> {
    return `PLAY-WDR-${crypto.randomUUID()}`;
  }
}

export function isInstantClient(client: unknown): client is InstantPaymentClient {
  return (client as Partial<InstantPaymentClient> | null)?.instant === true;
}
