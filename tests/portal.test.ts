import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmdirSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  acceptGoogleIdentity,
  activate,
  currentUser,
  hash,
  inviteUser,
  newSession,
  passwordLogin,
  PortalError,
  rateLimit,
  sameOrigin,
  userById,
} from "../src/lib/portal/security";
import { database } from "../src/lib/portal/db";
import {
  getAssessment,
  listAssessments,
  saveAssessment,
  validateLogo,
} from "../src/lib/portal/assessments";
import { DEFAULT_PARAMETERS } from "../src/data/model";
import { seedFunctionAssumptions } from "../src/lib/calc";
import { DEFAULT_SOFTWARE } from "../src/lib/software";
import type { AssessmentData, PortalUser } from "../src/lib/portal/types";
import {
  GET as usersGet,
  POST as usersPost,
  PATCH as usersPatch,
} from "../src/app/api/users/route";
import { POST as authPost } from "../src/app/api/auth/route";
import {
  GET as assessmentsGet,
  POST as assessmentsPost,
} from "../src/app/api/assessments/route";
import {
  GET as assessmentGet,
  PATCH as assessmentPatch,
} from "../src/app/api/assessments/[id]/route";
import { POST as pdfPost } from "../src/app/api/assessments/[id]/pdf/route";
import type { TokenPayload } from "google-auth-library";
import { NextRequest } from "next/server";
import { POST as legacyPdfPost } from "../src/app/api/generate-pdf/route";
import { POST as legacyEmailPost } from "../src/app/api/send-report/route";

let analyst: PortalUser,
  client: PortalUser,
  other: PortalUser,
  analystCookie: string,
  clientCookie: string;
