import { NextResponse } from "next/server";
import { getAssessment } from "@/lib/portal/assessments";
import {
  apiError,
  PortalError,
  rateLimit,
  requireUser,
  sameOrigin,
} from "@/lib/portal/security";
import { computeAssessment } from "@/lib/calc";
import { generateReportPdf } from "@/lib/pdf";
import { attachmentDisposition, reportFilename } from "@/lib/reportFile";
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    sameOrigin(request);
    const user = requireUser(request);
    rateLimit(`pdf:${user.id}`, 10, 60_000);
    const assessment = getAssessment(user, (await context.params).id);
    const original =
      new URL(request.url).searchParams.get("version") === "original";
    const data = original ? assessment.baseline : assessment.data;
    if (!data)
      throw new PortalError(404, "No original report has been shared yet.");
    const pdf = await generateReportPdf({
      origin: process.env.APP_ORIGIN || new URL(request.url).origin,
      input: data.input,
      result: computeAssessment(data.input, data.assumptions, data.parameters),
      logo: assessment.logo,
      software: data.software,
      customModel: data.customModel,
    });
    return new NextResponse(pdf as unknown as BodyInit, {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": attachmentDisposition(
          reportFilename(data.input.companyName),
        ),
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return apiError(error);
  }
}
