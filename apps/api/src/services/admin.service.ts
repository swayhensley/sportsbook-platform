import { Prisma, BetStatus, Role, UserStatus, VerificationStatus, PaymentType, PaymentStatus, prisma } from "@repo/db";
import { NotFoundError } from "@repo/shared";
import { BetRepository } from "../repositories/bet.repository.js";
import { hashPassword } from "../lib/password.js";

/**
 * Admin reporting service — read-only platform figures for the admin dashboard.
 *
 * All figures are computed from the BetSlip ledger via SQL aggregates (CLAUDE.md
 * §7 — never a stored running total). Every figure is a single indexed query;
 * there are no per-row loops or N+1 access patterns.
 */

export interface AdminMetrics {
  /** Window start used for the "today" figures (ISO). */
  since: string;
  /** Bets placed today. */
  betsToday: number;
  /** Total stake of bets placed today (KES, 2dp string). */
  stakesToday: string;
  /** Gross gaming revenue today = stakes placed today − payouts settled today. */
  ggrToday: string;
  /** Current open liability = potential payout across all unsettled bets. */
  openLiability: string;
  /** Total users in the database. */
  totalUsers: number;
  /** Users registered today. */
  todayRegs: number;
  /** Users registered this month. */
  monthlyRegs: number;
  /** Total balance across all wallets in the database. */
  totalBalance: string;
  /** Successful deposits today (count + amount KES). */
  todayDepositCount: number;
  todayDepositAmount: string;
  /** Successful withdrawals today (count + amount KES). */
  todayWithdrawalCount: number;
  todayWithdrawalAmount: string;
  /** Successful deposits this month (count + amount KES). */
  monthlyDepositCount: number;
  monthlyDepositAmount: string;
  /** Successful withdrawals this month (count + amount KES). */
  monthlyWithdrawalCount: number;
  monthlyWithdrawalAmount: string;
}

export interface AdminBetListItem {
  id: string;
  userId: string;
  userPhone: string;
  type: string;
  status: string;
  stakeAmount: string;
  potentialPayout: string;
  settledPayout: string | null;
  totalOdds: string;
  createdAt: string;
  settledAt: string | null;
}

export interface AdminBetListResult {
  items: AdminBetListItem[];
  nextCursor: string | null;
}

export interface AdminUserListParams {
  q?: string;
  role?: Role;
  status?: UserStatus;
  verificationStatus?: VerificationStatus;
  filter?: string;
  limit: number;
  offset: number;
}

