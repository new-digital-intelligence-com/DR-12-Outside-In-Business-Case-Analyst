import { database } from "@/lib/portal/db";
import { ownerEmail } from "@/lib/tenancy/access";
import { isNdiEmail } from "@/lib/portal/security";
import { checked } from "@/lib/tenancy/tools";

export function GET() {
  try {
    const db = database();
    const rows = db
      .prepare(
        "SELECT id,revision,tool FROM workspaces WHERE id IN ('ndi','nsc-global')",
      )
      .all();
    if (rows.length !== 2) throw new Error();
    for (const row of rows) {
      const tool = checked(JSON.parse(String(row.tool)), String(row.id));
      if (
        row.id === "nsc-global" &&
        row.revision === 1 &&
        tool.kind !== "field-service"
      )
        throw new Error();
    }
    if (process.env.RAILWAY_ENVIRONMENT_ID && !isNdiEmail(ownerEmail()))
      throw new Error();
    return Response.json(
      { status: "ok" },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return Response.json(
      { status: "unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
