import { randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { FUNCTIONS } from "@/data/model";
import { snapshotSchema } from "../models/definition";
import { ndiClientCondition } from "../tenancy/access";
import { verifySnapshot } from "../models/store";
import { database, transaction } from "./db";
import { PortalError, userById } from "./security";
import type {
  AssessmentData,
  AssessmentSummary,
  PortalUser,
  SavedAssessment,
} from "./types";
import type { CompanyInput } from "@/lib/types";

const amount = z.number().finite().min(0).max(1e14);
const ratio = z.number().finite().min(0).max(1);
const companySourceKind = z.enum(["research", "saved", "manual"]);

export function assertSupportedCompanySource(input: CompanyInput) {
  if (
    input.source !== undefined &&
    !companySourceKind.safeParse(input.source?.kind).success
  ) {
    throw new PortalError(
      400,
      "Only researched or client-provided company figures are supported. Create a new assessment with real company data.",
    );
  }
}
const candidate = z.object({
  name: z.string().max(200),
  location: z.string().max(300),
  domain: z.string().max(300).nullable(),
  description: z.string().max(3000),
});
const dataSchema = z.object({
  customModel: snapshotSchema.optional(),
  input: z.object({
    companyName: z.string().trim().min(1).max(200),
    revenueEur: amount,
    profitEur: z.number().finite().min(-1e14).max(1e14),
    totalFte: amount.max(1e7),
    avgRevenuePerFte: amount,
    industryL1: z.string().max(200),
    industrySegment: z.string().max(200),
    avgLoadedCostPerFte: amount,
    researched: z.boolean(),
    source: z
      .object({
        kind: companySourceKind,
        note: z.string().max(16000).nullable(),
        savedAt: z.string().max(100).optional(),
        candidate: candidate.optional(),
      })
      .optional(),
  }),
  assumptions: z
    .array(
      z.object({
        l2Code: z.string(),
        fteCount: amount.max(1e7),
        pctFte: ratio,
        aiCapabilityPct: ratio,
        strategicImportance: z.number().min(-1).max(1),
        revenueLeverageFactor: z.number().min(0).max(10),
      }),
    )
    .length(FUNCTIONS.length)
    .refine(
      (rows) =>
        new Set(rows.map((r) => r.l2Code)).size === FUNCTIONS.length &&
        rows.every((r) => FUNCTIONS.some((f) => f.l2Code === r.l2Code)),
      "Every business function must appear once.",
    ),
  parameters: z.object({
    totalCostPerAiEmployeeEur: amount.max(1e7),
    implementationCostPctOfEmployeeCost: z.number().min(0).max(10),
    contributionMarginOnIncrementalRevenuePct: ratio,
    strategicImportanceWeightingPct: ratio,
    implementationWindowMonths: z.number().int().min(1).max(120),
    implementationDurationPerWaveMonths: z.number().int().min(1).max(60),
    numberOfWaves: z.number().int().min(1).max(12),
    scalingReferenceFte: z.number().min(1).max(1e7),
    scalingStepFte: z.number().min(1).max(1e7),
    scalingGrowthPerStepPct: ratio,
  }),
  software: z
    .object({
      basis: z.enum(["benchmark", "actual"]),
      itSpendPctRevenue: ratio,
      cotsShareItBudget: ratio,
      customShareItBudget: ratio,
      annualCotsCost: amount,
      annualCustomCost: amount,
      replacementPct: ratio,
      runningCostPct: z.number().min(0).max(3),
      rebuildCostMultiple: z.number().min(0).max(10),
      migrationCostPct: z.number().min(0).max(3),
      rolloutMonths: z.number().int().min(1).max(60),
      contractDelayMonths: z.number().int().min(0).max(60),
    })
    .refine(
      (p) => p.cotsShareItBudget + p.customShareItBudget <= 1,
      "Software budget shares cannot exceed 100% of IT spend.",
    )
    .optional(),
});
export function validateData(value: unknown): AssessmentData {
  const parsed = dataSchema.safeParse(value);
  if (!parsed.success)
    throw new PortalError(
      400,
      `Check assessment inputs: ${parsed.error.issues[0]?.path.join(".")} ${parsed.error.issues[0]?.message}`,
    );
  return parsed.data;
}
export function validateLogo(value: unknown): string | null {
  if (value === null || value === "") return null;
  if (typeof value !== "string" || value.length > 1_400_000)
    throw new PortalError(400, "Upload a PNG, JPEG or WebP logo up to 1 MB.");
  const match =
    /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!match) throw new PortalError(400, "Upload a PNG, JPEG or WebP logo.");
  const bytes = Buffer.from(match[2], "base64");
  const valid =
    match[1] === "png"
      ? bytes.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))
      : match[1] === "jpeg"
        ? bytes.subarray(0, 3).equals(Buffer.from("ffd8ff", "hex"))
        : bytes.toString("ascii", 0, 4) === "RIFF" &&
          bytes.toString("ascii", 8, 12) === "WEBP";
  if (!valid || bytes.length > 1024 * 1024)
    throw new PortalError(400, "The logo must be a valid image up to 1 MB.");
  return value;
}
type Row = {
  id: string;
  data: string;
  baseline: string | null;
  client_id: string | null;
  client_name: string | null;
  logo: string | null;
  status: "draft" | "shared";
  version: number;
  created_by: string;
  updated_by: string;
  updated_at: string;
};
const select =
  "SELECT a.*, u.name AS client_name FROM assessments a LEFT JOIN users u ON u.id = a.client_id";
