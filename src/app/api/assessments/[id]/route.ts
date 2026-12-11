import { NextResponse } from "next/server";
import { getAssessment, saveAssessment } from "@/lib/portal/assessments";
import {
  apiError,
  readJson,
  requireUser,
  sameOrigin,
} from "@/lib/portal/security";
type Context = { params: Promise<{ id: string }> };
export async function GET(request: Request, context: Context) {
  try {
    return NextResponse.json(
      {
        assessment: getAssessment(
          requireUser(request),
          (await context.params).id,
        ),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return apiError(error);
  }
}
export async function PATCH(request: Request, context: Context) {
  try {
    sameOrigin(request);
    const user = requireUser(request);
    return NextResponse.json({
      assessment: saveAssessment(
        user,
        (await context.params).id,
        await readJson(request),
      ),
    });
  } catch (error) {
    return apiError(error);
  }
}
