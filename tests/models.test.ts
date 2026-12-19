import { test, after, before } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import path from "node:path";
import { tmpdir } from "node:os";
import Anthropic from "@anthropic-ai/sdk";
import { database } from "../src/lib/portal/db";
import { newSession, PortalError } from "../src/lib/portal/security";
import { getAssessment, saveAssessment } from "../src/lib/portal/assessments";
import { DEFAULT_PARAMETERS } from "../src/data/model";
import { seedFunctionAssumptions } from "../src/lib/calc";
import {
  evaluateModel,
  setValues,
  type Review,
} from "../src/lib/models/definition";
import {
  changeModel,
  createDraft,
  getModel,
  listModels,
  replaceDraft,
  verifySnapshot,
} from "../src/lib/models/store";
import {
  prepareSource,
  reviewModel,
  prepareRevision,
} from "../src/lib/models/review";
import { GET, PATCH } from "../src/app/api/models/route";
import { POST } from "../src/app/api/models/review/route";

const root = mkdtempSync(path.join(tmpdir(), "oia-models-"));
const client = {
  id: "customer",
  name: "Customer",
  role: "client" as const,
  email: "customer@example.com",
  active: true,
};
const analyst = {
  ...client,
  id: "staff",
  role: "analyst" as const,
  email: "staff@example.com",
};
const review: Review = {
  definition: {
    name: "Service model",
    description: "Annual net savings",
    parameters: [
      { key: "hours", label: "Hours", unit: "hours", value: 10 },
      { key: "rate", label: "Rate", unit: "EUR", value: 20 },
    ],
    outputs: [
      {
        key: "gross",
        label: "Gross benefit",
        unit: "EUR",
        formula: "(hours + 2) * rate",
      },
      {
        key: "net",
        label: "Net benefit",
        unit: "EUR",
        formula: "gross - rate * 2",
      },
    ],
  },
  questions: ["How many hours?"],
  suggestions: ["Confirm the hourly rate."],
};
const { definition } = review;
const approval = {
  action: "approve" as const,
  definition,
  answers: [""],
  feedback: "",
};
before(() => {
  process.env.PORTAL_DATA_DIR = root;
  for (const u of [client, analyst])
    database()
      .prepare("INSERT INTO users(id,email,name,role) VALUES(?,?,?,?)")
      .run(u.id, u.email, u.name, u.role);
});
after(() => {
  database().close();
  rmSync(root, { recursive: true, force: true });
});

test("arithmetic supports prior results, precedence and explicit zero and rejects invalid expressions", () => {
  assert.deepEqual(
    evaluateModel(definition).map((o) => o.value),
    [240, 200],
  );
  assert.equal(evaluateModel(setValues(definition, [0, 20]))[1].value, 0);
  for (const formula of [
    "a.b()",
    "net+1",
    "rate / (hours - 10)",
    "gross ; 1",
    "1.2.3",
    "((hours)",
    "process.exit()",
    "2 ** 2",
    "constructor",
  ]) {
    assert.throws(() =>
      evaluateModel({
        ...definition,
        outputs: [{ ...definition.outputs[0], formula }],
      }),
    );
  }
  assert.throws(
    () =>
      evaluateModel({
        ...definition,
        parameters: [...definition.parameters, definition.parameters[0]],
      }),
    /unique/,
  );
});

test("only the owner can approve and revise. A stale AI reply cannot overwrite later changes", () => {
  const m = createDraft(client, "Example", review);
  assert.equal(m.active, null);
  assert.throws(() =>
    verifySnapshot({ id: m.id, revision: 1, definition }, undefined, client),
  );
  assert.throws(() => getModel(analyst, m.id), PortalError);
  assert.ok(!listModels(analyst).some((row) => row.id === m.id));
  assert.throws(
    () => changeModel(analyst, { ...approval, id: m.id, version: 1 }),
    PortalError,
  );
  assert.throws(
    () =>
      changeModel(client, {
        ...approval,
        id: m.id,
        version: 1,
        answers: ["15"],
      }),
    /Apply/,
  );
  const saved = changeModel(client, {
    ...approval,
    action: "save",
    id: m.id,
    version: 1,
    answers: ["15"],
  });
  assert.ok(prepareRevision(saved.draft!).text.includes("15"));
  const updated = replaceDraft(
    client,
    { ...approval, id: m.id, version: 2 },
    { ...review, definition: setValues(definition, [15, 20]) },
  );
  assert.equal(updated.draft?.definition.parameters[0].value, 15);
  assert.equal(updated.active, null);
  assert.throws(
    () => replaceDraft(client, { ...approval, id: m.id, version: 2 }, review),
    /changed/,
  );
  const approved = changeModel(client, {
    ...approval,
    id: m.id,
    version: 3,
    definition: updated.draft!.definition,
  });
  assert.equal(approved.draft, null);
  assert.equal(approved.active!.revision, 1);
  const live = changeModel(client, {
    action: "parameters",
    id: m.id,
    version: 4,
    values: [0, 20],
  });
  assert.equal(evaluateModel(live.active!.definition)[1].value, 0);
  const draft = changeModel(client, { action: "edit", id: m.id, version: 5 });
  assert.deepEqual(draft.active!.definition, draft.draft!.definition);
  const edit = { ...definition, name: "Updated" };
  const staged = changeModel(client, {
    ...approval,
    action: "save",
    id: m.id,
    version: 6,
    definition: edit,
    answers: [],
  });
  assert.equal(staged.active!.definition.name, definition.name);
  const next = changeModel(client, {
    ...approval,
    id: m.id,
    version: 7,
    definition: edit,
    answers: [],
  });
  assert.equal(next.active!.revision, 2);
  assert.equal(next.active!.definition.name, "Updated");
});

