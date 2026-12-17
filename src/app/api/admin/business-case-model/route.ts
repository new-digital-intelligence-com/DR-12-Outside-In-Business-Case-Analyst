import { generateBusinessCaseModel } from "@/lib/modelExcel";
import { apiError, rateLimit, requireUser, sameOrigin } from "@/lib/portal/security";
import { attachmentDisposition } from "@/lib/reportFile";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    sameOrigin(request);
    const user = requireUser(request, true);
    rateLimit(`model-xlsx:${user.id}`, 10, 60_000);
    // The generator only knows the built-in model. Never resolve a client or assessment here.
    const { getAiEmployeeLinks } = await import("@/lib/aiEmployees");
    const bytes = await generateBusinessCaseModel(await getAiEmployeeLinks());
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": attachmentDisposition("NDI Business Case Model.xlsx"),
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    return apiError(error);
  }
}
