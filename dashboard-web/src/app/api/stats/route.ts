import { NextResponse, type NextRequest } from "next/server";
import { getStats, listCities, parseQuery } from "@/lib/leads";

export async function GET(request: NextRequest) {
  try {
    const q = parseQuery(request.nextUrl.searchParams);
    const [stats, cities] = await Promise.all([getStats(q), listCities()]);
    return NextResponse.json({ ...stats, cities });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
