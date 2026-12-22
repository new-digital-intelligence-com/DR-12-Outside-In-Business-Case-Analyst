import { z } from "zod";

// Port of the reviewed NSC Field Service calculator. The imported file is never executed.
export const scenarios = ["Conservative", "Base case", "Upside"] as const;
const windows = z.enum(["8×5", "10×5", "12×6", "24×7", "Custom"]);
const text = z.string().max(100);
const notes = z.string().max(1200);
const amount = z.number().min(0).max(1e12);
const pct = z.number().min(0).max(100);
const tickets = z.int().min(0).max(1e8);
const hours = z.number().min(0).max(8760);
const teamSchema = z.strictObject({
  name: text.trim().min(1),
  scope: z.enum([
    "Workplace IT",
    "Data centre IT",
    "Network & telecoms",
    "Facilities management",
    "Other on-site equipment",
    "Other IT services",
  ]),
  region: text,
  equipment: text,
  sites: z.int().min(1).max(1e6),
  field: amount.max(1e6),
  ops: amount.max(1e6),
  fix: tickets,
  imac: tickets,
  projects: tickets,
  basis: z.enum(["Cost build-up", "Annual total"]),
  total: amount,
  fe: amount,
  bo: amount,
  parts: amount,
  other: amount,
  fp: pct,
  op: pct,
  pp: pct,
  util: pct.min(1),
  target: pct.min(1),
  rate: amount,
  move: amount,
  job: amount,
  fixed: amount,
  extra: amount,
  window: windows,
  future: windows,
  formal: pct,
  formal2: pct,
  response: hours.min(0.01),
  response2: hours.min(0.01),
  att: pct,
  att2: pct,
  first: pct,
  first2: pct,
  impacted: pct,
  mttr: hours,
  mttr2: hours,
  hour: amount,
  notes,
});
export const choices = {
  scope: teamSchema.shape.scope.options,
  basis: teamSchema.shape.basis.options,
  window: windows.options,
  future: windows.options,
  mode: ["Efficiency estimate", "Rate card"] as const,
};
export const fieldSchema = z
  .strictObject({
    client: text.trim().min(1),
    example: z.boolean(),
    scenario: z.int().min(0).max(2),
    mode: z.enum(choices.mode),
    teams: z.array(teamSchema).min(1).max(50),
    scale: pct,
    ai: pct,
    assist: pct,
    adjust: z.number().min(-100).max(200),
    strand: pct,
    gov: amount,
    transition: amount,
    delay: z.int().min(0).max(120),
    years: z.int().min(1).max(10),
    disc: pct,
    growth: z.number().min(-50).max(100),
    infl: z.number().min(-20).max(100),
    index: z.number().min(-20).max(100),
    stress: pct,
    risk: pct,
    realise: pct,
    context: notes,
  })
  .superRefine((d, ctx) => {
    const error = (message: string) =>
      ctx.addIssue({ code: "custom", message });
    if (d.delay >= d.years * 12)
      error("Cutover must fall within the forecast term.");
    for (const t of d.teams) {
      if (t.fix + t.imac + t.projects <= 0)
        error(t.name + " needs a positive annual workload.");
      if (
        t.basis === "Annual total"
          ? t.total <= 0 || t.fp + t.op + t.pp > 100.0000001
          : t.field * t.fe + t.ops * t.bo + t.parts + t.other <= 0
      )
        error(
          t.name +
            " needs a positive baseline and cost shares of at most 100%.",
        );
      if (
        d.mode === "Rate card" &&
        t.fix * t.rate + t.imac * t.move + t.projects * t.job + t.fixed <= 0
      )
        error(t.name + " needs a rate or fixed fee.");
    }
  });
export type FieldData = z.infer<typeof fieldSchema>;
export type Team = FieldData["teams"][number];

