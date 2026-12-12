import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { registerHooks } from "node:module";
import ExcelJS from "exceljs";
import { database } from "../src/lib/portal/db";
import {
  acceptGoogleIdentity,
  currentUser,
  hash,
  newSession,
  PortalError,
} from "../src/lib/portal/security";
import {
  acceptMicrosoftIdentity,
  assertMicrosoftClaims,
  consumeEmailLink,
  issueEmailLink,
  safeReturnTo,
} from "../src/lib/portal/clientAuth";
import {
  createShareLink,
  getAssessment,
  getSharedAssessment,
  getShareLink,
  listAssessments,
  saveAssessment,
  saveSharedSettings,
} from "../src/lib/portal/assessments";
import { DEFAULT_PARAMETERS } from "../src/data/model";
import { seedFunctionAssumptions } from "../src/lib/calc";
import type { AssessmentData, PortalUser } from "../src/lib/portal/types";
import {
  GET as sharedGet,
  PATCH as sharedPatch,
} from "../src/app/api/shared/[token]/route";
import { POST as sharedPdf } from "../src/app/api/shared/[token]/pdf/route";
import { POST as sharedExcel } from "../src/app/api/shared/[token]/xlsx/route";
import { POST as privateExcel } from "../src/app/api/assessments/[id]/xlsx/route";
import { GET as shareLinkGet, POST as shareLinkPost } from "../src/app/api/assessments/[id]/share/route";
import { POST as authPost } from "../src/app/api/auth/route";

let analyst: PortalUser, client: PortalUser, second: PortalUser;
const origin = "https://assessment.test";
// Next aliases this server-boundary marker; plain Node needs the equivalent for route tests.
const serverMarker = registerHooks({ resolve(specifier, context, next) {
  return specifier === "server-only"
    ? next(path.join(process.cwd(), "tests/serverOnlyStub.ts"), context)
    : next(specifier, context);
} });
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
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}
function data(): AssessmentData {
  const input = {
    companyName: "Client access fixture",
    revenueEur: 1e8,
    profitEur: 1e7,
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
  };
}
before(() => {
  process.env.PORTAL_DATA_DIR = mkdtempSync(
    path.join(tmpdir(), "oia-access-unit-"),
  );
  process.env.APP_ORIGIN = origin;
  analyst = acceptGoogleIdentity({
    iss: "https://accounts.google.com",
    aud: "unit",
    sub: "staff",
    iat: 1,
    exp: 9999999999,
    email: "staff@new-digital-intelligence.com",
    email_verified: true,
    hd: "new-digital-intelligence.com",
  });
  client = consumeEmailLink(issueEmailLink("client@client.test", "/")).user;
  second = consumeEmailLink(issueEmailLink("second@client.test", "/")).user;
});
after(() => {
  serverMarker.deregister();
  const dir = process.env.PORTAL_DATA_DIR!;
  database().close();
  rmSync(dir, { recursive: true });
});
test("reading the toolbar link never publishes a draft or creates a new link", async () => {
  let a = saveAssessment(analyst, null, { data: data(), status: "draft" });
  assert.equal(getShareLink(analyst, a.id), null);
  assert.equal(getAssessment(analyst, a.id).status, "draft");
  a = saveAssessment(analyst, a.id, { version: a.version, status: "shared" });
  assert.equal(getShareLink(analyst, a.id), null);
  const token = createShareLink(analyst, a.id);
  assert.equal(getShareLink(analyst, a.id), token);
  assert.equal(createShareLink(analyst, a.id), token);
  assert.throws(() => getShareLink(client, a.id), PortalError);
  const ctx = { params: Promise.resolve({ id: a.id }) };
  assert.equal((await shareLinkGet(request("/"), ctx)).status, 401);
  const read = await shareLinkGet(request("/", "GET", undefined, `oia_session=${newSession(analyst)}`), ctx);
  assert.equal(read.status, 200);
  assert.equal((await read.json()).path, `/?share=${token}`);
});

test("clients reopening saved assessments can copy the existing link without exposing their saved settings", async () => {
  const a = saveAssessment(analyst, null, { data: data(), status: "shared" });
  const token = createShareLink(analyst, a.id);
  const ctx = { params: Promise.resolve({ id: a.id }) };
  const clientCookie = `oia_session=${newSession(client)}`;
  const secondCookie = `oia_session=${newSession(second)}`;
  assert.equal((await shareLinkGet(request("/", "GET", undefined, clientCookie), ctx)).status, 404);
  const edited = data();
  edited.input.revenueEur = 234000000;
  saveSharedSettings(token, client, { version: a.version, data: edited });
  assert.ok(listAssessments(client).some(item => item.id === a.id));
  const read = await shareLinkGet(request("/", "GET", undefined, clientCookie), ctx);
  assert.equal(read.status, 200);
  assert.equal(read.headers.get("cache-control"), "no-store");
  assert.deepEqual(await read.json(), { path: `/?share=${token}` });
  assert.equal(getSharedAssessment(token, client).data.input.revenueEur, 234000000);
  assert.equal(getSharedAssessment(token).data.input.revenueEur, 1e8);
  assert.equal((await shareLinkGet(request("/", "GET", undefined, secondCookie), ctx)).status, 404);
  assert.equal((await shareLinkPost(request("/", "POST", {}, clientCookie), ctx)).status, 403);
  saveAssessment(analyst, a.id, { version: a.version, status: "draft" });
  assert.equal((await shareLinkGet(request("/", "GET", undefined, clientCookie), ctx)).status, 404);
});

