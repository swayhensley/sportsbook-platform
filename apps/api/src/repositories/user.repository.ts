import { prisma, Prisma, User, UserProfile, UserSession } from "@repo/db";

export class UserRepository {
  async createUser(
    data: {
      phone: string;
      passwordHash: string;
      email?: string;
      firstName?: string;
      lastName?: string;
      dateOfBirth?: Date;
      verificationStatus?: "NOT_STARTED" | "PENDING" | "VERIFIED" | "REJECTED";
    },
    txClient?: Prisma.TransactionClient
  ): Promise<User & { profile: UserProfile | null }> {
    const client = txClient ?? prisma;
    return client.user.create({
      data: {
        phone: data.phone,
        passwordHash: data.passwordHash,
        email: data.email || null,
        verificationStatus: data.verificationStatus ?? "NOT_STARTED",
        profile: {
          create: {
            firstName: data.firstName || null,
            lastName: data.lastName || null,
            dateOfBirth: data.dateOfBirth ?? null,
            country: "KE",
          },
        },
      },
      include: {
        profile: true,
      },
    });
  }

  /**
   * Find a user by their ID
   */
  async findUserById(id: string): Promise<(User & { profile: UserProfile | null }) | null> {
    return prisma.user.findUnique({
      where: { id },
      include: {
        profile: true,
      },
    });
  }

  /**
   * Find user by phone number or email (identifier)
   */
  async findUserByIdentifier(identifier: string): Promise<(User & { profile: UserProfile | null }) | null> {
    // If identifier looks like email, search email first
    const isEmail = identifier.includes("@");
    if (isEmail) {
      return prisma.user.findUnique({
        where: { email: identifier },
        include: {
          profile: true,
        },
      });
    }

    // Otherwise, normalize phone for searching
    let normalizedPhone = identifier.trim();
    if (!normalizedPhone.startsWith("+")) {
      if (normalizedPhone.startsWith("0")) {
        normalizedPhone = "+254" + normalizedPhone.substring(1);
      } else if (normalizedPhone.startsWith("254")) {
        normalizedPhone = "+" + normalizedPhone;
      } else {
        normalizedPhone = "+254" + normalizedPhone;
      }
    }

    return prisma.user.findUnique({
      where: { phone: normalizedPhone },
      include: {
        profile: true,
      },
    });
  }

  /**
   * Update the user's last login timestamp
   */
  async updateLastLogin(userId: string): Promise<void> {
    await prisma.user.update({
      where: { id: userId },
      data: { lastLoginAt: new Date() },
    });
  }

  /**
   * Create a new UserSession record
   */
  async createUserSession(data: {
    userId: string;
    refreshToken: string;
    expiresAt: Date;
    ipAddress?: string;
    userAgent?: string;
  }): Promise<UserSession> {
    return prisma.userSession.create({
      data: {
        userId: data.userId,
        refreshToken: data.refreshToken,
        expiresAt: data.expiresAt,
        ipAddress: data.ipAddress || null,
        userAgent: data.userAgent || null,
      },
    });
  }

  /**
   * Find a session by its refresh token
   */
  async findSessionByRefreshToken(refreshToken: string): Promise<UserSession | null> {
    return prisma.userSession.findFirst({
      where: {
        refreshToken,
        revokedAt: null,
        expiresAt: {
          gt: new Date(),
        },
      },
    });
  }

  /**
   * Revoke a single refresh token session
   */
  async revokeSession(refreshToken: string): Promise<void> {
    await prisma.userSession.updateMany({
      where: { refreshToken },
      data: { revokedAt: new Date() },
    });
  }

  /**
   * Revoke all active sessions for a user
   */
  async revokeAllUserSessions(userId: string): Promise<void> {
    await prisma.userSession.updateMany({
      where: {
        userId,
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });
  }
}
