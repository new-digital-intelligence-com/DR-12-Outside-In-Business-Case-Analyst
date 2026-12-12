import { NextResponse } from "next/server";
import { getAssessment } from "@/lib/portal/assessments";
import { apiError, PortalError, rateLimit, requireUser, sameOrigin } from "@/lib/portal/security";
import { generateReportExcel } from "@/lib/excel";
import { attachmentDisposition, reportFilename } from "@/lib/reportFile";

export const runtime = "nodejs";
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    sameOrigin(request);
    const user = requireUser(request);
    rateLimit(`xlsx:${user.id}`, 10, 60_000);
    const assessment = getAssessment(user, (await context.params).id);
    const original = new URL(request.url).searchParams.get("version") === "original";
    const data = original ? assessment.baseline : assessment.data;
    if (!data) throw new PortalError(404, "No original report has been shared yet.");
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