const origin = "http://localhost:3000";
const payload = (email: string, hd?: string): TokenPayload => ({
  iss: "https://accounts.google.com",
  aud: "test",
  sub: email,
  iat: 1,
  exp: 9999999999,
  email,
  email_verified: true,
  hd,
  name: email,
});
function request(
  pathname: string,
  method = "GET",
  body?: unknown,
  cookie?: string,
) {
  return new Request(origin + pathname, {
    method,
    headers: {
      origin,
      "Content-Type": "application/json",
      ...(cookie ? { cookie } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}
function fixture(): AssessmentData {
  const input = {
    companyName: "Example Client",
    revenueEur: 100000000,
    profitEur: 10000000,
    totalFte: 500,
    avgRevenuePerFte: 200000,
    industryL1: "Manufacturing",
    industrySegment: "",
    avgLoadedCostPerFte: 60000,
    researched: true,
    source: { kind: "manual" as const, note: null },
  };
  return {
    input,
    parameters: DEFAULT_PARAMETERS,
    assumptions: seedFunctionAssumptions(input),
    software: DEFAULT_SOFTWARE,
  };
}
before(() => {
  process.env.PORTAL_DATA_DIR = mkdtempSync(
    path.join(tmpdir(), "oia-unit-test-"),
  );
  process.env.NDI_EMAIL_DOMAINS = "new-digital-intelligence.com";
  process.env.NDI_ADMIN_EMAIL = "analyst@new-digital-intelligence.com";
  analyst = acceptGoogleIdentity(
    payload(
      "analyst@new-digital-intelligence.com",
      "new-digital-intelligence.com",
    ),
  );
  database()
    .prepare("INSERT INTO users(id,email,name,role) VALUES(?,?,?,?)")
    .run("client-a", "client@example.com", "Client A", "client");
  database()
    .prepare("INSERT INTO users(id,email,name,role) VALUES(?,?,?,?)")
    .run("client-b", "other@example.com", "Client B", "client");
  client = {
    id: "client-a",
    email: "client@example.com",
    name: "Client A",
    role: "client",
    active: true,
  };
  other = {
    id: "client-b",
    email: "other@example.com",
    name: "Client B",
    role: "client",
    active: true,
  };
  analystCookie = `oia_session=${newSession(analyst)}`;
  clientCookie = `oia_session=${newSession(client)}`;
});
after(() => {
  const dir = process.env.PORTAL_DATA_DIR!;
  database().close();
  for (const suffix of ["", "-shm", "-wal"]) {
    const file = path.join(dir, `assessments.sqlite${suffix}`);
    if (existsSync(file)) unlinkSync(file);
  }
  rmdirSync(dir);
});

test("only verified, exact NDI Workspace domains automatically receive analyst access", () => {
  assert.equal(analyst.role, "analyst");
  for (const p of [
    payload("fake@new-digital-intelligence.com"),
    {
      ...payload(
        "unverified@new-digital-intelligence.com",
        "new-digital-intelligence.com",
      ),
      email_verified: false,
    },
  ])
    assert.throws(() => acceptGoogleIdentity(p), PortalError);
  assert.equal(
    acceptGoogleIdentity(payload("outsider@gmail.com")).role,
    "client",
  );
  assert.equal(
    acceptGoogleIdentity(
      payload(
        "fake@new-digital-intelligence.com.attacker.test",
        "new-digital-intelligence.com.attacker.test",
      ),
    ).role,
    "client",
  );
  assert.equal(
    acceptGoogleIdentity(payload(analyst.email, "new-digital-intelligence.com"))
      .id,
    analyst.id,
  );
});
test("forged Google credentials are rejected by the public login route", async () => {
  const r = await authPost(
    request("/api/auth", "POST", { action: "google", credential: "fake" }),
  );
  assert.ok([401, 503].includes(r.status));
});
test("HTTP APIs reject anonymous access and client privilege escalation", async () => {
  assert.equal((await usersGet(request("/api/users"))).status, 401);
  assert.equal(
    (await usersGet(request("/api/users", "GET", undefined, clientCookie)))
      .status,
    403,
  );
  assert.equal((await assessmentsGet(request("/api/assessments"))).status, 401);
  assert.equal(
    (
      await assessmentsPost(
        request("/api/assessments", "POST", { data: fixture() }, clientCookie),
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await usersPost(
        request(
          "/api/users",
          "POST",
          { email: "fake@example.com", name: "Fake", role: "analyst" },
          analystCookie,
        ),
      )
    ).status,
    400,
  );
});
test("sessions are opaque, stored hashed, expire, and observe disabled accounts", () => {
  assert.equal(
    currentUser(request("/", "GET", undefined, clientCookie))?.id,
    client.id,
  );
  const raw = clientCookie.split("=")[1];
  assert.equal(
    database().prepare("SELECT hash FROM sessions WHERE hash=?").get(raw),
    undefined,
  );
  assert.ok(
    database().prepare("SELECT hash FROM sessions WHERE hash=?").get(hash(raw)),
  );
  database().prepare("UPDATE users SET active=0 WHERE id=?").run(client.id);
  assert.equal(currentUser(request("/", "GET", undefined, clientCookie)), null);
  database().prepare("UPDATE users SET active=1 WHERE id=?").run(client.id);
  const expired = newSession(client);
  database()
    .prepare("UPDATE sessions SET expires=0 WHERE hash=?")
    .run(hash(expired));
  assert.equal(
    currentUser(request("/", "GET", undefined, `oia_session=${expired}`)),
    null,
  );
});
test("drafts, sharing, client edits and original snapshots enforce account boundaries", async () => {
  const data = fixture();
  let a = saveAssessment(analyst, null, { data });
  assert.equal(listAssessments(client).length, 0);
  assert.throws(() => getAssessment(client, a.id), PortalError);
  a = saveAssessment(analyst, a.id, {
    version: a.version,
    clientId: client.id,
    status: "shared",
  });
  assert.equal(getAssessment(client, a.id).id, a.id);
  assert.throws(() => getAssessment(other, a.id), PortalError);
  assert.equal(listAssessments(other).length, 0);
  const ctx = { params: Promise.resolve({ id: a.id }) };
  const otherCookie = `oia_session=${newSession(other)}`;
  assert.equal(
    (
      await assessmentGet(
        request(`/api/assessments/${a.id}`, "GET", undefined, otherCookie),
        ctx,
      )
    ).status,
    404,
  );
  assert.equal(
    (
      await pdfPost(
        request(`/api/assessments/${a.id}/pdf`, "POST", undefined, otherCookie),
        ctx,
      )
    ).status,
    404,
  );
  assert.equal(
    (
      await assessmentPatch(
        request(
          `/api/assessments/${a.id}`,
          "PATCH",
          { version: a.version, clientId: other.id },
          clientCookie,
        ),
        ctx,
      )
    ).status,
    403,
  );
  const changed = {
    ...data,
    input: { ...data.input, revenueEur: 120000000 },
    software: { ...DEFAULT_SOFTWARE, replacementPct: 0.9 },
  };
  a = saveAssessment(client, a.id, { version: a.version, data: changed });
  assert.equal(a.data.input.revenueEur, 120000000);
  assert.equal(a.baseline?.input.revenueEur, 100000000);
  assert.equal(a.baseline?.software?.replacementPct, 0.85);
  assert.throws(
    () => saveAssessment(analyst, a.id, { version: a.version - 1, data }),
    (e) => e instanceof PortalError && e.status === 409,
  );
  assert.equal(
    (
      database()
        .prepare("SELECT count(*) AS n FROM revisions WHERE assessment_id=?")
        .get(a.id) as { n: number }
    ).n,
    2,
  );
  a = saveAssessment(analyst, a.id, { version: a.version, status: "draft" });
  assert.throws(() => getAssessment(client, a.id), PortalError);
});
test("invalid input, duplicate functions, unsupported logos and percentages are rejected", () => {
  const data = fixture();
  assert.throws(
    () =>
      saveAssessment(analyst, null, {
        data: { ...data, input: { ...data.input, revenueEur: -1 } },
      }),
    PortalError,
  );
  assert.throws(
    () =>
      saveAssessment(analyst, null, {
        data: {
          ...data,
          assumptions: data.assumptions.map(() => data.assumptions[0]),
        },
      }),
    PortalError,
  );
  assert.throws(
    () =>
      saveAssessment(analyst, null, {
        data: {
          ...data,
          software: { ...DEFAULT_SOFTWARE, replacementPct: 1.1 },
        },
      }),
    PortalError,
  );
  assert.throws(
    () =>
      saveAssessment(analyst, null, {
        data: { ...data, software: { ...DEFAULT_SOFTWARE, rolloutMonths: 0 } },
      }),
    PortalError,
  );
  assert.throws(
    () => validateLogo("data:image/svg+xml;base64,PHN2Zy8+"),
    PortalError,
  );
  assert.throws(() => validateLogo("data:image/png;base64,AAAA"), PortalError);
});
test("activation tokens are single-use, expired links fail, and passwords are hashed", async () => {
  const token = inviteUser(other.id);
  const user = await activate(token, "correct horse battery staple");
  assert.equal(user.id, other.id);
  assert.notEqual(
    userById(other.id)?.password_hash,
    "correct horse battery staple",
  );
  await assert.rejects(
    activate(token, "correct horse battery staple"),
    PortalError,
  );
  await assert.rejects(
    passwordLogin(other.email, "wrong password"),
    PortalError,
  );
  assert.equal(
    (await passwordLogin(other.email, "correct horse battery staple")).id,
    other.id,
  );
  const expired = inviteUser(other.id);
  database()
    .prepare("UPDATE invitations SET expires=0 WHERE hash=?")
    .run(hash(expired));
  await assert.rejects(activate(expired, "another good password"), PortalError);
});
test("role changes revoke sessions immediately and clients cannot manage accounts", async () => {
  assert.equal(
    (
      await usersPatch(
        request(
          "/api/users",
          "PATCH",
          { id: client.id, role: "analyst" },
          clientCookie,
        ),
      )
    ).status,
    403,
  );
  const r = await usersPatch(
    request(
      "/api/users",
      "PATCH",
      { id: client.id, active: false },
      analystCookie,
    ),
  );
  assert.equal(r.status, 200);
  assert.equal(currentUser(request("/", "GET", undefined, clientCookie)), null);
  assert.equal(
    (
      await usersPatch(
        request(
          "/api/users",
          "PATCH",
          { id: analyst.id, active: false },
          analystCookie,
        ),
      )
    ).status,
    400,
  );
});
test("same-origin enforcement and rate limits block cross-site and repeated attempts", () => {
  assert.throws(
    () =>
      sameOrigin(
        new Request(origin + "/api/users", {
          method: "POST",
          headers: { origin: "https://evil.example" },
        }),
      ),
    PortalError,
  );
  rateLimit("test-limit", 2);
  rateLimit("test-limit", 2);
  assert.throws(
    () => rateLimit("test-limit", 2),
    (e) => e instanceof PortalError && e.status === 429,
  );
});
test("data is durable across independent database connections", () => {
  const db = new DatabaseSync(
    path.join(process.env.PORTAL_DATA_DIR!, "assessments.sqlite"),
  );
  assert.ok(db.prepare("SELECT id FROM users WHERE id=?").get(analyst.id));
  assert.ok(
    Number(
      (
        db.prepare("SELECT count(*) AS n FROM assessments").get() as {
          n: number;
        }
      ).n,
    ) > 0,
  );
  db.close();
});

test("only real-company data sources can be saved or used in reports, including existing records", async () => {
  for (const kind of ["research", "saved", "manual"] as const) {
    const data = fixture();
    data.input.source = { kind, note: null };
    assert.equal(
      saveAssessment(analyst, null, { data }).data.input.source?.kind,
      kind,
    );
  }
  const data = fixture();
  const retired = {
    ...data,
    input: { ...data.input, source: { kind: "example", note: null } },
  };
  assert.throws(
    () => saveAssessment(analyst, null, { data: retired }),
    (e) => e instanceof PortalError && e.status === 400,
  );
  assert.equal(
    (
      await assessmentsPost(
        request("/api/assessments", "POST", { data: retired }, analystCookie),
      )
    ).status,
    400,
  );

  const record = saveAssessment(analyst, null, { data });
  database()
    .prepare("UPDATE assessments SET data=? WHERE id=?")
    .run(JSON.stringify(retired), record.id);
  assert.throws(() => getAssessment(analyst, record.id), /real company data/);
  assert.equal(
    (
      await pdfPost(
        request(
          `/api/assessments/${record.id}/pdf`,
          "POST",
          undefined,
          analystCookie,
        ),
        { params: Promise.resolve({ id: record.id }) },
      )
    ).status,
    400,
  );
  database()
    .prepare("UPDATE assessments SET data=?,baseline=? WHERE id=?")
    .run(JSON.stringify(data), JSON.stringify(retired), record.id);
  assert.throws(() => getAssessment(analyst, record.id), /real company data/);

  const body = {
    input: retired.input,
    result: {},
    email: "client@example.com",
  };
  assert.equal(
    (
      await legacyPdfPost(
        new NextRequest(
          request("/api/generate-pdf", "POST", body, analystCookie),
        ),
      )
    ).status,
    400,
  );
  assert.equal(
    (
      await legacyEmailPost(
        new NextRequest(
          request("/api/send-report", "POST", body, analystCookie),
        ),
      )
    ).status,
    400,
  );
});
