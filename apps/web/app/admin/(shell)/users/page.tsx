"use client";

import { useEffect, useMemo, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { api, ApiClientError } from "@/lib/api";

type AdminUserRow = {
  id: string;
  publicId: string;
  phone: string;
  email: string | null;
  role: "PLAYER" | "ADMIN";
  status: "ACTIVE" | "SUSPENDED" | "CLOSED";
  verificationStatus: "NOT_STARTED" | "PENDING" | "VERIFIED" | "REJECTED";
  name: string;
  wallet: { availableAmount: string; currency: string } | null;
  createdAt: string;
  lastLoginAt: string | null;
};

type UsersResponse = {
  success: true;
  data: AdminUserRow[];
  meta: { total: number; limit: number; offset: number };
};

const emptyForm = {
  phone: "",
  email: "",
  password: "",
  firstName: "",
  lastName: "",
  role: "PLAYER" as "PLAYER" | "ADMIN",
};

function AdminUsersContent() {
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [query, setQuery] = useState("");
  const [role, setRole] = useState("");
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);

  const searchParams = useSearchParams();
  const filter = searchParams.get("filter");

  useEffect(() => {
    if (filter === "active") {
      setRole("PLAYER");
      setStatus("ACTIVE");
    } else if (filter === "banned") {
      setRole("PLAYER");
      setStatus("SUSPENDED");
    } else if (!filter) {
      setRole("");
      setStatus("");
    }
  }, [filter]);

  const params = useMemo(() => ({
    ...(query.trim() ? { q: query.trim() } : {}),
    ...(role ? { role } : {}),
    ...(status ? { status } : {}),
  }), [query, role, status]);

  async function loadUsers() {
    setLoading(true);
    setError(null);
    try {
      const response = await api.get<UsersResponse>("/admin/users", params);
      setUsers(response.data);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to load users");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadUsers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  async function createUser(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await api.post("/admin/users", {
        ...form,
        email: form.email.trim() || undefined,
        firstName: form.firstName.trim() || undefined,
        lastName: form.lastName.trim() || undefined,
        verificationStatus: "VERIFIED",
      });
      setForm(emptyForm);
      await loadUsers();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to create user");
    } finally {
      setSaving(false);
    }
  }

  async function updateUser(id: string, patch: Partial<Pick<AdminUserRow, "role" | "status" | "verificationStatus">>) {
    setError(null);
    const previous = users;
    setUsers((current) => current.map((user) => user.id === id ? { ...user, ...patch } : user));
    try {
      await api.patch(`/admin/users/${id}`, patch);
    } catch (err) {
      setUsers(previous);
      setError(err instanceof ApiClientError ? err.message : "Failed to update user");
    }
  }

  return (
    <div className="space-y-6">
      <section className="rounded-[24px] border border-slate-200 bg-white p-5 shadow-[0_10px_30px_rgba(15,23,42,0.04)]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-[12px] font-semibold uppercase tracking-[0.18em] text-slate-400">Admin workspace</p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-900">Users & Roles</h1>
            <p className="mt-2 text-sm text-slate-500">Create player or admin users, then adjust access and account status.</p>
          </div>
          <button onClick={loadUsers} className="rounded-full bg-indigo-600 px-4 py-2 text-sm font-semibold text-white">
            Refresh
          </button>
        </div>
      </section>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
      )}

      <section className="grid min-w-0 gap-5 xl:grid-cols-[320px_minmax(0,1fr)] 2xl:grid-cols-[360px_minmax(0,1fr)]">
        <form onSubmit={createUser} className="min-w-0 rounded-[24px] border border-slate-200 bg-white p-5 shadow-[0_10px_30px_rgba(15,23,42,0.04)]">
          <h2 className="text-lg font-semibold text-slate-900">Create User</h2>
          <div className="mt-4 space-y-3">
            <input className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" placeholder="Phone e.g. 0712345678" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} required />
            <input className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" placeholder="Email optional" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            <div className="grid grid-cols-2 gap-2">
              <input className="rounded-xl border border-slate-200 px-3 py-2 text-sm" placeholder="First name" value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} />
              <input className="rounded-xl border border-slate-200 px-3 py-2 text-sm" placeholder="Last name" value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} />
            </div>
            <input className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" type="password" placeholder="Temporary password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required />
            <select className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as "PLAYER" | "ADMIN" })}>
              <option value="PLAYER">Player</option>
              <option value="ADMIN">Admin</option>
            </select>
            <button disabled={saving} className="w-full rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">
              {saving ? "Creating..." : "Create user"}
            </button>
          </div>
        </form>

        <div className="min-w-0 overflow-hidden rounded-[24px] border border-slate-200 bg-white p-4 shadow-[0_10px_30px_rgba(15,23,42,0.04)] sm:p-5">
          <div className="flex min-w-0 flex-wrap gap-3">
            <input className="min-w-[220px] flex-1 rounded-xl border border-slate-200 px-3 py-2 text-sm" placeholder="Search phone, email, name" value={query} onChange={(e) => setQuery(e.target.value)} />
            <select className="rounded-xl border border-slate-200 px-3 py-2 text-sm" value={role} onChange={(e) => setRole(e.target.value)}>
              <option value="">All roles</option>
              <option value="PLAYER">Player</option>
              <option value="ADMIN">Admin</option>
            </select>
            <select className="rounded-xl border border-slate-200 px-3 py-2 text-sm" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">All statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="SUSPENDED">Suspended</option>
              <option value="CLOSED">Closed</option>
            </select>
          </div>

          <div className="mt-5 w-full max-w-full overflow-x-auto rounded-2xl border border-slate-200">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-slate-50 text-[12px] uppercase tracking-[0.14em] text-slate-400">
                <tr>
                  <th className="w-[28%] px-3 py-3 sm:px-4">User</th>
                  <th className="w-[17%] px-3 py-3 sm:px-4">Phone</th>
                  <th className="w-[15%] px-3 py-3 sm:px-4">Balance</th>
                  <th className="w-[12%] px-3 py-3 sm:px-4">Role</th>
                  <th className="w-[13%] px-3 py-3 sm:px-4">Status</th>
                  <th className="w-[15%] px-3 py-3 sm:px-4">Verification</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {loading ? (
                  <tr><td className="px-4 py-6 text-slate-500" colSpan={6}>Loading users...</td></tr>
                ) : users.length === 0 ? (
                  <tr><td className="px-4 py-6 text-slate-500" colSpan={6}>No users found.</td></tr>
                ) : users.map((user) => (
                  <tr key={user.id}>
                    <td className="px-3 py-4 sm:px-4">
                      <div className="max-w-[210px] truncate font-semibold text-slate-900">{user.name}</div>
                      <div className="max-w-[210px] truncate text-xs text-slate-500">{user.email ?? "No email"}</div>
                    </td>
                    <td className="px-3 py-4 text-slate-700 sm:px-4">{user.phone}</td>
                    <td className="px-3 py-4 text-slate-700 sm:px-4">{user.wallet ? `${user.wallet.currency} ${user.wallet.availableAmount}` : "-"}</td>
                    <td className="px-3 py-4 sm:px-4">
                      <select className="w-full rounded-lg border border-slate-200 px-2 py-1 text-xs" value={user.role} onChange={(e) => updateUser(user.id, { role: e.target.value as AdminUserRow["role"] })}>
                        <option value="PLAYER">PLAYER</option>
                        <option value="ADMIN">ADMIN</option>
                      </select>
                    </td>
                    <td className="px-3 py-4 sm:px-4">
                      <select className="w-full rounded-lg border border-slate-200 px-2 py-1 text-xs" value={user.status} onChange={(e) => updateUser(user.id, { status: e.target.value as AdminUserRow["status"] })}>
                        <option value="ACTIVE">ACTIVE</option>
                        <option value="SUSPENDED">SUSPENDED</option>
                        <option value="CLOSED">CLOSED</option>
                      </select>
                    </td>
                    <td className="px-3 py-4 sm:px-4">
                      <select className="w-full rounded-lg border border-slate-200 px-2 py-1 text-xs" value={user.verificationStatus} onChange={(e) => updateUser(user.id, { verificationStatus: e.target.value as AdminUserRow["verificationStatus"] })}>
                        <option value="NOT_STARTED">NOT_STARTED</option>
                        <option value="PENDING">PENDING</option>
                        <option value="VERIFIED">VERIFIED</option>
                        <option value="REJECTED">REJECTED</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}

export default function AdminUsersPage() {
  return (
    <Suspense fallback={
      <div className="rounded-[24px] border border-slate-200 bg-white p-6 shadow-sm">
        <p className="text-sm text-slate-500">Loading workspace...</p>
      </div>
    }>
      <AdminUsersContent />
    </Suspense>
  );
}
