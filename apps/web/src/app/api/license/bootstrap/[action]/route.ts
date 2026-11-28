import { NextResponse } from "next/server";

const API_ACTIONS = new Set(["state", "demo", "activate"]);

function apiOrigin(): string {
  return process.env.AUTHORITY_API_ORIGIN ?? "http://127.0.0.1:3001";
}

export async function GET(
  _req: Request,
  ctx: { params: Promise<{ action: string }> },
) {
  const { action } = await ctx.params;
  if (action !== "state") {
    return notFound();
  }
  return forward(action);
}

export async function POST(
  req: Request,
  ctx: { params: Promise<{ action: string }> },
) {
  const { action } = await ctx.params;
  if (!API_ACTIONS.has(action) || action === "state") {
    return notFound();
  }
  return forward(action, await req.text());
}

async function forward(action: string, body?: string) {
  try {
    const res = await fetch(
      `${apiOrigin()}/api/v1/license/bootstrap/${action}`,
      {
        method: body === undefined ? "GET" : "POST",
        headers:
          body === undefined
            ? { Accept: "application/json" }
            : { Accept: "application/json", "Content-Type": "application/json" },
        body,
        cache: "no-store",
        signal: AbortSignal.timeout(15_000),
      },
    );
    return new NextResponse(await res.text(), {
      status: res.status,
      headers: { "Content-Type": "application/json" },
    });
  } catch {
    return NextResponse.json(
      {
        code: "LIC.UNREACHABLE",
        message: "Le service de licence est injoignable.",
      },
      { status: 503 },
    );
  }
}

function notFound() {
  return NextResponse.json(
    { code: "LIC.NOT_FOUND", message: "Action inconnue." },
    { status: 404 },
  );
}