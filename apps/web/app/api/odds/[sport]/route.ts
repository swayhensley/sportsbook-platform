/* GET /api/v1/odds/[sport] — Proxies to backend; reads from DB/Redis, zero provider calls */
import { NextResponse } from "next/server";
import type { OddsResponse } from "@repo/shared";

export const dynamic = "force-dynamic";

type RouteParams = { params: Promise<{ sport: string }> };

function backendUrl(): string {
  const rawUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
  try {
    const url = new URL(rawUrl);
    return url.origin;
  } catch {
    return rawUrl.replace(/\/api\/v1\/?$/, "").replace(/\/api\/?$/, "").replace(/\/$/, "");
  }
}

export async function GET(
  _request: Request,
  { params }: RouteParams
): Promise<NextResponse<OddsResponse | { error: string }>> {
  const { sport } = await params;

  if (!sport || typeof sport !== "string") {
    return NextResponse.json({ error: "Sport key is required" }, { status: 400 });
  }

  try {
    const res = await fetch(`${backendUrl()}/api/v1/odds/${sport}`, {
      headers: { Accept: "application/json" },
      next: { revalidate: 0 },
    });

    if (!res.ok) {
      const text = await res.text().catch(() => "unknown");
      console.error(`[api/odds/${sport}] Backend responded ${res.status}: ${text}`);
      return NextResponse.json({ error: `Failed to fetch odds for ${sport}` }, { status: 502 });
    }

    const data = (await res.json()) as OddsResponse;
    return NextResponse.json(data);
  } catch (error) {
    console.error(`[api/odds/${sport}] Error:`, error);
    return NextResponse.json({ error: `Failed to fetch odds for ${sport}` }, { status: 502 });
  }
}
