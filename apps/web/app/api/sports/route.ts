/* GET /api/v1/sports — Proxies to backend static sports list; zero provider calls */
import { NextResponse } from "next/server";
import type { OddsSportsResponse } from "@repo/shared";

export const dynamic = "force-dynamic";

function backendUrl(): string {
  const rawUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
  try {
    const url = new URL(rawUrl);
    return url.origin;
  } catch {
    return rawUrl.replace(/\/api\/v1\/?$/, "").replace(/\/api\/?$/, "").replace(/\/$/, "");
  }
}

export async function GET(): Promise<NextResponse<OddsSportsResponse | { error: string }>> {
  try {
    const res = await fetch(`${backendUrl()}/api/v1/sports`, {
      headers: { Accept: "application/json" },
      next: { revalidate: 0 },
    });

    if (!res.ok) {
      const text = await res.text().catch(() => "unknown");
      console.error(`[api/sports] Backend responded ${res.status}: ${text}`);
      return NextResponse.json({ error: "Failed to fetch sports" }, { status: 502 });
    }

    const data = (await res.json()) as OddsSportsResponse;
    return NextResponse.json(data);
  } catch (error) {
    console.error("[api/sports] Error:", error);
    return NextResponse.json({ error: "Failed to fetch sports" }, { status: 502 });
  }
}