function startOfUtcDay(now = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

function decToString(value: Prisma.Decimal | null): string {
  return (value ?? new Prisma.Decimal(0)).toFixed(2);
}

export class AdminService {
  private betRepository: BetRepository;

  constructor(deps?: { betRepository?: BetRepository }) {
    this.betRepository = deps?.betRepository ?? new BetRepository();
  }

  /**
   * Today's GGR, total bets, total stakes, current open liability, and platform user/wallet figures.
   * `since` defaults to the start of the current UTC day.
   */
  async getMetrics(since: Date = startOfUtcDay()): Promise<AdminMetrics> {
    const startOfMonth = new Date();
    startOfMonth.setUTCDate(1);
    startOfMonth.setUTCHours(0, 0, 0, 0);

    const succeededStatus = PaymentStatus.SUCCEEDED;
    const depositType = PaymentType.DEPOSIT;
    const withdrawalType = PaymentType.WITHDRAWAL;

    const [
      stakes,
      payouts,
      liability,
      totalUsers,
      todayRegs,
      monthlyRegs,
      balanceSum,
      todayDepositAgg,
      todayWithdrawalAgg,
      monthlyDepositAgg,
      monthlyWithdrawalAgg,
    ] = await Promise.all([
      this.betRepository.aggregateStakesSince(since),
      this.betRepository.aggregatePayoutsSince(since),
      this.betRepository.aggregateOpenLiability(),
      prisma.user.count(),
      prisma.user.count({ where: { createdAt: { gte: since } } }),
      prisma.user.count({ where: { createdAt: { gte: startOfMonth } } }),
      prisma.wallet.aggregate({ _sum: { availableAmount: true } }),
      // Today's deposits (SUCCEEDED only)
      prisma.paymentTransaction.aggregate({
        where: { type: depositType, status: succeededStatus, completedAt: { gte: since } },
        _sum: { amount: true },
        _count: { id: true },
      }),
      // Today's withdrawals (SUCCEEDED only)
      prisma.paymentTransaction.aggregate({
        where: { type: withdrawalType, status: succeededStatus, completedAt: { gte: since } },
        _sum: { amount: true },
        _count: { id: true },
      }),
      // Monthly deposits
      prisma.paymentTransaction.aggregate({
        where: { type: depositType, status: succeededStatus, completedAt: { gte: startOfMonth } },
        _sum: { amount: true },
        _count: { id: true },
      }),
      // Monthly withdrawals
      prisma.paymentTransaction.aggregate({
        where: { type: withdrawalType, status: succeededStatus, completedAt: { gte: startOfMonth } },
        _sum: { amount: true },
        _count: { id: true },
      }),
    ]);

    const stakesToday = stakes.stakeSum ?? new Prisma.Decimal(0);
    const payoutsToday = payouts.payoutSum ?? new Prisma.Decimal(0);
    const ggrToday = stakesToday.minus(payoutsToday);
    const totalBalance = balanceSum._sum.availableAmount ?? new Prisma.Decimal(0);

    return {
      since: since.toISOString(),
      betsToday: stakes.count,
      stakesToday: stakesToday.toFixed(2),
      ggrToday: ggrToday.toFixed(2),
      openLiability: decToString(liability.liabilitySum),
      totalUsers,
      todayRegs,
      monthlyRegs,
      totalBalance: totalBalance.toFixed(2),
      todayDepositCount: todayDepositAgg._count.id,
      todayDepositAmount: (todayDepositAgg._sum.amount ?? new Prisma.Decimal(0)).toFixed(2),
      todayWithdrawalCount: todayWithdrawalAgg._count.id,
      todayWithdrawalAmount: (todayWithdrawalAgg._sum.amount ?? new Prisma.Decimal(0)).toFixed(2),
      monthlyDepositCount: monthlyDepositAgg._count.id,
      monthlyDepositAmount: (monthlyDepositAgg._sum.amount ?? new Prisma.Decimal(0)).toFixed(2),
      monthlyWithdrawalCount: monthlyWithdrawalAgg._count.id,
      monthlyWithdrawalAmount: (monthlyWithdrawalAgg._sum.amount ?? new Prisma.Decimal(0)).toFixed(2),
    };
  }

  /**
   * Cross-user bet list with cursor pagination and optional status filter.
   */
  async listBets(params: { status?: BetStatus; cursor?: string; limit: number }): Promise<AdminBetListResult> {
    const rows = await this.betRepository.listBetsForAdmin(params);

    const hasMore = rows.length > params.limit;
    const page = hasMore ? rows.slice(0, params.limit) : rows;

    return {
      items: page.map((bet) => ({
        id: bet.id,
        userId: bet.userId,
        userPhone: bet.user.phone,
        type: bet.type,
        status: bet.status,
        stakeAmount: Number(bet.stakeAmount).toFixed(2),
        potentialPayout: Number(bet.potentialPayout).toFixed(2),
        settledPayout: bet.settledPayout != null ? Number(bet.settledPayout).toFixed(2) : null,
        totalOdds: Number(bet.totalOdds).toFixed(2),
        createdAt: bet.createdAt.toISOString(),
        settledAt: bet.settledAt ? bet.settledAt.toISOString() : null,
      })),
      nextCursor: hasMore ? page[page.length - 1]!.id : null,
    };
  }

  async listUsers(params: AdminUserListParams) {
    const where: Prisma.UserWhereInput = {};

    if (params.role) where.role = params.role;
    if (params.status) where.status = params.status;
    if (params.verificationStatus) where.verificationStatus = params.verificationStatus;

    if (params.q) {
      where.OR = [
        { phone: { contains: params.q, mode: "insensitive" } },
        { email: { contains: params.q, mode: "insensitive" } },
        { profile: { firstName: { contains: params.q, mode: "insensitive" } } },
        { profile: { lastName: { contains: params.q, mode: "insensitive" } } },
      ];
    }

    if (params.filter === "active") where.status = UserStatus.ACTIVE;
    if (params.filter === "banned") where.status = UserStatus.SUSPENDED;
    if (["email_unverified", "mobile_unverified", "kyc_unverified"].includes(params.filter ?? "")) {
      where.verificationStatus = { not: VerificationStatus.VERIFIED };
    }
    if (params.filter === "with_balance") {
      where.wallet = { availableAmount: { gt: new Prisma.Decimal(0) } };
    }

    const [total, users] = await Promise.all([
      prisma.user.count({ where }),
      prisma.user.findMany({
        where,
        include: { profile: true, wallet: true },
        orderBy: { createdAt: "desc" },
        take: params.limit,
        skip: params.offset,
      }),
    ]);

    return {
      data: users.map((user) => ({
        id: user.id,
        publicId: user.publicId,
        phone: user.phone,
        email: user.email,
        role: user.role,
        status: user.status,
        verificationStatus: user.verificationStatus,
        name: [user.profile?.firstName, user.profile?.lastName].filter(Boolean).join(" ") || user.phone,
        wallet: user.wallet
          ? { availableAmount: user.wallet.availableAmount.toFixed(2), currency: user.wallet.currency }
          : null,
        createdAt: user.createdAt.toISOString(),
        lastLoginAt: user.lastLoginAt?.toISOString() ?? null,
      })),
      meta: { total, limit: params.limit, offset: params.offset },
    };
  }

  async createUser(data: {
    phone: string;
    email?: string;
    password: string;
    firstName?: string;
    lastName?: string;
    role: Role;
    verificationStatus: VerificationStatus;
  }) {
    const passwordHash = await hashPassword(data.password);
    return prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          phone: normalizePhone(data.phone),
          email: data.email,
          passwordHash,
          role: data.role,
          verificationStatus: data.verificationStatus,
          profile: { create: { firstName: data.firstName, lastName: data.lastName } },
          wallet: { create: { currency: "KES" } },
        },
      });
      return { id: user.id };
    });
  }

  async updateUser(id: string, data: { role?: Role; status?: UserStatus; verificationStatus?: VerificationStatus }) {
    return prisma.user.update({
      where: { id },
      data,
      select: { id: true },
    });
  }

  /**
   * Manual KYC review (interim, pre-Smile-Identity). Sets a user's
   * verificationStatus to VERIFIED or REJECTED and writes an immutable AuditLog
   * entry (who/when/before→after/note) in the SAME transaction — CLAUDE.md §5
   * "audit log every compliance operation". This ONLY sets status; it does not
   * touch the withdrawal gate or the B-12 OTP step-up.
   *
   * Acting admins are Users with role=ADMIN, not legacy AdminUser rows, so the
   * actor is recorded in metadata.actorUserId (AuditLog.adminUserId FK targets
   * the separate AdminUser table and is left null).
   */
  async setKycVerification(params: {
    targetUserId: string;
    action: "VERIFY" | "REJECT";
    actorUserId: string;
    actorRole: string;
    note?: string;
    ipAddress?: string;
    userAgent?: string;
  }): Promise<{ id: string; verificationStatus: VerificationStatus }> {
    const newStatus =
      params.action === "VERIFY" ? VerificationStatus.VERIFIED : VerificationStatus.REJECTED;

    return prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({
        where: { id: params.targetUserId },
        select: { id: true, verificationStatus: true },
      });
      if (!user) throw new NotFoundError("User", params.targetUserId);

      const updated = await tx.user.update({
        where: { id: params.targetUserId },
        data: { verificationStatus: newStatus },
        select: { id: true, verificationStatus: true },
      });

      await tx.auditLog.create({
        data: {
          action: params.action === "VERIFY" ? "KYC_VERIFY" : "KYC_REJECT",
          entityType: "User",
          entityId: params.targetUserId,
          ipAddress: params.ipAddress ?? null,
          userAgent: params.userAgent ?? null,
          before: { verificationStatus: user.verificationStatus },
          after: { verificationStatus: newStatus },
          metadata: {
            actorUserId: params.actorUserId,
            actorRole: params.actorRole,
            note: params.note ?? null,
          },
        },
      });

      return updated;
    });
  }
}

function normalizePhone(phone: string): string {
  let clean = phone.trim().replace(/^\+/, "");
  if (clean.startsWith("0")) clean = `254${clean.slice(1)}`;
  if (!clean.startsWith("254")) clean = `254${clean}`;
  return `+${clean}`;
}
