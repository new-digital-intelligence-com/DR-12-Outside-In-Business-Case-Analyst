import { z } from "zod";

const name = z.string().trim().min(1).max(100);
const field = z.object({
  key: z
    .string()
    .regex(
      /^[A-Za-z][A-Za-z0-9_]{0,39}$/,
      "Use a short key starting with a letter, followed by letters, digits or underscores.",
    ),
  label: name,
  unit: z.string().trim().max(30),
});
export const valueSchema = z.number().finite().min(-1e15).max(1e15);
export const definitionSchema = z.object({
  name,
  description: z.string().trim().min(1).max(1000),
  parameters: z
    .array(field.extend({ value: valueSchema }))
    .min(1)
    .max(50),
  outputs: z
    .array(field.extend({ formula: z.string().trim().min(1).max(300) }))
    .min(1)
    .max(25),
});
export type Definition = z.infer<typeof definitionSchema>;
export const reviewSchema = z.object({
  definition: definitionSchema,
  questions: z.array(z.string().trim().min(1).max(500)).min(1).max(5),
  suggestions: z.array(z.string().trim().min(1).max(500)).min(1).max(5),
});
export type Review = z.infer<typeof reviewSchema>;
export type Draft = Review & { answers: string[]; feedback: string };
export const snapshotSchema = z.object({
  id: z.uuid(),
  revision: z.number().int().positive(),
  definition: definitionSchema,
});
export type ModelSnapshot = z.infer<typeof snapshotSchema>;
export interface ManagedModel {
  workspace: string | null;
  id: string;
  version: number;
  updatedAt: string;
  source: string;
  active: ModelSnapshot | null;
  draft: Draft | null;
}

// A small arithmetic grammar shared by preview, approval and exports. No JS,
// Excel evaluation, lookups into objects, dynamic functions or arbitrary calls.
function calculate(expression: string, values: Map<string, number>) {
  const tokens =
    expression.match(/[A-Za-z][A-Za-z0-9_]*|\d+(?:\.\d+)?|\.\d+|[^\s]/g) || [];
  let i = 0;
  function atom(): number {
    const t = tokens[i++];
    if (t === "-" || t === "+") return (t === "-" ? -1 : 1) * atom();
    if (t === "(") {
      const result = sum();
      if (tokens[i++] !== ")") throw new Error("Missing closing parenthesis.");
      return result;
    }
    if (!t) throw new Error("Complete the formula.");
    if (/^[\d.]/.test(t) && Number.isFinite(Number(t))) return Number(t);
    const value = values.get(t);
    if (value === undefined)
      throw new Error(
        "Unknown key or symbol “" +
          t +
          "”. Use a parameter or an earlier result.",
      );
    return value;
  }
  function product() {
    let n = atom();
    while (tokens[i] === "*" || tokens[i] === "/") {
      const op = tokens[i++];
      const right = atom();
      if (op === "/" && right === 0)
        throw new Error("Division by zero. Check the denominator.");
      n = op === "*" ? n * right : n / right;
    }
    return n;
  }
  function sum() {
    let n = product();
    while (tokens[i] === "+" || tokens[i] === "-") {
      const op = tokens[i++];
      const right = product();
      n = op === "+" ? n + right : n - right;
    }
    return n;
  }
  const value = sum();
  if (i !== tokens.length)
    throw new Error(
      "Unexpected symbol “" + tokens[i] + "”. Check operators and parentheses.",
    );
  if (!Number.isFinite(value) || Math.abs(value) > 1e24)
    throw new Error("Result exceeds the supported range.");
  return value;
}

export function evaluateModel(definition: Definition) {
  const parsed = definitionSchema.safeParse(definition);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new Error(
      issue.path.map((p) => (typeof p === "number" ? p + 1 : p)).join(" ") +
        " — " +
        issue.message,
    );
  }
  const { parameters, outputs } = parsed.data;
  const values = new Map<string, number>();
  function put(key: string, value: number) {
    if (values.has(key))
      throw new Error("Each key must be unique. Check “" + key + "”.");
    values.set(key, value);
  }
  for (const p of parameters) put(p.key, p.value);
  const used = new Set<string>();
  const results = outputs.map((o) => {
    try {
      const value = calculate(o.formula, values);
      for (const token of o.formula.match(/[A-Za-z][A-Za-z0-9_]*/g) || [])
        used.add(token);
      put(o.key, value);
      return { ...o, value };
    } catch (e) {
      throw new Error(o.label + " — " + (e as Error).message);
    }
  });
  const unused = parameters.find((p) => !used.has(p.key));
  if (unused)
    throw new Error(
      "Use “" + unused.key + "” in a formula or remove the parameter.",
    );
  return results;
}
export function modelError(definition: Definition) {
  try {
    evaluateModel(definition);
    return "";
  } catch (e) {
    return (e as Error).message;
  }
}

export function setValues(
  definition: Definition,
  values: number[],
): Definition {
  if (values.length !== definition.parameters.length)
    throw new Error("Provide a value for every parameter.");
  return {
    ...definition,
    parameters: definition.parameters.map((p, i) => ({
      ...p,
      value: values[i],
    })),
  };
}
export function formatValue(value: number, unit: string) {
  return (
    new Intl.NumberFormat("en-US", {
      maximumFractionDigits: 6,
      ...(value !== 0 && Math.abs(value) < 0.000001
        ? { notation: "scientific" as const }
        : {}),
    }).format(value) + (unit === "%" ? "%" : unit ? " " + unit : "")
  );
}
