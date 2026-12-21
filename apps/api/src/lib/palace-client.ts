/* ─────────────────────────────────────────────────────────────────────────────
   Sportsbook Platform — Gold Palace Casino API Client
   Outbound API client for user management, wallet transfers,
   and game launch URLs.
   ───────────────────────────────────────────────────────────────────────────── */

import { AppError } from "@repo/shared";

export interface PalaceUserInfo {
  user_code: number;
  balance: number;
  currency: string;
}

export interface PalaceProvider {
  provider_id: number;
  provider_name: string;
  status: number;
}

export interface PalaceGame {
  provider_id: number;
  game_code: string;
  game_name: string;
  locale_name: string;
  game_image: string;
  launch_enable: boolean;
  category: string;
  reg_date: string;
}

export interface PalaceWalletResponse {
  user_code: number;
  before_balance: number;
  balance: number;
  amount: number;
}

export interface PalaceLaunchResponse {
  game_url: string;
}

export class PalaceClient {
  private readonly baseUrl: string;
  private readonly apiToken: string;
  private readonly lang: number;

  constructor() {
    this.baseUrl = process.env.PALACE_API_URL || "https://agent.goldslotpalase.com";
    this.apiToken = process.env.PALACE_API_TOKEN || "";
    this.lang = Number(process.env.PALACE_LANG || "1");

    if (!this.apiToken) {
      console.warn("[PalaceClient] Warning: PALACE_API_TOKEN is not defined in the environment.");
    }
  }

  /**
   * Helper to execute a POST request to Palace API
   */
  private async request<T>(path: string, body: unknown = {}): Promise<T> {
    const url = `${this.baseUrl.replace(/\/+$/, "")}/${path.replace(/^\/+/, "")}`;
    const headers = {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${this.apiToken}`,
    };

    try {
      const response = await fetch(url, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
      });

      if (!response.ok) {
        throw new AppError(
          `Palace API request failed with status ${response.status}`,
          "CASINO_API_ERROR",
          response.status
        );
      }

      const envelope = (await response.json()) as {
        code: number;
        message: string;
        data?: T;
      };

      if (envelope.code !== 0) {
        // Map common Palace errors to AppError
        let statusCode = 400;
        let errorCode = "CASINO_API_ERROR";

        if (envelope.message.includes("USER_NOT_FOUND") || envelope.message.includes("INVALID_USER")) {
          statusCode = 404;
          errorCode = "CASINO_USER_NOT_FOUND";
        } else if (envelope.message.includes("INSUFFICIENT_BALANCE")) {
          statusCode = 400;
          errorCode = "INSUFFICIENT_FUNDS";
        }

        throw new AppError(
          envelope.message || "An error occurred with Palace Casino service.",
          errorCode,
          statusCode
        );
      }

      // Some endpoints might return data directly, or envelope has data.
      return envelope.data as T;
    } catch (err) {
      if (err instanceof AppError) throw err;
      throw new AppError(
        err instanceof Error ? err.message : "Failed to connect to casino provider.",
        "CASINO_CONNECTION_ERROR",
        503
      );
    }
  }

  /**
   * Create a new user on Palace
   * POST /v4/user/create
   */
  async createUser(username: string): Promise<number> {
    const data = await this.request<{ user_code: number }>("v4/user/create", {
      name: username,
    });
    return data.user_code;
  }

  /**
   * Get user info & balance from Palace
   * POST /v4/user/info
   */
  async getUserInfo(userCode: number): Promise<PalaceUserInfo> {
    return this.request<PalaceUserInfo>("v4/user/info", {
      user_code: userCode,
    });
  }

  /**
   * Move funds from Sportsbook Platform to Palace Wallet
   * POST /v4/wallet/deposit
   */
  async deposit(userCode: number, amount: number): Promise<PalaceWalletResponse> {
    return this.request<PalaceWalletResponse>("v4/wallet/deposit", {
      user_code: userCode,
      amount,
    });
  }

  /**
   * Withdraw a specific amount from Palace back to Sportsbook Platform
   * POST /v4/wallet/withdraw
   */
  async withdraw(userCode: number, amount: number): Promise<PalaceWalletResponse> {
    return this.request<PalaceWalletResponse>("v4/wallet/withdraw", {
      user_code: userCode,
      amount,
    });
  }

  /**
   * Drain 100% of Palace wallet back to Sportsbook Platform
   * POST /v4/wallet/withdraw-all
   */
  async withdrawAll(userCode: number): Promise<PalaceWalletResponse> {
    return this.request<PalaceWalletResponse>("v4/wallet/withdraw-all", {
      user_code: userCode,
    });
  }

  /**
   * Fetch all active providers from Palace
   * POST /v4/game/providers
   */
  async getProviders(): Promise<PalaceProvider[]> {
    return this.request<PalaceProvider[]>("v4/game/providers", {
      lang: this.lang,
    });
  }

  /**
   * Fetch all games for a given provider
   * POST /v4/game/games
   */
  async getGamesByProvider(providerId: number): Promise<PalaceGame[]> {
    return this.request<PalaceGame[]>("v4/game/games", {
      provider_id: providerId,
      lang: this.lang,
    });
  }

  /**
   * Generate secure iframe game launch URL
   * POST /v4/game/game-url
   */
  async launchGame(
    userCode: number,
    providerId: number,
    gameCode: string,
    returnUrl: string
  ): Promise<string> {
    const data = await this.request<PalaceLaunchResponse>("v4/game/game-url", {
      user_code: userCode,
      provider_id: providerId,
      game_symbol: gameCode,
      lang: this.lang,
      return_url: returnUrl,
      win_ratio: 0, // default config
    });
    return data.game_url;
  }
}
