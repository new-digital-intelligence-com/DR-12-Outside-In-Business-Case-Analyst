import {
  apiError,
  PortalError,
  readJson,
  sameOrigin,
  rateLimit,
} from "@/lib/portal/security";
import {
  modelUser,
  createDraft,
  editedDraft,
  replaceDraft,
  reviseSchema,
} from "@/lib/models/store";
import {
  prepareRevision,
  prepareSource,
  reviewModel,
} from "@/lib/models/review";

export async function POST(request: Request) {
  try {
    sameOrigin(request);
    const user = modelUser(request);
    rateLimit("model-review:" + user.id, 12);
    const body = await readJson(request, 7_100_000);
    if (modelUser(request).id !== user.id)
      throw new PortalError(403, "Please sign in again.");
    const edit = body.action === "revise" ? reviseSchema.safeParse(body) : null;
    if (edit && !edit.success)
      throw new PortalError(400, "Check the model and your answers.");
    const source = edit
      ? prepareRevision(editedDraft(user, edit.data))
      : prepareSource(body);
    const review = await reviewModel(source, request.signal);
    if (modelUser(request).id !== user.id)
      throw new PortalError(403, "Please sign in again.");
    const model = edit
      ? replaceDraft(user, edit.data, review)
      : createDraft(user, source.label, review);
    return Response.json(
      { model },
      { status: edit ? 200 : 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    return apiError(e);
  }
}
