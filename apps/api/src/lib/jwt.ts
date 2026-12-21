import jwt from "jsonwebtoken";
import { config } from "../config.js";

type AccessTokenPayload = {
  userId: string;
  role: string;
};

type RefreshTokenPayload = {
  userId: string;
  sessionId: string;
};

/**
 * Sign a short-lived access JWT token (15-min)
 */
export function signAccessToken(payload: AccessTokenPayload): string {
  return jwt.sign(payload, config.jwtAccessSecret, {
    expiresIn: "15m",
  });
}

/**
 * Sign a long-lived session refresh JWT token (7-day)
 */
export function signRefreshToken(payload: RefreshTokenPayload): string {
  return jwt.sign(payload, config.jwtRefreshSecret, {
    expiresIn: "7d",
  });
}

/**
 * Verify access JWT token
 */
export function verifyAccessToken(token: string): AccessTokenPayload {
  return jwt.verify(token, config.jwtAccessSecret) as AccessTokenPayload;
}

/**
 * Verify refresh JWT token
 */
export function verifyRefreshToken(token: string): RefreshTokenPayload {
  return jwt.verify(token, config.jwtRefreshSecret) as RefreshTokenPayload;
}
