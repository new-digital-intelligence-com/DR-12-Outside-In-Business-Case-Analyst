import { randomUUID } from "node:crypto";
import { z } from "zod";
import { database, transaction } from "../portal/db";
import type { PortalUser } from "../portal/types";
import { PortalError } from "../portal/security";
import {
  definitionSchema,
  modelError,
  setValues,
  valueSchema,
  type Definition,
  type Draft,
  type ManagedModel,
  type ModelSnapshot,
  type Review,
} from "./definition";

type Row = {
  id: string;
  version: number;
  updated_at: string;
  source: string;
  active: string | null;
  draft: string | null;
};
function fromRow(row: Row): ManagedModel {
  return {
    id: row.id,
    version: row.version,
    updatedAt: row.updated_at,
    source: row.source,
    active: row.active ? JSON.parse(row.active) : null,
    draft: row.draft ? JSON.parse(row.draft) : null,
  };
}
export function listModels(user: PortalUser) {
  const rows = database()
    .prepare(
      "SELECT * FROM business_models WHERE owner_id=? ORDER BY updated_at DESC",
    )
    .all(user.id) as Row[];
  return rows.map(fromRow);
}
export function getModel(user: PortalUser, id: string) {
  const row = database()
    .prepare("SELECT * FROM business_models WHERE owner_id=? AND id=?")
    .get(user.id, id) as Row | undefined;
  if (!row) throw new PortalError(404, "Model not found.");
  return fromRow(row);
}
function checked(user: PortalUser, id: string, version: number) {
  const item = getModel(user, id);
  if (item.version !== version)
    throw new PortalError(
      409,
      "This model has changed. Reload to review the latest version.",
    );
  return item;
}

function valid(definition: Definition) {
  const error = modelError(definition);
  if (error) throw new PortalError(400, error);
}
function draftFrom(review: Review): Draft {
  return { ...review, answers: review.questions.map(() => ""), feedback: "" };
}
export function createDraft(user: PortalUser, source: string, review: Review) {
  valid(review.definition);
  const id = randomUUID();
  database()
    .prepare(
      "INSERT INTO business_models(id,owner_id,version,updated_at,source,draft) VALUES(?,?,1,?,?,?)",
    )
    .run(
      id,
      user.id,
      new Date().toISOString(),
      source,
      JSON.stringify(draftFrom(review)),
    );
  return getModel(user, id);
}
const base = z.object({ id: z.uuid(), version: z.number().int().positive() });
const edit = base.extend({
  definition: definitionSchema,
  answers: z.array(z.string().trim().max(1500)).max(5),
  feedback: z.string().trim().max(3000),
});
export const changeSchema = z.discriminatedUnion("action", [
  edit.extend({ action: z.literal("save") }),
  edit.extend({ action: z.literal("approve") }),
  base.extend({
    action: z.literal("parameters"),
    values: z.array(valueSchema).min(1).max(50),
  }),
  base.extend({ action: z.literal("edit") }),
  base.extend({ action: z.literal("discard") }),
]);
export const reviseSchema = edit.extend({ action: z.literal("revise") });
type Edit = z.infer<typeof edit>;
export function editedDraft(user: PortalUser, edit: Edit) {
  const { draft } = checked(user, edit.id, edit.version);
  if (!draft)
    throw new PortalError(
      409,
      "Open Edit model before changing the definition.",
    );
  if (edit.answers.length !== draft.questions.length)
    throw new PortalError(400, "Review all questions.");
  valid(edit.definition);
  return {
    ...draft,
    definition: edit.definition,
    answers: edit.answers,
    feedback: edit.feedback,
  };
}
function update(user: PortalUser, item: ManagedModel) {
  const json = (v: unknown) => (v ? JSON.stringify(v) : null);
  database()
    .prepare(
      "UPDATE business_models SET version=version+1,updated_at=?,active=?,draft=? WHERE id=? AND owner_id=? AND version=?",
    )
    .run(
      new Date().toISOString(),
      json(item.active),
      json(item.draft),
      item.id,
      user.id,
      item.version,
    );
  return getModel(user, item.id);
}
// Never keep a SQLite write transaction open while waiting for the AI.
export function replaceDraft(user: PortalUser, edit: Edit, review: Review) {
  return transaction(() => {
    const item = checked(user, edit.id, edit.version);
    if (!item.draft)
      throw new PortalError(409, "This draft is no longer available.");
    valid(review.definition);
    item.draft = draftFrom(review);
    return update(user, item);
  });
}
export function changeModel(
  user: PortalUser,
  change: z.infer<typeof changeSchema>,
) {
  return transaction(() => {
    const item = checked(user, change.id, change.version);
    if (change.action === "save" || change.action === "approve") {
      const draft = editedDraft(user, change);
      if (change.action === "approve") {
        if (draft.feedback || draft.answers.some(Boolean))
          throw new PortalError(
            400,
            "Apply your answers with AI or clear them before approving.",
          );
        item.active = {
          id: item.id,
          revision: (item.active?.revision || 0) + 1,
          definition: draft.definition,
        };
        item.draft = null;
      } else item.draft = draft;
    } else {
      if (!item.active) throw new PortalError(409, "Approve a model first.");
      if (change.action === "edit") {
        if (item.draft)
          throw new PortalError(409, "Resume your existing draft.");
        item.draft = draftFrom({
          definition: item.active.definition,
          questions: [],
          suggestions: [],
        });
      } else if (change.action === "discard") {
        item.draft = null;
      } else {
        if (change.values.length !== item.active.definition.parameters.length)
          throw new PortalError(400, "Check the number of parameters.");
        const next = setValues(item.active.definition, change.values);
        valid(next);
        // Keep any structural draft separate until explicit reapproval.
        item.active.definition = next;
      }
    }
    return update(user, item);
  });
}

// Assessment copies can change numbers, never inject a different definition.
// A previously saved copy remains usable after its owner approves a new revision.
export function verifySnapshot(
  model: ModelSnapshot | undefined,
  previous: ModelSnapshot | undefined,
  user?: PortalUser | null,
) {
  if (!model) return;
  valid(model.definition);
  const matches = (ref?: ModelSnapshot | null) =>
    ref &&
    ref.id === model.id &&
    ref.revision === model.revision &&
    model.definition.parameters.length === ref.definition.parameters.length &&
    JSON.stringify(
      setValues(
        ref.definition,
        model.definition.parameters.map((p) => p.value),
      ),
    ) === JSON.stringify(model.definition);
  if (matches(previous)) return;
  if (user && matches(getModel(user, model.id).active)) return;
  throw new PortalError(400, "Select an approved model from your library.");
}
