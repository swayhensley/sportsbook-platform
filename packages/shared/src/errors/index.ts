/* ─────────────────────────────────────────────
   Sportsbook Platform — Typed Error Classes
   Per CLAUDE.md §4 Error Handling:
   Service layer throws these → route handler
   maps to HTTP error via @fastify/sensible.
   ───────────────────────────────────────────── */

export class AppError extends Error {
  public readonly code: string;
  public readonly statusCode: number;
  public readonly details?: Record<string, unknown>;

  constructor(
    message: string,
    code: string,
    statusCode: number = 500,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class NotFoundError extends AppError {
  constructor(entity: string, id?: string) {
    super(
      id ? `${entity} with id '${id}' not found` : `${entity} not found`,
      "NOT_FOUND",
      404
    );
    this.name = "NotFoundError";
  }
}

export class UnauthorizedError extends AppError {
  constructor(message: string = "Authentication required") {
    super(message, "UNAUTHORIZED", 401);
    this.name = "UnauthorizedError";
  }
}

export class ForbiddenError extends AppError {
  constructor(message: string = "Insufficient permissions") {
    super(message, "FORBIDDEN", 403);
    this.name = "ForbiddenError";
  }
}

export class ValidationError extends AppError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(message, "VALIDATION_ERROR", 400, details);
    this.name = "ValidationError";
  }
}

export class InsufficientFundsError extends AppError {
  constructor(required?: string, available?: string) {
    super("Insufficient funds", "INSUFFICIENT_FUNDS", 422, {
      ...(required !== undefined && { required }),
      ...(available !== undefined && { available }),
    });
    this.name = "InsufficientFundsError";
  }
}

export class BetRejectedError extends AppError {
  // `code` defaults to the generic BET_REJECTED; specific rejections (e.g. the
  // bonus stake/min-odds gates) pass a discriminating code + structured details
  // so the client can map copy without parsing the human message. Details carry
  // the authoritative at-rejection values, mirroring InsufficientFundsError.
  constructor(reason: string, code: string = "BET_REJECTED", details?: Record<string, unknown>) {
    super(`Bet rejected: ${reason}`, code, 422, details);
    this.name = "BetRejectedError";
  }
}

export class MarketSuspendedError extends AppError {
  constructor(marketId?: string) {
    super(
      marketId
        ? `Market '${marketId}' is currently suspended`
        : "Market is currently suspended",
      "MARKET_SUSPENDED",
      422
    );
    this.name = "MarketSuspendedError";
  }
}

export class OddsChangedError extends AppError {
  constructor(message: string) {
    super(message, "ODDS_CHANGED", 422);
    this.name = "OddsChangedError";
  }
}

export class DuplicateBetError extends AppError {
  constructor(betSlipId: string) {
    super("This bet has already been placed", "DUPLICATE_BET", 409, {
      betSlipId,
    });
    this.name = "DuplicateBetError";
  }
}

/** @deprecated Use OddsChangedError instead */
export class OddsStaleError extends AppError {
  constructor(selectionId: string) {
    super(
      `Odds for selection '${selectionId}' have changed`,
      "ODDS_CHANGED",
      422
    );
    this.name = "OddsStaleError";
  }
}

export class RateLimitError extends AppError {
  constructor(retryAfterMs?: number) {
    super("Too many requests", "RATE_LIMITED", 429, {
      ...(retryAfterMs !== undefined && { retryAfterMs }),
    });
    this.name = "RateLimitError";
  }
}

export class ProviderError extends AppError {
  constructor(provider: string, message: string) {
    super(`Provider '${provider}' error: ${message}`, "PROVIDER_ERROR", 502);
    this.name = "ProviderError";
  }
}

export class IdempotencyConflictError extends AppError {
  constructor(key: string) {
    super(
      `Request with idempotency key '${key}' already processed`,
      "IDEMPOTENCY_CONFLICT",
      409
    );
    this.name = "IdempotencyConflictError";
  }
}

export class SelfExclusionActiveError extends AppError {
  constructor() {
    super(
      "Account is currently under self-exclusion",
      "SELF_EXCLUSION_ACTIVE",
      403
    );
    this.name = "SelfExclusionActiveError";
  }
}

export class AccountSuspendedError extends AppError {
  constructor() {
    super("Account is suspended", "ACCOUNT_SUSPENDED", 403);
    this.name = "AccountSuspendedError";
  }
}

export class ConfigurationError extends AppError {
  constructor(name: string) {
    super(
      `Required environment variable "${name}" is missing or empty`,
      "CONFIGURATION_ERROR",
      500
    );
    this.name = "ConfigurationError";
  }
}
