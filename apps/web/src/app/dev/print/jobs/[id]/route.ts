import { NextResponse } from "next/server";
import { getMockPrintJob } from "@/lib/print-job-mock";
import { devRoutesEnabled } from "@/lib/dev-routes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  if (!devRoutesEnabled()) {
    return NextResponse.json({ code: "NOT_FOUND" }, { status: 404 });
  }
  const { id } = await context.params;
  const job = getMockPrintJob(id);
  if (!job) {
    return NextResponse.json(
      { code: "PRI.NOT_FOUND", message: "Print job not found." },
      { status: 404 },
    );
  }
  return NextResponse.json(job);
}
