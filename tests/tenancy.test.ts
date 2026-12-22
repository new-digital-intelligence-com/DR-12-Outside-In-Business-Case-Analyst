import { DatabaseSync } from "node:sqlite";
import { navigation } from "../src/components/tenancy/routing";
import {
  GET as modelList,
  PATCH as modelPatch,
} from "../src/app/api/models/route";
import { POST as modelReview } from "../src/app/api/models/review/route";
import {
  createDraft,
  modelUser,
  verifySnapshot,
} from "../src/lib/models/store";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import path from "node:path";
import { tmpdir } from "node:os";
import { database } from "../src/lib/portal/db";
import { acceptGoogleIdentity, newSession } from "../src/lib/portal/security";
import { safeReturnTo } from "../src/lib/portal/clientAuth";
import { GET as health } from "../src/app/api/health/route";
import { GET, POST } from "../src/app/api/workspaces/route";
import {
  GET as usersGet,
  PATCH as userPatch,
} from "../src/app/api/users/route";
import { access } from "../src/lib/tenancy/access";
import { setupWorkspaces } from "../src/lib/tenancy/schema";
import { fieldResult } from "../src/lib/tenancy/fieldService";
import { checked, checkUpload } from "../src/lib/tenancy/tools";
import { nscTool } from "../src/lib/tenancy/nscSeed";
import { starter } from "../src/lib/tenancy/types";

const dir = mkdtempSync(path.join(tmpdir(), "oia-tenants-"));
process.env.PORTAL_DATA_DIR = dir;
process.env.NDI_ADMIN_EMAIL = "owner@new-digital-intelligence.com";
process.env.NDI_EMAIL_DOMAINS = "new-digital-intelligence.com";
const origin = "http://localhost:3000";
process.env.APP_ORIGIN = origin;
function login(email: string) {
  const user = acceptGoogleIdentity({
    email,
    sub: email,
    hd: email.split("@")[1],
    name: email,
    email_verified: true,
    iat: 1,
    exp: 9999999999,
    iss: "https://accounts.google.com",
    aud: "test",
  });
  return { user, cookie: "oia_session=" + newSession(user) };
}
const owner = login(process.env.NDI_ADMIN_EMAIL),
  staff = login("staff@new-digital-intelligence.com"),
  manager = login("manager@example.com"),
  viewer = login("viewer@example.org"),
  other = login("other@example.org");
const nsc = "nsc-global";
const request = (cookie: string, body?: object, url = "", from = origin) =>
  new Request(origin + "/api/workspaces" + url, {
    headers: { cookie, origin: from, "content-type": "application/json" },
    method: body ? "POST" : "GET",
    body: body ? JSON.stringify(body) : undefined,
  });
async function post(
  who: typeof owner,
  workspace: string,
  body: object,
  status = 200,
) {
  const response = await POST(request(who.cookie, { workspace, ...body }));
  const value = await response.json();
  assert.equal(response.status, status, JSON.stringify(value.error));
  return value;
}
async function get(who: typeof owner, ws: string, suffix = "", status = 200) {
  const response = await GET(
    request(who.cookie, undefined, "?workspace=" + ws + suffix),
  );
  const value = await response.json();
  assert.equal(response.status, status, JSON.stringify(value.error));
  return value;
}
after(() => {
  database().close();
  rmSync(dir, { recursive: true, force: true });
});

