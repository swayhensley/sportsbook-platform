/* GET /api/scores/[sport] — Scores not provided by OddsPapi; returns empty to preserve frontend contract */
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

type RouteParams = { params: Promise<{ sport: string }> };

export async function GET(
  _request: Request,
  { params }: RouteParams
) {
  await params; // consume params to satisfy Next.js route handler signature
  return NextResponse.json({
    scores: [],
    requestsRemaining: 0,
    lastUpdated: new Date().toISOString(),
  });
}
