import { NextResponse } from "next/server";
import { getSharedAssessment, validateData } from "@/lib/portal/assessments";
import {
  apiError,
  currentUser,
  PortalError,
  rateLimit,
  readJson,
  sameOrigin,
} from "@/lib/portal/security";
import { computeAssessment } from "@/lib/calc";
import { verifySnapshot } from "@/lib/models/store";
import { generateReportPdf } from "@/lib/pdf";
import { attachmentDisposition, reportFilename } from "@/lib/reportFile";
export async function POST(
  request: Request,
  context: { params: Promise<{ token: string }> },
) {
  try {
    sameOrigin(request);
    const token = (await context.params).token;
    const assessment = getSharedAssessment(token, currentUser(request));
    rateLimit(`shared-pdf:${token}`, 10, 60_000);
    const body = await readJson(request);
    const data = body.original
      ? assessment.baseline
      : body.data
        ? validateData(body.data)
        : assessment.data;
    if (!data) throw new PortalError(404, "No original report is available.");
    if (!body.original) verifySnapshot(data.customModel, assessment.data.customModel, currentUser(request));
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