test("health verifies seeding and email sign-in only returns to known workspace routes", () => {
  assert.equal(health().status, 200);
  const target = "/?view=tool&workspace=nsc-global";
  assert.equal(safeReturnTo(target), target);
  assert.equal(safeReturnTo(target + "&redirect=https://example.com"), "/");
  assert.equal(safeReturnTo("//example.com/?view=roles&workspace=ndi"), "/");
});
test("NSC sample agrees with original HTML in both pricing modes and all scenarios", () => {
  const tool = nscTool();
  assert.equal(tool.kind, "field-service");
  // From the supplied calculator: annual cost, savings, NPV, payback, first-year and term net cash, productivity.
  const expected = [
    [
      2655000, 262901.5615384616, 474029.74391545996, 11.037603223411814,
      21084.634615384657, 562767.0120092306, 388800,
    ],
    [
      2655000, 419443.4769230769, 907182.6478858236, 6.720540690070425,
      184536.23076923075, 1048757.5706215377, 388800,
    ],
    [
      2655000, 573464.423076923, 1333891.4429027883, 4.762159144068693,
      345887.01923076913, 1527453.1165384613, 388800,
    ],
    [
      2655000, 273225, 500418.547637418, 10.696129563546528, 29687.5,
      592640.2900000005, 388800,
    ],
    [
      2655000, 382400, 812492.0033545562, 7.177824267782427, 153666.6666666667,
      941563.6266666662, 388800,
    ],
    [
      2655000, 491575, 1124565.4590716946, 5.222295682245842, 277645.8333333334,
      1290486.9633333334, 388800,
    ],
  ];
  for (const [i, row] of expected.entries()) {
    const r = fieldResult(
      { ...tool.data, mode: i < 3 ? "Efficiency estimate" : "Rate card" },
      i % 3,
    );
    assert.deepEqual([r.c, r.save, r.npv, r.pay, r.y1, r.cum, r.value], row);
    assert.equal(r.series.length, 37);
  }
  const team = {
    ...tool.data.teams[0],
    basis: "Annual total" as const,
    fp: 60,
    op: 20,
    pp: 20,
    total: 100000,
  };
  assert.equal(fieldResult({ ...tool.data, teams: [team] }).c, 100000);
});
test("checked import rejects scripts, private cases, invalid inputs and unsafe formulas", () => {
  const tool = nscTool();
  assert.equal(tool.kind, "field-service");
  assert.deepEqual(
    checkUpload(JSON.stringify({ version: 1, data: tool.data }), nsc),
    tool,
  );
  assert.throws(() =>
    checkUpload(
      JSON.stringify({ version: 1, data: tool.data, privateCosts: {} }),
      nsc,
    ),
  );
  assert.throws(() => checkUpload("<script>bad</script>", nsc));
  assert.throws(() => checked(tool, "ndi"));
  for (const bad of [
    { teams: [] },
    { years: 1, delay: 12 },
    { scale: 101 },
    { teams: [{ ...tool.data.teams[0], target: 0 }] },
  ]) {
    assert.throws(() =>
      checked({ ...tool, data: { ...tool.data, ...bad } }, nsc),
    );
  }
  const generic = starter();
  assert.equal(generic.kind, "formula");
  assert.deepEqual(checkUpload(JSON.stringify(generic.data), "ndi"), generic);
  generic.data.outputs[0].formula = "process.exit()";
  assert.throws(() => checked(generic, "ndi"));
});
test("workspace grants never follow NDI domain alone, disabled roles or forged requests", async () => {
  assert.equal(access(owner.user).ndiAdmin, true);
  assert.deepEqual(access(staff.user).workspaces, []);
  assert.equal((await GET(request(""))).status, 401);
  assert.equal(
    (await POST(request(owner.cookie, {}, "", "http://wrong.local"))).status,
    403,
  );
  await post(staff, "ndi", { action: "createWorkspace", name: "Wrong" }, 403);
  assert.equal(
    (
      await userPatch(
        request(staff.cookie, { id: manager.user.id, active: false }),
      )
    ).status,
    403,
  );
  const grant = {
    action: "grant",
    role: "ndi-admin",
    email: staff.user.email,
    client: "",
  };
  await post(owner, "ndi", grant);
  assert.equal(access(staff.user).ndiAdmin, true);
  await post(owner, "ndi", { ...grant, action: "revoke" });
  await get(staff, nsc, "", 403);
  await post(owner, "ndi", { ...grant, email: manager.user.email }, 400);
  await post(
    owner,
    "ndi",
    { ...grant, action: "revoke", email: owner.user.email },
    403,
  );
});
test("direct clients, NDI clients and end users are isolated through creation, sharing and revocation", async () => {
  const second = (
    await post(owner, "ndi", {
      action: "createWorkspace",
      name: "Another partner",
    })
  ).id;
  const grant = {
    action: "grant",
    role: "client-admin",
    email: manager.user.email,
    client: "",
  };
  await post(owner, nsc, grant);
  assert.deepEqual(
    access(manager.user).workspaces.map((w) => w.id),
    [nsc],
  );
  await get(manager, second, "", 403);
  await post(manager, nsc, { action: "createWorkspace", name: "Fake" }, 403);
  await post(manager, nsc, { ...grant, email: other.user.email }, 403);
  await post(manager, "ndi", { action: "createClient", name: "Wrong" }, 403);
  const client = (
    await post(manager, nsc, { action: "createClient", name: "Client A" })
  ).id;
  const sibling = (
    await post(manager, nsc, { action: "createClient", name: "Client B" })
  ).id;
  const direct = (
    await post(owner, "ndi", { action: "createClient", name: "Client A" })
  ).id;
  await post(
    manager,
    nsc,
    {
      action: "grant",
      client: direct,
      email: other.user.email,
      role: "client-user",
    },
    403,
  );
  const role = {
    action: "grant",
    client,
    email: viewer.user.email,
    role: "client-user",
  };
  await post(manager, nsc, role);
  await post(manager, nsc, {
    ...role,
    client: sibling,
    email: other.user.email,
  });
  const model = (await get(manager, nsc)).tool;
  const create = {
    action: "createCase",
    title: "A only",
    client,
    revision: 1,
    tool: model,
  };
  await post(manager, nsc, { ...create, client: direct }, 403);
  const { id } = await post(manager, nsc, create);
  assert.deepEqual((await get(viewer, nsc)).cases, []);
  await get(viewer, nsc, "&case=" + id, 404);
  await post(viewer, nsc, { action: "publish", id, version: 1 }, 403);
  await post(manager, nsc, { action: "publish", id, version: 1 });
  const item = (await get(manager, nsc, "&case=" + id)).current;
  const link = "&caseLink=" + item.token;
  assert.equal(
    safeReturnTo("/?caseLink=" + item.token),
    "/?caseLink=" + item.token,
  );
  const view = await get(viewer, "", link);
  assert.equal(view.current.title, "A only");
  assert.equal(view.current.tool.data.client, "Client A");
  assert.equal(view.tool, null);
  assert.deepEqual(view.members, []);
  assert.deepEqual(view.audit, []);
  assert.equal(view.clients.length, 1);
  assert.equal(view.current.token, null);
  await get(other, nsc, link, 404);
  await get(other, nsc, "&case=" + id, 404);
  await post(
    manager,
    nsc,
    {
      action: "email",
      id,
      version: 2,
      token: item.token,
      email: other.user.email,
      confirmed: true,
    },
    403,
  );
  await post(
    manager,
    nsc,
    {
      action: "email",
      id,
      version: 2,
      token: item.token,
      email: viewer.user.email,
    },
    400,
  );
  await post(
    manager,
    nsc,
    { action: "saveCase", id, version: 2, tool: model, title: "Altered" },
    409,
  );
  await post(manager, nsc, { action: "withdraw", id, version: 1 }, 409);
  model.data.scale = 4;
  await post(manager, nsc, { action: "tool", tool: model, revision: 1 });
  await post(manager, nsc, { action: "tool", tool: model, revision: 1 }, 409);
  setupWorkspaces(database());
  assert.equal((await get(owner, nsc)).tool.data.scale, 4);
  assert.equal((await get(viewer, nsc, link)).current.tool.data.scale, 12);
  await post(manager, nsc, { ...role, action: "revoke" });
  await get(viewer, nsc, link, 403);
  await post(manager, nsc, role);
  await post(manager, nsc, { action: "withdraw", id, version: 2 });
  await get(viewer, nsc, link, 404);
  await post(manager, nsc, { action: "publish", id, version: 3 });
  const link2 =
    "&caseLink=" + (await get(manager, nsc, "&case=" + id)).current.token;
  assert.notEqual(link, link2);
  await post(manager, nsc, {
    action: "client",
    client,
    name: "Client A",
    active: false,
  });
  await get(viewer, nsc, link2, 404);
  await post(owner, nsc, {
    action: "workspace",
    name: "NSC Global",
    active: false,
  });
  await get(manager, nsc, "", 403);
  await post(owner, nsc, {
    action: "workspace",
    name: "NSC Global",
    active: true,
  });
  await post(owner, nsc, { ...grant, action: "revoke" });
  await get(manager, nsc, "", 403);
  assert.ok(
    (await get(owner, nsc)).audit.some(
      (a: { action: string }) => a.action === "revoke client-admin",
    ),
  );
});
test("direct NDI cases use only the workspace formula version and client scope", async () => {
  const client = (
    await post(owner, "ndi", {
      action: "createClient",
      name: "Direct end client",
    })
  ).id;
  const tool = starter();
  assert.equal(tool.kind, "formula");
  const create = {
    action: "createCase",
    client,
    title: "Direct",
    tool,
    revision: 1,
  };
  tool.data.parameters[0].value = 300;
  const id = (await post(owner, "ndi", create)).id;
  tool.data.outputs[0].formula = "volume * (current + proposed)";
  await post(owner, "ndi", create, 400);
  await post(owner, "ndi", {
    action: "grant",
    client,
    role: "client-user",
    email: viewer.user.email,
  });
  await post(owner, "ndi", { action: "publish", id, version: 1 });
  const token = (await get(owner, "ndi", "&case=" + id)).current.token;
  const resolve = (who: typeof owner) =>
    GET(request(who.cookie, undefined, "?resolveLink=" + token));
  assert.deepEqual(await (await resolve(owner)).json(), { workspace: "ndi" });
  assert.equal((await resolve(viewer)).status, 403);
  await get(owner, nsc, "&caseLink=" + token, 404);
  const d = await get(viewer, "ndi", "&case=" + id);
  assert.equal(d.current.tool.data.parameters[0].value, 300);
  assert.equal(d.workspace.manage, false);
  await post(viewer, "ndi", { action: "tool", tool, revision: 1 }, 403);
});

