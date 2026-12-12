import { NextResponse, type NextRequest } from "next/server";
import { getMetaLeads } from "@/lib/meta";

export async function GET(request: NextRequest) {
  try {
    return NextResponse.json(await getMetaLeads(request.nextUrl.searchParams.get("force") === "1"));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