test("Excel downloads allow anonymous client edits, preserve originals and enforce access and validation", async () => {
  const a = saveAssessment(analyst, null, { data: data(), status: "shared" });
  const token = createShareLink(analyst, a.id);
  const ctx = { params: Promise.resolve({ token }) };
  const edited = data();
  edited.input.revenueEur = 234000000;
  const download = await sharedExcel(request(`/api/shared/${token}/xlsx`, "POST", { data: edited }), ctx);
  assert.equal(download.status, 200);
  assert.match(download.headers.get("content-type")!, /spreadsheetml.sheet/);
  assert.match(download.headers.get("content-disposition")!, /\.xlsx/);
  assert.equal(download.headers.get("cache-control"), "no-store");
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await download.arrayBuffer());
  assert.equal(wb.getWorksheet("Company inputs")!.getCell("C9").value, 234000000);
  assert.equal(getSharedAssessment(token).data.input.revenueEur, 1e8);
  const original = await sharedExcel(request(`/api/shared/${token}/xlsx`, "POST", { original: true, data: edited }), ctx);
  await wb.xlsx.load(await original.arrayBuffer());
  assert.equal(wb.getWorksheet("Company inputs")!.getCell("C9").value, 1e8);
  const invalid = await sharedExcel(request(`/api/shared/${token}/xlsx`, "POST", { data: { ...edited, input: { ...edited.input, revenueEur: -1 } } }), ctx);
  assert.equal(invalid.status, 400);
  const privateCtx = { params: Promise.resolve({ id: a.id }) };
  assert.equal((await privateExcel(request("/", "POST"), privateCtx)).status, 401);
  assert.equal((await privateExcel(request("/", "POST", undefined, `oia_session=${newSession(second)}`), privateCtx)).status, 404);
  const privateResult = await privateExcel(request("/", "POST", undefined, `oia_session=${newSession(analyst)}`), privateCtx);
  assert.equal(privateResult.status, 200);
  saveAssessment(analyst, a.id, { version: a.version, status: "draft" });
  assert.equal(getShareLink(analyst, a.id), null);
  assert.equal((await sharedExcel(request(`/api/shared/${token}/xlsx`, "POST", {}), ctx)).status, 404);
});
test("shared links permit anonymous review, require authentication for saving, and hide staff metadata", async () => {
  const a = saveAssessment(analyst, null, { data: data(), status: "shared" });
  const token = createShareLink(analyst, a.id);
  const ctx = { params: Promise.resolve({ token }) };
  const read = await sharedGet(request(`/api/shared/${token}`), ctx);
  assert.equal(read.status, 200);
  assert.equal(read.headers.get("cache-control"), "no-store");
  const body = await read.json();
  assert.equal(
    body.assessment.data.input.companyName,
    a.data.input.companyName,
  );
  assert.equal(body.assessment.createdBy, "");
  assert.equal(body.assessment.clientId, null);
  assert.equal(
    (
      await sharedPatch(
        request(`/api/shared/${token}`, "PATCH", {
          version: a.version,
          data: data(),
        }),
        ctx,
      )
    ).status,
    401,
  );
  assert.throws(() => getSharedAssessment(a.id), PortalError);
  assert.equal(
    (
      await sharedGet(request("/"), {
        params: Promise.resolve({ token: "x".repeat(43) }),
      })
    ).status,
    404,
  );
});
test("each client's saved settings are separate from other clients and the analyst original", () => {
  const original = data();
  const a = saveAssessment(analyst, null, { data: original, status: "shared" });
  const token = createShareLink(analyst, a.id);
  const changed = {
    ...original,
    input: { ...original.input, revenueEur: 2e8 },
  };
  const saved = saveSharedSettings(token, client, {
    version: a.version,
    settingsVersion: 0,
    data: changed,
  });
  assert.equal(saved.settingsVersion, 1);
  assert.equal(getSharedAssessment(token, client).data.input.revenueEur, 2e8);
  assert.equal(getSharedAssessment(token, second).data.input.revenueEur, 1e8);
  assert.equal(getSharedAssessment(token).data.input.revenueEur, 1e8);
  assert.equal(getAssessment(analyst, a.id).data.input.revenueEur, 1e8);
  assert.equal(getAssessment(client, a.id).data.input.revenueEur, 2e8);
  assert.ok(listAssessments(client).some((v) => v.id === a.id));
  assert.throws(() => getAssessment(second, a.id), PortalError);
  assert.throws(
    () =>
      saveSharedSettings(token, client, {
        version: a.version,
        settingsVersion: 0,
        data: changed,
      }),
    (e) => e instanceof PortalError && e.status === 409,
  );
  assert.throws(
    () =>
      saveSharedSettings(token, client, {
        version: a.version,
        settingsVersion: 1,
        data: changed,
        clientId: second.id,
      }),
    (e) => e instanceof PortalError && e.status === 403,
  );
  assert.equal(saved.baseline?.input.revenueEur, 1e8);
});
test("returning to draft revokes a link, saved-account access and PDF access", async () => {
  let a = saveAssessment(analyst, null, { data: data(), status: "shared" });
  const old = createShareLink(analyst, a.id);
  saveSharedSettings(old, client, { version: a.version, data: data() });
  a = saveAssessment(analyst, a.id, { version: a.version, status: "draft" });
  assert.throws(() => getSharedAssessment(old), PortalError);
  assert.throws(() => getAssessment(client, a.id), PortalError);
  assert.throws(() => createShareLink(analyst, a.id), PortalError);
  assert.equal(
    (
      await sharedPdf(request(`/api/shared/${old}/pdf`, "POST", {}), {
        params: Promise.resolve({ token: old }),
      })
    ).status,
    404,
  );
  saveAssessment(analyst, a.id, { version: a.version, status: "shared" });
  assert.notEqual(createShareLink(analyst, a.id), old);
});
test("shared PDF validates guest inputs before rendering", async () => {
  const a = saveAssessment(analyst, null, { data: data(), status: "shared" });
  const token = createShareLink(analyst, a.id);
  const result = await sharedPdf(
    request(`/api/shared/${token}/pdf`, "POST", {
      data: { ...data(), input: { ...data().input, revenueEur: -1 } },
    }),
    { params: Promise.resolve({ token }) },
  );
  assert.equal(result.status, 400);
});
test("email links create verified client accounts, expire, work once and cannot elevate NDI users", async () => {
  const email = "new@client.test";
  const token = issueEmailLink(email, `/?share=${"a".repeat(43)}`);
  assert.equal(
    database()
      .prepare("SELECT hash FROM email_signins WHERE hash=?")
      .get(token),
    undefined,
  );
  const response = await authPost(
    request("/api/auth", "POST", { action: "email-complete", token }),
  );
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.user.role, "client");
  assert.equal(body.user.email, email);
  assert.equal(body.returnTo, `/?share=${"a".repeat(43)}`);
  assert.ok(
    currentUser(
      request("/", "GET", undefined, response.headers.get("set-cookie")!),
    ),
  );
  assert.throws(() => consumeEmailLink(token), PortalError);
  const expired = issueEmailLink(email, "/");
  database()
    .prepare("UPDATE email_signins SET expires=0 WHERE hash=?")
    .run(hash(expired));
  assert.throws(() => consumeEmailLink(expired), PortalError);
  assert.throws(
    () => consumeEmailLink(issueEmailLink(analyst.email, "/")),
    PortalError,
  );
  assert.equal(safeReturnTo("//attacker.test"), "/");
  assert.equal(safeReturnTo("https://attacker.test"), "/");
  assert.equal(
    (
      await authPost(
        request("/api/auth", "POST", {
          action: "password",
          email,
          password: "old-password",
        }),
      )
    ).status,
    400,
  );
});
test("Microsoft validates tenant issuer and nonce, binds stable identity and cannot impersonate an email or become analyst", () => {
  const tid = "11111111-1111-1111-1111-111111111111";
  const claims = {
    tid,
    oid: "22222222-2222-2222-2222-222222222222",
    iss: `https://login.microsoftonline.com/${tid}/v2.0`,
    nonce: "challenge",
    email: analyst.email,
    name: "Microsoft Client",
  };
  assertMicrosoftClaims(claims, "challenge");
  assert.throws(
    () =>
      assertMicrosoftClaims(
        { ...claims, iss: "https://attacker.test" },
        "challenge",
      ),
    PortalError,
  );
  assert.throws(() => assertMicrosoftClaims(claims, "different"), PortalError);
  const microsoft = acceptMicrosoftIdentity(claims);
  assert.equal(microsoft.role, "client");
  assert.notEqual(microsoft.id, analyst.id);
  assert.equal(
    acceptMicrosoftIdentity({ ...claims, email: "changed@client.test" }).id,
    microsoft.id,
  );
  database().prepare("UPDATE users SET active=0 WHERE id=?").run(microsoft.id);
  assert.throws(() => acceptMicrosoftIdentity(claims), PortalError);
  const session = newSession(microsoft);
  assert.equal(
    currentUser(request("/", "GET", undefined, `oia_session=${session}`)),
    null,
  );
});