export function fieldResult(d: FieldData, s = d.scenario) {
  const k = s - 1,
    r = 1 + (k * d.realise) / 100,
    unit = 1 - (k * d.stress) / 100,
    start = d.transition * (1 - (k * d.risk) / 100);
  const rows = d.teams.map((t) => {
    const n = t.fix + t.imac + t.projects,
      top = t.basis === "Annual total",
      f = top ? (t.total * t.fp) / 100 : t.field * t.fe,
      b = top ? (t.total * t.op) / 100 : t.ops * t.bo,
      p = top ? (t.total * t.pp) / 100 : t.parts,
      o = top ? t.total - f - b - p : t.other,
      c = f + b + p + o;
    const effect = (x: number) => (x > 0 ? Math.min(1, x * r) : x);
    const scale = (p + o) * effect(d.scale / 100),
      pool = f * effect(1 - t.util / t.target),
      ai = b * effect(d.ai / 100) + (f - pool) * effect(d.assist / 100),
      gross = scale + pool + ai;
    const quote = t.fix * t.rate + t.imac * t.move + t.projects * t.job;
    const variable =
      d.mode === "Efficiency estimate"
        ? (c - gross) * (1 + d.adjust / 100)
        : quote * unit;
    const fixed = t.fixed,
      ret = (c * d.strand) / 100 + t.extra,
      provider = variable + fixed,
      after = provider + ret;
    const incidents = (t.fix * t.impacted) / 100,
      hrs = incidents * (t.mttr - t.mttr2);
    return {
      ...t,
      n,
      f,
      b,
      p,
      o,
      c,
      scale,
      pool,
      ai,
      gross,
      variable,
      fixedFee: fixed,
      ret,
      provider,
      after,
      diff: c - after,
      hours: hrs,
      value: hrs * t.hour,
      formalGain: (n * (t.formal2 - t.formal)) / 100,
      met: (n * (t.att2 - t.att)) / 100,
      revisit: (t.fix * (t.first2 - t.first)) / 100,
      down: incidents * t.mttr,
      down2: incidents * t.mttr2,
      formalN: (n * t.formal) / 100,
      formalN2: (n * t.formal2) / 100,
      attN: (n * t.att) / 100,
      attN2: (n * t.att2) / 100,
    };
  });
  const sums = [
    "sites",
    "field",
    "ops",
    "n",
    "fix",
    "imac",
    "projects",
    "c",
    "f",
    "b",
    "p",
    "o",
    "scale",
    "pool",
    "ai",
    "gross",
    "variable",
    "fixedFee",
    "ret",
    "provider",
    "hours",
    "value",
    "formalGain",
    "met",
    "revisit",
    "down",
    "down2",
    "formalN",
    "formalN2",
    "attN",
    "attN2",
  ] as const;
  const a = {} as Record<(typeof sums)[number], number>;
  for (const key of sums) a[key] = rows.reduce((v, t) => v + t[key], 0);
  a.ret += d.gov;
  const after = a.provider + a.ret,
    save = a.c - after,
    pct = a.c ? (save / a.c) * 100 : 0,
    adj = a.provider - (a.c - a.gross),
    ceiling = a.n ? (a.c - a.ret - a.fixedFee) / a.n : 0;
  let cum = -start,
    npv = cum,
    pay: number | null = null;
  const series = [cum],
    years = [];
  for (let y = 0; y < d.years; y++) {
    const vol = (1 + d.growth / 100) ** y,
      ci = (1 + d.infl / 100) ** y,
      pi = (1 + d.index / 100) ** y;
    const current = (a.c - a.p) * ci + a.p * ci * vol,
      provider = (a.variable * vol + a.fixedFee) * pi,
      retained = a.ret * ci,
      run = current - provider - retained;
    let flow = 0,
      pv = 0;
    for (let m = 1; m <= 12; m++) {
      const i = y * 12 + m,
        cf = i > d.delay ? run / 12 : 0;
      if (cf > 0 && cum <= 0 && cum + cf >= -1e-7 && pay === null)
        pay = i - 1 - cum / cf;
      cum += cf;
      if (cum < -1e-7) pay = null;
      pv += cf / (1 + d.disc / 100) ** (i / 12);
      flow += cf;
      series.push(cum);
    }
    npv += pv;
    years.push({ y: y + 1, current, cost: current - flow, flow, cum, pv });
  }
  return {
    ...a,
    rows,
    s,
    start,
    unit,
    r,
    after,
    save,
    pct,
    adj,
    ceiling,
    cum,
    npv,
    pay,
    series,
    years,
    y1: years[0].cum,
    roi: start ? (cum / start) * 100 : null,
  };
}
