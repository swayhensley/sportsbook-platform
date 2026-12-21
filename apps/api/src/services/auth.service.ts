import { UserRepository } from "../repositories/user.repository.js";
import { WalletRepository } from "../repositories/wallet.repository.js";
import { hashPassword, verifyPassword } from "../lib/password.js";
import { signAccessToken, signRefreshToken, verifyRefreshToken } from "../lib/jwt.js";
import { ValidationError, UnauthorizedError, AppError } from "@repo/shared";
import { createSmsProvider } from "./sms-provider.js";
import type {
  RegisterRequest,
  LoginRequest,
  AuthTokens,
  AuthUser
} from "@repo/shared";
import { UserStatus, Role, prisma as defaultPrisma, prisma } from "@repo/db";
import { config } from "../config.js";

/**
 * Whole years between `dob` and `asOf` (UTC), counted the human way: the year
 * difference minus one if this year's birthday hasn't happened yet. Pure — the
 * caller passes the reference clock so the 18+ gate is deterministic + testable.
 */
export function ageInYears(dob: Date, asOf: Date): number {
  let age = asOf.getUTCFullYear() - dob.getUTCFullYear();
  const monthDelta = asOf.getUTCMonth() - dob.getUTCMonth();
  if (monthDelta < 0 || (monthDelta === 0 && asOf.getUTCDate() < dob.getUTCDate())) {
    age -= 1;
  }
  return age;
}

export interface AuthServiceDeps {
  userRepository?: UserRepository;
  walletRepository?: WalletRepository;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db?: any;
}

export class AuthService {
  private userRepository: UserRepository;
  private walletRepository: WalletRepository;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private db: any;

  constructor(deps?: AuthServiceDeps) {
    this.userRepository = deps?.userRepository ?? new UserRepository();
    this.walletRepository = deps?.walletRepository ?? new WalletRepository();
    this.db = deps?.db ?? defaultPrisma;
  }

  /**
   * Helper to format User model to AuthUser shared contract type
   */
  private formatAuthUser(user: any): AuthUser {
    return {
      id: user.id,
      publicId: user.publicId,
      phone: user.phone,
      email: user.email,
      role: user.role as "PLAYER" | "ADMIN",
      status: user.status,
      verificationStatus: user.verificationStatus,
      profile: user.profile ? {
        firstName: user.profile.firstName,
        lastName: user.profile.lastName,
        country: user.profile.country,
        currency: "KES",
      } : null,
      lastLoginAt: user.lastLoginAt ? user.lastLoginAt.toISOString() : null,
      createdAt: user.createdAt.toISOString(),
    };
  }

  /**
   * Normalize Kenyan phone number format
   */
  private normalizePhone(phone: string): string {
    let clean = phone.trim().replace(/^\+/, "");
    if (clean.startsWith("0")) {
      clean = "254" + clean.substring(1);
    }
    if (!clean.startsWith("254")) {
      clean = "254" + clean;
    }
    return "+" + clean;
  }

  /**
   * Player registration — creates account + wallet atomically.
   * Does NOT issue a session or tokens; the user must log in separately.
   */
  async register(data: RegisterRequest): Promise<{ user: AuthUser }> {
    const normalizedPhone = this.normalizePhone(data.phone);

    // 0. 18+ eligibility gate (BCLB). The self-declared DOB is age-checked
    // SERVER-SIDE — never trust a client-computed age. A missing/malformed DOB or
    // an under-age applicant is refused BEFORE any User/Wallet row is created, so
    // no account, wallet, or downstream event (USER_REGISTERED) is produced.
    // ID-confirmed DOB is a second layer at KYC (manual review now, Smile later).
    const dob = new Date(`${data.dateOfBirth}T00:00:00.000Z`);
    if (Number.isNaN(dob.getTime())) {
      throw new ValidationError("A valid date of birth is required");
    }
    if (ageInYears(dob, new Date()) < config.registrationMinAgeYears) {
      throw new ValidationError(
        `You must be at least ${config.registrationMinAgeYears} years old to register`
      );
    }

    // 1. Check for existing phone/email
    const existingPhone = await this.userRepository.findUserByIdentifier(normalizedPhone);
    if (existingPhone) {
      throw new ValidationError("Phone number is already registered");
    }

    if (data.email) {
      const existingEmail = await this.userRepository.findUserByIdentifier(data.email);
      if (existingEmail) {
        throw new ValidationError("Email address is already registered");
      }
    }

    // 2. Hash password
    const hashed = await hashPassword(data.password);

    // 3. Create User, UserProfile, and Wallet atomically.
    // If wallet creation fails the user row is rolled back — no orphaned users.
    const user = await this.db.$transaction(async (tx: any) => {
      const newUser = await this.userRepository.createUser(
        {
          phone: normalizedPhone,
          passwordHash: hashed,
          email: data.email,
          firstName: data.firstName,
          lastName: data.lastName,
          dateOfBirth: dob,
          // New accounts start UNVERIFIED. This deliberately REVERSES the launch-
          // time auto-VERIFIED shortcut so (1) the withdrawal KYC gate is real and
          // (2) the KYC VERIFIED transition — which activates the bonus in B-impl-3
          // — is meaningful. NOT_STARTED = registered, KYC not yet begun.
          verificationStatus: "NOT_STARTED",
        },
        tx
      );
      await this.walletRepository.createWallet(newUser.id, tx);
      return newUser;
    });

    // Send welcome SMS via Bulk Technologies
    const welcomeMessage = `Welcome to Sportsbook Platform! Your account has been successfully created. Enjoy the best betting odds!`;
    const smsProvider = createSmsProvider();
    smsProvider.send({
      to: normalizedPhone,
      message: welcomeMessage
    }).catch(err => {
      console.error("Failed to send welcome SMS:", err);
    });

    return { user: this.formatAuthUser(user) };
  }

