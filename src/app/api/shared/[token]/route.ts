import { NextResponse } from "next/server";
import {
  getSharedAssessment,
  saveSharedSettings,
} from "@/lib/portal/assessments";
import {
  apiError,
  currentUser,
  readJson,
  requireUser,
  sameOrigin,
} from "@/lib/portal/security";
type Context = { params: Promise<{ token: string }> };
export async function GET(request: Request, context: Context) {
  try {
    return NextResponse.json(
      {
        assessment: getSharedAssessment(
          (await context.params).token,
          currentUser(request),
        ),
      },
      {
        headers: {
          "Cache-Control": "no-store",
          "X-Robots-Tag": "noindex, nofollow",
        },
      },
    );
  } catch (error) {
    return apiError(error);
  }
}
export async function PATCH(request: Request, context: Context) {
  try {
    sameOrigin(request);
    const user = requireUser(request);
    const assessment = saveSharedSettings(
      (await context.params).token,
      user,
      await readJson(request),
    );
    return NextResponse.json(
      { assessment },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return apiError(error);
  }
}