function fromRow(row: Row): SavedAssessment {
  const data = JSON.parse(row.data) as AssessmentData;
  const baseline = row.baseline
    ? (JSON.parse(row.baseline) as AssessmentData)
    : null;
  assertSupportedCompanySource(data.input);
  if (baseline) assertSupportedCompanySource(baseline.input);
  return {
    id: row.id,
    data,
    baseline,
    clientId: row.client_id,
    clientName: row.client_name,
    logo: row.logo,
    status: row.status,
    version: row.version,
    createdBy: row.created_by,
    updatedBy: row.updated_by,
    updatedAt: row.updated_at,
  };
}
export function getAssessment(user: PortalUser, id: string): SavedAssessment {
  const row = database()
    .prepare(`${select} WHERE a.id=?`)
    .get(id) as unknown as Row | undefined;
  if (
    !row ||
    (user.role !== "analyst" &&
      (row.status !== "shared" ||
        (row.client_id !== user.id && !settingsFor(id, user.id))))
  )
    throw new PortalError(
      404,
      "Assessment not found or access has been removed.",
    );
  return user.role === "client"
    ? withSettings(fromRow(row), user)
    : fromRow(row);
}
export function listAssessments(user: PortalUser): AssessmentSummary[] {
  const where =
    user.role === "analyst"
      ? ""
      : " WHERE a.status='shared' AND (a.client_id=? OR EXISTS (SELECT 1 FROM client_settings s WHERE s.assessment_id=a.id AND s.user_id=?))";
  const rows = database()
    .prepare(`${select}${where} ORDER BY a.updated_at DESC`)
    .all(
      ...(user.role === "analyst" ? [] : [user.id, user.id]),
    ) as unknown as Row[];
  return rows.map((row) => ({
    id: row.id,
    companyName: JSON.parse(row.data).input.companyName,
    clientName: row.client_name,
    status: row.status,
    version: row.version,
    updatedAt: row.updated_at,
  }));
}
export function saveAssessment(
  user: PortalUser,
  id: string | null,
  body: Record<string, unknown>,
) {
  if (user.role === "client") {
    if (!id)
      throw new PortalError(403, "Only analysts can create assessments.");
    return transaction(() => saveSettings(getAssessment(user, id), user, body));
  }
  return transaction(() => {
    const db = database();
    if (!id && user.role !== "analyst")
      throw new PortalError(403, "Only analysts can create assessments.");
    const previous = id ? getAssessment(user, id) : null;
    if (previous && body.version !== previous.version)
      throw new PortalError(
        409,
        "Someone saved a newer version. Reload the assessment before applying your changes.",
      );
    const data =
      body.data === undefined && previous
        ? previous.data
        : validateData(body.data);
    verifySnapshot(data.customModel, previous?.data.customModel, user);
    const clientId =
      body.clientId === undefined
        ? (previous?.clientId ?? null)
        : body.clientId;
    if (
      clientId !== null &&
      (typeof clientId !== "string" ||
        !userById(clientId)?.active ||
        userById(clientId)?.role !== "client" ||
        (previous?.clientId !== clientId &&
          !database().prepare(`SELECT 1 FROM users u WHERE u.id=? AND ${ndiClientCondition}`).get(clientId)))
    )
      throw new PortalError(400, "Select an active client account.");
    const status =
      body.status === undefined ? (previous?.status ?? "draft") : body.status;
    if (status !== "draft" && status !== "shared")
      throw new PortalError(400, "Invalid assessment status.");
    const logo =
      body.logo === undefined
        ? (previous?.logo ?? null)
        : validateLogo(body.logo);
    const baseline = previous?.baseline ?? (status === "shared" ? data : null);
    const assessmentId = id || randomUUID();
    const version = (previous?.version || 0) + 1;
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO assessments(id,data,baseline,client_id,logo,status,version,created_by,updated_by,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET data=excluded.data,baseline=excluded.baseline,client_id=excluded.client_id,logo=excluded.logo,status=excluded.status,version=excluded.version,updated_by=excluded.updated_by,updated_at=excluded.updated_at`,
    ).run(
      assessmentId,
      JSON.stringify(data),
      baseline ? JSON.stringify(baseline) : null,
      clientId,
      logo,
      status,
      version,
      previous?.createdBy || user.id,
      user.id,
      now,
    );
    db.prepare("INSERT INTO revisions VALUES(?,?,?,?,?)").run(
      assessmentId,
      version,
      JSON.stringify(data),
      user.id,
      now,
    );
    if (status === "draft")
      db.prepare("DELETE FROM share_links WHERE assessment_id=?").run(
        assessmentId,
      );
    return getAssessment(user, assessmentId);
  });
}

type SettingsRow = { data: string; version: number; updated_at: string };
function settingsFor(id: string, userId: string) {
  return database()
    .prepare(
      "SELECT * FROM client_settings WHERE assessment_id=? AND user_id=?",
    )
    .get(id, userId) as SettingsRow | undefined;
}
function withSettings(
  assessment: SavedAssessment,
  user: PortalUser | null,
): SavedAssessment {
  const settings = user && settingsFor(assessment.id, user.id);
  return {
    ...assessment,
    ...(settings
      ? {
          data: validateData(JSON.parse(settings.data)),
          updatedAt: settings.updated_at,
        }
      : {}),
    settingsVersion: settings?.version || 0,
  };
}
function saveSettings(
  assessment: SavedAssessment,
  user: PortalUser,
  body: Record<string, unknown>,
) {
  if (["clientId", "status", "logo"].some((k) => k in body))
    throw new PortalError(
      403,
      "Only an analyst can change client access or branding.",
    );
  if (!userById(user.id)?.active)
    throw new PortalError(401, "Please sign in again.");
  if (
    body.version !== assessment.version ||
    (body.settingsVersion ?? 0) !== (assessment.settingsVersion ?? 0)
  )
    throw new PortalError(
      409,
      "A newer version is available. Reload before saving your settings.",
    );
  const data = validateData(body.data);
  verifySnapshot(data.customModel, assessment.data.customModel, user);
  const version = (assessment.settingsVersion || 0) + 1;
  const updatedAt = new Date().toISOString();
  database()
    .prepare(
      `INSERT INTO client_settings(assessment_id,user_id,data,version,updated_at) VALUES(?,?,?,?,?)
    ON CONFLICT(assessment_id,user_id) DO UPDATE SET data=excluded.data,version=excluded.version,updated_at=excluded.updated_at`,
    )
    .run(assessment.id, user.id, JSON.stringify(data), version, updatedAt);
  return { ...assessment, data, settingsVersion: version, updatedAt };
}

export function getShareLink(user: PortalUser, id: string): string | null {
  // Clients may retrieve an existing link only for assessments they can access.
  // Publishing or creating a link remains an analyst action.
  if (getAssessment(user, id).status !== "shared") return null;
  const link = database()
    .prepare("SELECT token FROM share_links WHERE assessment_id=?")
    .get(id) as { token: string } | undefined;
  return link?.token || null;
}

export function createShareLink(user: PortalUser, id: string) {
  if (user.role !== "analyst")
    throw new PortalError(403, "NDI Sales Analyst access is required.");
  return transaction(() => {
    if (getAssessment(user, id).status !== "shared")
      throw new PortalError(400, "Save this assessment as shared first.");
    database()
      .prepare(
        "INSERT OR IGNORE INTO share_links(token,assessment_id) VALUES(?,?)",
      )
      .run(randomBytes(32).toString("base64url"), id);
    return (
      database()
        .prepare("SELECT token FROM share_links WHERE assessment_id=?")
        .get(id) as { token: string }
    ).token;
  });
}

export function getSharedAssessment(
  token: string,
  user: PortalUser | null = null,
): SavedAssessment {
  if (!/^[\w-]{43}$/.test(token))
    throw new PortalError(404, "This assessment link is unavailable.");
  const link = database()
    .prepare("SELECT assessment_id FROM share_links WHERE token=?")
    .get(token) as { assessment_id: string } | undefined;
  const row =
    link &&
    (database()
      .prepare(`${select} WHERE a.id=? AND a.status='shared'`)
      .get(link.assessment_id) as Row | undefined);
  if (!row)
    throw new PortalError(
      404,
      "This assessment link is unavailable. Ask your analyst for a new link.",
    );
  const assessment = withSettings(fromRow(row), user);
  // Shared links expose the business case, never account assignments or staff identifiers.
  return {
    ...assessment,
    clientId: null,
    clientName: null,
    createdBy: "",
    updatedBy: "",
  };
}
export function saveSharedSettings(
  token: string,
  user: PortalUser,
  body: Record<string, unknown>,
) {
  return transaction(() =>
    saveSettings(getSharedAssessment(token, user), user, body),
  );
}
