import {
  apiError,
  readJson,
  requireUser,
  sameOrigin,
  rateLimit,
  PortalError,
} from "@/lib/portal/security";
import {
  dashboard,
  change,
  globalRoles,
  resolveSharedWorkspace,
} from "@/lib/tenancy/store";
import { linkMessage } from "@/lib/tenancy/types";
import { gmailConfigured, sendGmail } from "@/lib/gmail";
import { audit } from "@/lib/tenancy/access";

const reply = (body: unknown) =>
  Response.json(body, { headers: { "Cache-Control": "private, no-store" } });
export async function GET(request: Request) {
  try {
    const user = requireUser(request);
    const params = new URL(request.url).searchParams;
    const resolve = params.get("resolveLink");
    if (resolve) return reply(resolveSharedWorkspace(user, resolve));
    if (params.get("global") === "roles") return reply(globalRoles(user));
    return reply(
      dashboard(
        user,
        params.get("workspace") || "",
        params.get("case") || "",
        params.get("caseLink") || "",
      ),
    );
  } catch (error) {
    return apiError(error);
  }
}
export async function POST(request: Request) {
  try {
    sameOrigin(request);
    const body = await readJson(request);
    const user = requireUser(request);
    const workspace = String(body.workspace || "");
    rateLimit("workspace-" + user.id, 200);
    if (body.action === "email") rateLimit("case-email-" + user.id, 15);
    const result = change(user, workspace, body);
    if ("delivery" in result && result.delivery) {
      if (!gmailConfigured() || !process.env.APP_ORIGIN)
        throw new PortalError(
          503,
          "Email delivery is unavailable. Copy the assessment link instead.",
        );
      const { title, token, to } = result.delivery;
      const draft = linkMessage(
        title,
        new URL("/?caseLink=" + token, process.env.APP_ORIGIN).href,
      );
      const html = draft.body
        .replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";")
        .replaceAll("\n", "<br>");
      try {
        await sendGmail({ to, subject: draft.subject, html });
      } catch {
        throw new PortalError(
          502,
          "Email delivery failed. Check the recipient or copy the link.",
        );
      }
      audit(workspace, user, "Sent assessment link", title + " · " + to);
      return reply({ sent: true });
    }
    return reply(result);
  } catch (error) {
    return apiError(error);
  }
}
