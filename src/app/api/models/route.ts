import {
  apiError,
  PortalError,
  readJson,
  requireUser,
  sameOrigin,
  rateLimit,
} from "@/lib/portal/security";
import { changeSchema, changeModel, listModels } from "@/lib/models/store";

export async function GET(request: Request) {
  try {
    const user = requireUser(request);
    const items = listModels(user);
    const approved = new URL(request.url).searchParams.has("approved");
    return Response.json(
      {
        models: approved
          ? items.flatMap((item) => (item.active ? [item.active] : []))
          : items,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    return apiError(e);
  }
}
export async function PATCH(request: Request) {
  try {
    sameOrigin(request);
    const user = requireUser(request);
    rateLimit("model-save:" + user.id, 150);
    const parsed = changeSchema.safeParse(await readJson(request, 250000));
    if (!parsed.success)
      throw new PortalError(400, "Check the model fields and action.");
    return Response.json(
      { model: changeModel(user, parsed.data) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    return apiError(e);
  }
}
