import { NextResponse } from "next/server";
import { getSharedAssessment, validateData } from "@/lib/portal/assessments";
import { apiError, currentUser, PortalError, rateLimit, readJson, sameOrigin } from "@/lib/portal/security";
import { generateReportExcel } from "@/lib/excel";
import { verifySnapshot } from "@/lib/models/store";
import { attachmentDisposition, reportFilename } from "@/lib/reportFile";

export const runtime = "nodejs";
export async function POST(request: Request, context: { params: Promise<{ token: string }> }) {
  try {
    sameOrigin(request);
    const token = (await context.params).token;
    const assessment = getSharedAssessment(token, currentUser(request));
    rateLimit(`shared-xlsx:${token}`, 10, 60_000);
    const body = await readJson(request);
    const original = body.original === true;
    const data = original ? assessment.baseline : body.data ? validateData(body.data) : assessment.data;
    if (!data) throw new PortalError(404, "No original report is available.");
    if (!original) verifySnapshot(data.customModel, assessment.data.customModel, currentUser(request));
    const { getAiEmployeeLinks } = await import("@/lib/aiEmployees");
    const xlsx = await generateReportExcel({
      data, original, logo: assessment.logo, version: assessment.version,
      settingsVersion: original ? undefined : assessment.settingsVersion,
      aiEmployees: await getAiEmployeeLinks(),
    });
    return new NextResponse(new Uint8Array(xlsx), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": attachmentDisposition(reportFilename(data.input.companyName, "xlsx")),
        "Cache-Control": "no-store",
      },
    });
  } catch (error) { return apiError(error); }
}