test("NDI admins explicitly choose an active workspace, including on bookmarked pages", () => {
  const user = { ...owner.user, access: access(owner.user) };
  const page = (query: string, choice = "") =>
    navigation(user, new URLSearchParams(query), choice);
  for (const query of [
    "",
    "view=login",
    "view=cases&workspace=ndi",
    "view=roles&workspace=nsc-global",
    "view=models",
    "assessment=123",
    "view=accounts",
  ]) {
    assert.equal(page(query).view, "choose");
    assert.equal(page(query).space, undefined);
  }
  assert.equal(page("", "ndi").view, "choose");
  assert.equal(page("view=cases&workspace=nsc-global", "ndi").view, "choose");
  assert.equal(page("view=global", "ndi").view, "global");
  assert.equal(page("view=accounts", "global").view, "accounts");
  assert.equal(page("view=global-roles", "global").space, undefined);
  assert.equal(
    page("view=roles&workspace=nsc-global", nsc).space?.name,
    "NSC Global",
  );
  assert.equal(page("view=new&workspace=nsc-global", nsc).view, "cases");
  assert.equal(page("view=legacy&workspace=ndi", "ndi").view, "legacy");
  assert.equal(page("view=models&workspace=nsc-global", nsc).view, "models");
  assert.equal(page("caseLink=abc").standalone, true);
  assert.equal(page("share=abc").view, "choose");
  assert.equal(page("share=abc", "ndi").view, "shared");
  assert.equal(page("caseLink=abc").view, "choose");
  assert.equal(page("caseLink=abc&workspace=nsc-global", nsc).view, "cases");
  assert.equal(
    page("view=clients&workspace=invalid", "invalid").view,
    "choose",
  );
  const one = {
    ...user,
    access: { ndiAdmin: true, workspaces: user.access.workspaces.slice(0, 1) },
  };
  assert.equal(navigation(one, new URLSearchParams()).view, "choose");
  const client = {
    ...viewer.user,
    access: {
      ndiAdmin: false,
      workspaces: [{ id: nsc, name: "NSC", active: true, manage: false }],
    },
  };
  assert.equal(navigation(client, new URLSearchParams()).space?.id, nsc);
  assert.equal(
    navigation(client, new URLSearchParams("view=models&workspace=" + nsc))
      .view,
    "unavailable",
  );
  assert.equal(
    navigation(client, new URLSearchParams("view=accounts")).view,
    "unavailable",
  );
});

