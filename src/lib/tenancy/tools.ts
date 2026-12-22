import { z } from "zod";
import { definitionSchema, evaluateModel } from "../models/definition";
import { PortalError, hash } from "../portal/security";
import { fieldSchema } from "./fieldService";
import { nscTool } from "./nscSeed";
import type { Tool } from "./types";

export function checked(input: unknown, workspace: string): Tool {
  const schema = z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("formula"), data: definitionSchema }),
    z.strictObject({ kind: z.literal("field-service"), data: fieldSchema }),
  ]);
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new PortalError(
      400,
      [issue.path.join("."), issue.message].filter(Boolean).join(" — "),
    );
  }
  const tool = parsed.data;
  if (tool.kind === "field-service" && workspace !== "nsc-global")
    throw new PortalError(400, "This calculator belongs to NSC Global.");
  if (tool.kind === "formula") {
    try {
      evaluateModel(tool.data);
    } catch (e) {
      throw new PortalError(400, (e as Error).message);
    }
  }
  return tool;
}
export function checkUpload(raw: string, workspace: string): Tool {
  // Recognise the audited source by content only. Never serve or run uploaded markup.
  if (
    hash(raw) ===
    "f5695050b2de7501dca9d39b099fa7b31daa3bfdb658d3ece40cdf51eb33b28f"
  )
    return checked(nscTool(), workspace);
  let value;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new PortalError(
      400,
      "Use a tool JSON file or the original, unmodified NSC HTML file. Uploaded scripts cannot run here.",
    );
  }
  if (value?.version === 1 && value.data) {
    if ("privateCosts" in value)
      throw new PortalError(400, "Private cost files cannot be imported.");
    return checked({ kind: "field-service", data: value.data }, workspace);
  }
  return checked(
    value?.kind ? value : { kind: "formula", data: value },
    workspace,
  );
}
export function checkedCase(
  raw: unknown,
  template: Tool,
  workspace: string,
  client: string,
): Tool {
  const tool = checked(raw, workspace);
  if (tool.kind === "field-service" && template.kind === "field-service")
    return { ...tool, data: { ...tool.data, client, example: false } };
  if (tool.kind === "formula" && template.kind === "formula") {
    const shape = (d: typeof tool.data) =>
      JSON.stringify({
        ...d,
        parameters: d.parameters.map((p) => ({ ...p, value: 0 })),
      });
    if (shape(tool.data) === shape(template.data)) return tool;
  }
  throw new PortalError(
    400,
    "Start from the saved tool. Edit formulas in Business case tool.",
  );
}
