import { api, ApiClientError } from "../api";
import type { PlaceBetRequest, PlaceBetResponse, ApiResponse } from "@repo/shared";

export class ApiError extends Error {
  public readonly code: string;
  public readonly statusCode: number;
  public readonly details?: any;

  constructor(code: string, statusCode: number, message: string, details?: any) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

export async function placeBet(payload: PlaceBetRequest): Promise<PlaceBetResponse> {
  try {
    const response = await api.post<ApiResponse<PlaceBetResponse>>("/bets/place", payload);
    return response.data;
  } catch (error: any) {
    if (error instanceof ApiClientError) {
      throw new ApiError(error.code, error.status, error.message, error.details);
    }
    throw new ApiError("UNKNOWN_ERROR", 500, error.message || "Something went wrong");
  }
}