test("reports keep the approved snapshot, reject substituted formulas and isolate personal settings", () => {
  const m = createDraft(analyst, "Example", review);
  const customModel = changeModel(analyst, {
    ...approval,
    id: m.id,
    version: 1,
  }).active!;
  const input = {
    companyName: "Fixture",
    revenueEur: 100000,
    profitEur: 500,
    totalFte: 10,
    avgRevenuePerFte: 10000,
    industryL1: "",
    industrySegment: "",
    avgLoadedCostPerFte: 55000,
    researched: false,
  };
  const data = {
    input,
    assumptions: seedFunctionAssumptions(input),
    parameters: DEFAULT_PARAMETERS,
    customModel,
  };
  const a = saveAssessment(analyst, null, {
    data,
    clientId: client.id,
    status: "shared",
  });
  assert.equal(a.baseline?.customModel?.revision, 1);
  const personal = {
    ...data,
    customModel: {
      ...customModel,
      definition: setValues(definition, [30, 20]),
    },
  };
  saveAssessment(client, a.id, { data: personal, version: 1 });
  assert.deepEqual(
    getAssessment(client, a.id).data.customModel,
    personal.customModel,
  );
  assert.deepEqual(getAssessment(analyst, a.id).data.customModel, customModel);
  const fake = {
    ...customModel,
    definition: {
      ...definition,
      outputs: [{ ...definition.outputs[0], formula: "rate+hours" }],
    },
  };
  assert.throws(
    () =>
      saveAssessment(analyst, a.id, {
        version: 1,
        data: { ...data, customModel: fake },
      }),
    PortalError,
  );
  changeModel(analyst, { action: "edit", id: m.id, version: 2 });
  changeModel(analyst, {
    ...approval,
    id: m.id,
    version: 3,
    answers: [],
    definition: { ...definition, name: "v2" },
  });
  assert.deepEqual(
    saveAssessment(analyst, a.id, { version: 1, data }).data.customModel,
    customModel,
  );
});

test("model routes require a session and check origin on writes", async () => {
  const origin = "http://localhost:3000";
  const cookie = "oia_session=" + newSession(client);
  const req = (method: string, headers: Record<string, string>) =>
    new Request(origin + "/api/models?approved", { method, headers });
  assert.equal((await GET(req("GET", {}))).status, 401);
  const resp = await GET(req("GET", { cookie }));
  assert.equal(resp.status, 200);
  assert.equal(resp.headers.get("cache-control"), "no-store");
  assert.ok((await resp.json()).models.every((m: object) => !("draft" in m)));
  for (const [method, route] of [
    ["PATCH", PATCH],
    ["POST", POST],
  ] as const) {
    assert.equal((await route(req(method, { origin }))).status, 401);
    assert.equal(
      (await route(req(method, { origin: "https://other.invalid", cookie })))
        .status,
      403,
    );
  }
});

test("all four inputs use structured AI output. Web pages must actually be fetched", async () => {
  const url = "https://example.com/model";
  const signal = new AbortController().signal;
  const source = prepareSource({ kind: "link", url });
  assert.throws(() => prepareSource({ kind: "link", url: "http://localhost" }));
  assert.throws(() =>
    prepareSource({ kind: "link", url: "https://127.0.0.1" }),
  );
  assert.throws(() =>
    prepareSource({ kind: "file", file: { name: "bad.pdf", data: "YWJj" } }),
  );
  const file = prepareSource({
    kind: "file",
    file: {
      name: "test.csv",
      data: Buffer.from("hours,10").toString("base64"),
    },
  });
  assert.equal(file.files![0].text, "hours,10");
  const brief = prepareSource({
    kind: "create",
    product: "Service",
    clients: "Acme",
    goal: "Savings",
    details: "",
  });
  assert.match(brief.text, /Acme/);
  let fetched = false;
  const ai = new Anthropic({
    apiKey: "test",
    maxRetries: 0,
    fetch: async (_url, init) => {
      const request = JSON.parse(String(init?.body));
      assert.equal(request.output_config.format.type, "json_schema");
      if (request.tools)
        assert.deepEqual(request.tools[0].allowed_domains, ["example.com"]);
      return Response.json({
        type: "message",
        role: "assistant",
        stop_reason: "end_turn",
        content: [
          ...(fetched
            ? [
                {
                  type: "web_fetch_tool_result",
                  content: { type: "web_fetch_result", url },
                },
              ]
            : []),
          { type: "text", text: JSON.stringify(review) },
        ],
      });
    },
  });
  for (const input of [
    brief,
    file,
    prepareSource({ kind: "example", example: "Service model" }),
  ])
    assert.deepEqual(await reviewModel(input, signal, ai), review);
  await assert.rejects(reviewModel(source, signal, ai), /verified/);
  fetched = true;
  assert.deepEqual(await reviewModel(source, signal, ai), review);
});