  /**
   * Player login flow
   */
  async login(data: LoginRequest, ipAddress?: string, userAgent?: string): Promise<{ tokens: AuthTokens; user: AuthUser }> {
    const user = await this.userRepository.findUserByIdentifier(data.identifier);
    
    if (!user) {
      throw new ValidationError("Phone number or email is not registered");
    }

    if (user.status !== UserStatus.ACTIVE) {
      throw new UnauthorizedError(`Account is ${user.status.toLowerCase()}`);
    }

    if (user.passwordHash === null) {
      throw new AppError("Welcome! Please verify your phone number and set up a password for our new platform.", "LEGACY_USER_SETUP", 400);
    }

    // Verify password match
    const isValid = await verifyPassword(user.passwordHash, data.password);
    if (!isValid) {
      throw new ValidationError("Incorrect password");
    }

    // Update last login timestamp
    await this.userRepository.updateLastLogin(user.id);

    // Generate session
    const accessToken = signAccessToken({ userId: user.id, role: user.role ?? Role.PLAYER });
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const session = await this.userRepository.createUserSession({
      userId: user.id,
      refreshToken: crypto.randomUUID(),
      expiresAt,
      ipAddress,
      userAgent,
    });

    const refreshToken = signRefreshToken({ userId: user.id, sessionId: session.id });

    const tokens: AuthTokens = {
      accessToken,
      refreshToken,
      expiresIn: 900,
    };

    return {
      tokens,
      user: this.formatAuthUser(user),
    };
  }

  /**
   * Refresh session tokens
   */
  async refreshSession(token: string): Promise<AuthTokens> {
    try {
      // 1. Verify refresh token signature and extract sessionId
      const decoded = verifyRefreshToken(token);

      // 2. Look up the session by its DB id (stored in JWT payload)
      const sessionById = await prisma.userSession.findFirst({
        where: {
          id: decoded.sessionId,
          revokedAt: null,
          expiresAt: {
            gt: new Date(),
          },
        },
      });

      if (!sessionById) {
        throw new UnauthorizedError("Session expired or revoked");
      }

      // 3. Revoke old session (Token Rotation)
      await prisma.userSession.update({
        where: { id: sessionById.id },
        data: { revokedAt: new Date() },
      });

      // 4. Create new session
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
      const newSession = await this.userRepository.createUserSession({
        userId: sessionById.userId,
        refreshToken: crypto.randomUUID(),
        expiresAt,
        ipAddress: sessionById.ipAddress || undefined,
        userAgent: sessionById.userAgent || undefined,
      });

      // Look up current role so refresh tokens carry up-to-date role
      const freshUser = await this.userRepository.findUserById(sessionById.userId);
      const role = freshUser?.role ?? Role.PLAYER;

      // Sign fresh tokens
      const accessToken = signAccessToken({ userId: sessionById.userId, role });
      const refreshToken = signRefreshToken({ userId: sessionById.userId, sessionId: newSession.id });

      return {
        accessToken,
        refreshToken,
        expiresIn: 900,
      };

    } catch (error: any) {
      throw new UnauthorizedError(error.message || "Invalid session refresh token");
    }
  }

  /**
   * Logout user session
   */
  async logout(token: string): Promise<void> {
    try {
      const decoded = verifyRefreshToken(token);
      await prisma.userSession.update({
        where: { id: decoded.sessionId },
        data: { revokedAt: new Date() },
      });
    } catch {
      // Silently fail if token is already expired/invalid
    }
  }

  /**
   * Get currently authenticated user
   */
  async getCurrentUser(userId: string): Promise<AuthUser> {
    const user = await this.userRepository.findUserById(userId);
    if (!user) {
      throw new UnauthorizedError("User not found");
    }
    return this.formatAuthUser(user);
  }

  /**
   * Verify user existence by phone number
   */
  async verifyUserExists(phone: string): Promise<void> {
    const normalizedPhone = this.normalizePhone(phone);
    const user = await this.userRepository.findUserByIdentifier(normalizedPhone);
    if (!user) {
      throw new ValidationError("Phone number is not registered");
    }
  }

  /**
   * Reset player password
   */
  async resetPassword(phone: string, newPassword: string): Promise<void> {
    const normalizedPhone = this.normalizePhone(phone);
    const user = await this.userRepository.findUserByIdentifier(normalizedPhone);
    if (!user) {
      throw new ValidationError("Phone number is not registered");
    }
    const hashed = await hashPassword(newPassword);
    // Password reset touches auth credentials ONLY — never the wallet balance.
    // Money is created solely via balanced double-entry postings, never a direct
    // availableAmount write here.
    await this.db.user.update({
      where: { id: user.id },
      data: { passwordHash: hashed },
    });
  }
}
