"use client";

import { useEffect, useState } from "react";
import { api, ApiClientError } from "@/lib/api";

type KycUserRow = {
  id: string;
  phone: string;
  email: string | null;
  name: string;
  verificationStatus: "NOT_STARTED" | "PENDING" | "VERIFIED" | "REJECTED";
  createdAt: string;
};

type UsersResponse = {
  success: true;
  data: KycUserRow[];
  meta: { total: number; limit: number; offset: number };
};

const STATUS_STYLES: Record<KycUserRow["verificationStatus"], string> = {
  NOT_STARTED: "bg-slate-100 text-slate-600",
  PENDING: "bg-amber-100 text-amber-700",
  VERIFIED: "bg-emerald-100 text-emerald-700",
  REJECTED: "bg-red-100 text-red-700",
};

/**
 * Manual KYC review (interim, pre-Smile-Identity). Lists users awaiting
 * verification and lets an admin Verify / Reject with an optional note. Each
 * action hits POST /admin/users/:id/kyc, which sets the status and writes an
 * audit-trail entry server-side.
 */
export default function AdminKycPage() {
  const [users, setUsers] = useState<KycUserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [pendingId, setPendingId] = useState<string | null>(null);

  async function loadUsers() {
    setLoading(true);
    setError(null);
    try {
      // "kyc_unverified" → every user not yet VERIFIED (needs review).
      const res = await api.get<UsersResponse>("/admin/users", { filter: "kyc_unverified", limit: 100 });
      setUsers(res.data);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to load users");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadUsers();
  }, []);

  async function review(id: string, action: "VERIFY" | "REJECT") {
    setPendingId(id);
    setError(null);
    try {
      await api.post(`/admin/users/${id}/kyc`, { action, note: notes[id]?.trim() || undefined });
      setNotes((n) => ({ ...n, [id]: "" }));
      await loadUsers();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to update KYC status");
    } finally {
      setPendingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <section className="rounded-[24px] border border-slate-200 bg-white p-5 shadow-[0_10px_30px_rgba(15,23,42,0.04)]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-[12px] font-semibold uppercase tracking-[0.18em] text-slate-400">Compliance</p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-900">KYC Review</h1>
            <p className="mt-2 text-sm text-slate-500">
              Manually verify or reject identity for users awaiting KYC. Verifying a user unlocks withdrawals.
            </p>
          </div>
          <button onClick={loadUsers} className="rounded-full bg-indigo-600 px-4 py-2 text-sm font-semibold text-white">
            Refresh
          </button>
        </div>
      </section>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
      )}

      <section className="overflow-hidden rounded-[24px] border border-slate-200 bg-white p-4 shadow-[0_10px_30px_rgba(15,23,42,0.04)] sm:p-5">
        <div className="w-full max-w-full overflow-x-auto rounded-2xl border border-slate-200">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead className="bg-slate-50 text-[12px] uppercase tracking-[0.14em] text-slate-400">
              <tr>
                <th className="px-3 py-3 sm:px-4">User</th>
                <th className="px-3 py-3 sm:px-4">Phone</th>
                <th className="px-3 py-3 sm:px-4">Status</th>
                <th className="px-3 py-3 sm:px-4">Note (optional)</th>
                <th className="px-3 py-3 text-right sm:px-4">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {loading ? (
                <tr><td className="px-4 py-6 text-slate-500" colSpan={5}>Loading users...</td></tr>
              ) : users.length === 0 ? (
                <tr><td className="px-4 py-6 text-slate-500" colSpan={5}>No users awaiting verification.</td></tr>
              ) : users.map((user) => (
                <tr key={user.id}>
                  <td className="px-3 py-4 sm:px-4">
                    <div className="max-w-[210px] truncate font-semibold text-slate-900">{user.name}</div>
                    <div className="max-w-[210px] truncate text-xs text-slate-500">{user.email ?? "No email"}</div>
                  </td>
                  <td className="px-3 py-4 text-slate-700 sm:px-4">{user.phone}</td>
                  <td className="px-3 py-4 sm:px-4">
                    <span className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-semibold ${STATUS_STYLES[user.verificationStatus]}`}>
                      {user.verificationStatus}
                    </span>
                  </td>
                  <td className="px-3 py-4 sm:px-4">
                    <input
                      className="w-full min-w-[160px] rounded-lg border border-slate-200 px-2 py-1 text-xs"
                      placeholder="Reason / reference"
                      value={notes[user.id] ?? ""}
                      onChange={(e) => setNotes((n) => ({ ...n, [user.id]: e.target.value }))}
                    />
                  </td>
                  <td className="px-3 py-4 sm:px-4">
                    <div className="flex justify-end gap-2">
                      <button
                        disabled={pendingId === user.id}
                        onClick={() => review(user.id, "VERIFY")}
                        className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                      >
                        Verify
                      </button>
                      <button
                        disabled={pendingId === user.id}
                        onClick={() => review(user.id, "REJECT")}
                        className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                      >
                        Reject
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
