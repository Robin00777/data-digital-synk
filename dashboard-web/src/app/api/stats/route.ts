import { NextResponse, type NextRequest } from "next/server";
import { getStats, listGeo, parseQuery } from "@/lib/leads";

export async function GET(request: NextRequest) {
  try {
    const q = parseQuery(request.nextUrl.searchParams);
    const [stats, geo] = await Promise.all([getStats(q), listGeo(q.state)]);
    return NextResponse.json({ ...stats, ...geo });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
