import { NextResponse, type NextRequest } from "next/server";
import { listLeads, parseQuery } from "@/lib/leads";

export async function GET(request: NextRequest) {
  try {
    return NextResponse.json(await listLeads(parseQuery(request.nextUrl.searchParams)));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
