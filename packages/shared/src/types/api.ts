/* ─────────────────────────────────────────────
   Sportsbook Platform — Generic API Response Types
   Used by both frontend (TanStack Query) and
   backend (Fastify route return types).
   ───────────────────────────────────────────── */

/** Successful API response wrapper */
export type ApiResponse<T> = {
  success: true;
  data: T;
  meta?: Record<string, unknown>;
};

/** Error API response */
export type ApiErrorResponse = {
  success: false;
  error: {
    code: string;
    message: string;
    details?: Record<string, unknown>;
  };
};

/** Cursor-based pagination (no offset — per CLAUDE.md) */
export type PaginatedResponse<T> = {
  success: true;
  data: T[];
  pagination: {
    cursor: string | null;
    hasMore: boolean;
    total?: number;
  };
};

/** Pagination request params */
export type PaginationParams = {
  cursor?: string;
  limit?: number;
};
