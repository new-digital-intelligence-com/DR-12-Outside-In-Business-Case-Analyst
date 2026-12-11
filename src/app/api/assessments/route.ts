import { NextResponse } from "next/server";
import { listAssessments, saveAssessment } from "@/lib/portal/assessments";
import {
  apiError,
  readJson,
  requireUser,
  sameOrigin,
} from "@/lib/portal/security";
export async function GET(request: Request) {
  try {
    return NextResponse.json(
      { assessments: listAssessments(requireUser(request)) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return apiError(error);
  }
}
export async function POST(request: Request) {
  try {
    sameOrigin(request);
    const user = requireUser(request, true);
    return NextResponse.json(
      { assessment: saveAssessment(user, null, await readJson(request)) },
      { status: 201 },
    );
  } catch (error) {
    return apiError(error);
  }
}
