import { NextResponse } from "next/server";
import { createShareLink } from "@/lib/portal/assessments";
import { apiError, requireUser, sameOrigin } from "@/lib/portal/security";
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    sameOrigin(request);
    const token = createShareLink(
      requireUser(request, true),
      (await context.params).id,
    );
    return NextResponse.json(
      { path: `/?share=${token}` },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return apiError(error);
  }
}