test("global roles are separate from administration of NDI as a local workspace", async () => {
  const local = login("local-manager@example.com");
  const grant = {
    action: "grant",
    role: "client-admin",
    email: local.user.email,
    client: "",
  };
  await post(owner, "ndi", grant);
  assert.deepEqual(
    access(local.user).workspaces.map((w) => w.id),
    ["ndi"],
  );
  assert.equal(access(local.user).ndiAdmin, false);
  const localView = await get(local, "ndi");
  const directoryFor = async (suffix: string) =>
    (await (await usersGet(request(owner.cookie, undefined, suffix))).json())
      .users as { id: string }[];
  assert.ok((await directoryFor("")).some((u) => u.id === local.user.id));
  assert.ok(
    !(await directoryFor("?workspace=ndi")).some((u) => u.id === local.user.id),
  );
  assert.equal(
    (await usersGet(request(owner.cookie, undefined, "?workspace=" + nsc)))
      .status,
    403,
  );
  assert.ok(
    localView.members.some(
      (m: { email: string }) => m.email === local.user.email,
    ),
  );
  assert.ok(!JSON.stringify(localView.members).includes("ndi-admin"));
  assert.ok(!JSON.stringify(localView.audit).includes("ndi-admin"));
  await get(local, nsc, "", 403);
  await post(local, "ndi", { action: "createWorkspace", name: "Global" }, 403);
  await post(local, "ndi", { ...grant, role: "ndi-admin" }, 403);
  await post(owner, nsc, { ...grant, role: "ndi-admin" }, 403);
  const global = (who: typeof owner) =>
    GET(request(who.cookie, undefined, "?global=roles"));
  assert.equal((await global(local)).status, 403);
  const directory = await (await global(owner)).json();
  assert.deepEqual(Object.keys(directory).sort(), ["audit", "members"]);
  assert.equal(directory.members[0].protected, true);
  assert.ok(
    directory.members.every((m: { role: string }) => m.role === "ndi-admin"),
  );
  await post(owner, "ndi", { ...grant, action: "revoke" });
});

