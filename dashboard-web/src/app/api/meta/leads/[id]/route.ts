import { NextResponse, type NextRequest } from "next/server";
import { updateMetaLead } from "@/lib/meta";

export async function PATCH(request: NextRequest, ctx: RouteContext<"/api/meta/leads/[id]">) {
  const { id } = await ctx.params;
  try {
    const lead = await updateMetaLead(id, await request.json());
    return lead ? NextResponse.json(lead) : NextResponse.json({ error: "Not found" }, { status: 404 });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
