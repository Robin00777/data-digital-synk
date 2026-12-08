import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getLead, updateLead } from "@/lib/leads";

export async function GET(_req: Request, ctx: RouteContext<"/api/leads/[id]">) {
  const { id } = await ctx.params;
  if (!ObjectId.isValid(id)) return NextResponse.json({ error: "Bad id" }, { status: 400 });
  const lead = await getLead(id);
  return lead ? NextResponse.json(lead) : NextResponse.json({ error: "Not found" }, { status: 404 });
}

export async function PATCH(request: Request, ctx: RouteContext<"/api/leads/[id]">) {
  const { id } = await ctx.params;
  if (!ObjectId.isValid(id)) return NextResponse.json({ error: "Bad id" }, { status: 400 });
  const body = (await request.json().catch(() => ({}))) as { leadStatus?: string; remark?: string; note?: string };
  try {
    const lead = await updateLead(id, body);
    return lead ? NextResponse.json(lead) : NextResponse.json({ error: "Not found" }, { status: 404 });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