test("workspace models are shared only with current managers of that workspace", async () => {
  const local = login("model-manager@example.com");
  const grant = {
    action: "grant",
    role: "client-admin",
    email: local.user.email,
    client: "",
  };
  await post(owner, nsc, grant);
  const req = (who: typeof owner, ws: string, body?: object) =>
    request(who.cookie, body, ws ? "?workspace=" + ws : "");
  const tool = starter();
  assert.equal(tool.kind, "formula");
  const review = { definition: tool.data, questions: [], suggestions: [] };
  const original = createDraft(owner.user, "private", review);
  const ndiModel = createDraft(modelUser(req(owner, "ndi")), "ndi", review);
  const nscModel = createDraft(modelUser(req(owner, nsc)), "nsc", review);
  const ids = async (who: typeof owner, ws: string) => {
    const res = await modelList(req(who, ws));
    assert.equal(res.status, 200);
    return (await res.json()).models.map((m: { id: string }) => m.id).sort();
  };
  assert.deepEqual(await ids(owner, ""), [original.id]);
  assert.deepEqual(await ids(owner, "ndi"), [original.id, ndiModel.id].sort());
  assert.deepEqual(await ids(owner, nsc), [nscModel.id]);
  assert.deepEqual(await ids(local, nsc), [nscModel.id]);
  assert.deepEqual(await ids(local, ""), []);
  const approval = {
    action: "approve",
    id: nscModel.id,
    version: 1,
    definition: tool.data,
    answers: [],
    feedback: "",
  };
  assert.equal((await modelPatch(req(owner, "ndi", approval))).status, 404);
  assert.equal((await modelPatch(req(owner, "", approval))).status, 404);
  assert.equal((await modelPatch(req(local, nsc, approval))).status, 200);
  assert.equal((await modelList(req(viewer, "ndi"))).status, 403);
  assert.equal((await modelList(req(local, "ndi"))).status, 403);
  const approved = await (
    await modelList(
      request(owner.cookie, undefined, "?workspace=" + nsc + "&approved"),
    )
  ).json();
  assert.equal(approved.models[0].id, nscModel.id);
  assert.throws(() =>
    verifySnapshot(approved.models[0], undefined, owner.user),
  );
  const localApproved = await (
    await modelPatch(req(owner, "ndi", { ...approval, id: ndiModel.id }))
  ).json();
  verifySnapshot(localApproved.model.active, undefined, owner.user);
  await post(owner, nsc, { ...grant, action: "revoke" });
  assert.equal((await modelList(req(local, nsc))).status, 403);
  assert.equal((await modelPatch(req(local, nsc, approval))).status, 403);
  assert.equal((await modelReview(req(local, nsc, {}))).status, 403);
});

test("upgrade preserves old workspace roles, private models and active tools on repeated setup", () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(`CREATE TABLE business_models (id TEXT PRIMARY KEY, updated_at TEXT);
      INSERT INTO business_models VALUES('prior','2026');
      CREATE TABLE workspaces(id TEXT PRIMARY KEY,name TEXT,active INTEGER DEFAULT 1,revision INTEGER DEFAULT 1,tool TEXT);
      INSERT INTO workspaces(id,name,tool) VALUES('ndi','NDI','previous');
      CREATE TABLE workspace_roles(workspace TEXT,email TEXT,client TEXT,role TEXT CHECK(role!='client-admin' OR workspace!='ndi'),PRIMARY KEY(workspace,email,client));
      CREATE INDEX memberships_by_email ON workspace_roles(email);
      INSERT INTO workspace_roles VALUES('ndi','prior@example.org','','ndi-admin');`);
    setupWorkspaces(db);
    db.exec(
      "INSERT INTO workspace_roles VALUES('ndi','prior@example.org','','client-admin')",
    );
    setupWorkspaces(db);
    assert.equal(
      db.prepare("SELECT COUNT(*) AS n FROM workspace_roles").get()?.n,
      2,
    );
    assert.equal(
      db.prepare("SELECT workspace FROM business_models WHERE id='prior'").get()
        ?.workspace,
      null,
    );
    assert.equal(
      db.prepare("SELECT tool FROM workspaces WHERE id='ndi'").get()?.tool,
      "previous",
    );
    assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
  } finally {
    db.close();
  }
});
