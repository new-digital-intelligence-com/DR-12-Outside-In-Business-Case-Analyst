import 'server-only';
import snapshot from '@/data/ai-employees-snapshot.json';
import { AI_EMPLOYEE_MAP, MAX_AI_EMPLOYEES_PER_FUNCTION } from '@/data/aiEmployeeMap';
import type { AiEmployeeLinks, AiEmployeeSummary } from './types';

/*
 * NDI's AI Employees catalogue, read from the AI employee master's API (the system of record) with
 * the secret AI_EMPLOYEES_API_TOKEN — server-side only, so neither the token nor the catalogue's
 * internal fields (maturity, priority, modules, sources) ever reach the browser.
 *
 * It asks for `?details=1`, the only form that carries each AI Employee's maturity: "Concept" ones
 * (not built yet) must never be presented as ready, so a response with no maturity at all is refused.
 *
 * The master announces its next check in `nextCheckAt` and its cadence in `checkEveryMinutes`; this
 * asks shortly after, and sends the last `version` as an ETag so an unchanged catalogue costs an
 * empty 304. Without the token, or while the API can't be reached, it serves the snapshot bundled
 * with the app (npm run ai-employees:snapshot refreshes it).
 */

const API_URL = 'https://ndi-employee-master-production.up.railway.app/api/ai-employees?details=1';
const MINUTE = 60_000;
const DEFAULT_CHECK_EVERY_MS = 60 * MINUTE;
const AFTER_NEXT_CHECK_MS = 5 * MINUTE;
const RETRY_AFTER_ERROR_MS = 15 * MINUTE;
const MAX_WAIT_MS = 2 * 60 * MINUTE;
const REQUEST_TIMEOUT_MS = 5_000;

interface Catalog {
  version: string;
  source: AiEmployeeLinks['source'];
  /** Built AI Employees by code. "Concept" ones (not built yet) are left out. */
  employees: Map<string, AiEmployeeSummary>;
}

interface ApiEmployee {
  code?: unknown;
  name?: unknown;
  category?: unknown;
  tagline?: unknown;
  videoUrl?: unknown;
  /** Master API with ?details=1: fields by category, e.g. { General: { Maturity: 'Proven' } }. */
  details?: { fields?: Record<string, Record<string, unknown> | null> | null } | null;
  /** The bundled snapshot and the former Sales Coach feed. */
  internal?: { maturity?: unknown } | null;
  maturity?: unknown;
}

/** The catalogue this server holds, and when to ask the API next. */
interface CatalogState {
  catalog: Catalog;
  nextFetchAt: number; // epoch ms; 0 = on first use
  checkEveryMs: number;
  coachNextCheckAt: number | null;
  inFlight: Promise<void> | null;
}

// One state per server process, kept on globalThis. Next.js bundles this file once for
// /api/ai-employee-links and again for the print page behind the PDF; plain module variables would
// give each bundle its own copy, and its own call to the API every hour.
const shared = globalThis as unknown as Record<symbol, CatalogState | undefined>;
const state = (shared[Symbol.for('ndi.dr12.aiEmployees')] ??= {
  catalog: fromSnapshot(),
  nextFetchAt: 0,
  checkEveryMs: DEFAULT_CHECK_EVERY_MS,
  coachNextCheckAt: null,
  inFlight: null,
});

// Links resolved from state.catalog. Cheap to build, so each bundle keeps its own.
let resolved: { catalog: Catalog; links: AiEmployeeLinks } | null = null;

/** The NDI AI Employees matching each sub-function, best fit first — public fields only. */
export async function getAiEmployeeLinks(): Promise<AiEmployeeLinks> {
  if (process.env.AI_EMPLOYEES_API_TOKEN && Date.now() >= state.nextFetchAt) {
    state.inFlight ??= refresh().finally(() => {
      state.inFlight = null;
    });
    await state.inFlight;
  }
  const { catalog } = state;
  if (!resolved || resolved.catalog !== catalog) resolved = { catalog, links: resolveLinks(catalog) };
  return resolved.links;
}

async function refresh(): Promise<void> {
  const now = Date.now();
  // Trimmed: a token pasted into a hosting dashboard often carries a stray space or newline.
  const headers: Record<string, string> = { Authorization: `Bearer ${process.env.AI_EMPLOYEES_API_TOKEN?.trim()}` };
  // An empty 304 doesn't say when the API checks next, so the first call asks for the full answer.
  if (state.catalog.source === 'live') headers['If-None-Match'] = `"${state.catalog.version}"`;
  try {
    const res = await fetch(API_URL, { headers, cache: 'no-store', signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });

    if (res.status === 304) {
      scheduleNextFetch(now); // nothing changed since our version
      return;
    }

    if (!res.ok) {
      const badKey = res.status === 401 || res.status === 403;
      const retryAfterMs = Number(res.headers.get('retry-after')) * 1000; // 503 "not ready" sends one
      state.nextFetchAt =
        now +
        (badKey
          ? 60 * MINUTE
          : retryAfterMs > 0
            ? Math.min(Math.max(retryAfterMs, MINUTE), 60 * MINUTE)
            : RETRY_AFTER_ERROR_MS);
      console.warn(
        `AI Employees API answered ${res.status}${badKey ? ' (check AI_EMPLOYEES_API_TOKEN)' : ''}; ` +
          `keeping the ${state.catalog.source} catalogue.`,
      );
      return;
    }

    const data = (await res.json()) as {
      version?: unknown;
      nextCheckAt?: unknown;
      checkEveryMinutes?: unknown;
      aiEmployees?: unknown;
    };
    if (typeof data.version !== 'string' || !Array.isArray(data.aiEmployees)) {
      throw new Error('unexpected response shape');
    }
    if (data.aiEmployees.length > 0 && !data.aiEmployees.some((e) => maturityOf(e as ApiEmployee) !== null)) {
      throw new Error('no maturity in the response (needs ?details=1), so Concept AI Employees cannot be told apart');
    }

    if (data.version !== state.catalog.version || state.catalog.source !== 'live') {
      state.catalog = { version: data.version, source: 'live', employees: publicEmployees(data.aiEmployees) };
    }
    if (typeof data.checkEveryMinutes === 'number' && data.checkEveryMinutes >= 5) {
      state.checkEveryMs = data.checkEveryMinutes * MINUTE;
    }
    const announced = typeof data.nextCheckAt === 'string' ? Date.parse(data.nextCheckAt) : NaN;
    state.coachNextCheckAt = Number.isFinite(announced) ? announced : null;
    scheduleNextFetch(now);
  } catch (err) {
    state.nextFetchAt = now + RETRY_AFTER_ERROR_MS;
    console.warn(
      `AI Employees API unreachable (${err instanceof Error ? err.message : String(err)}); ` +
        `keeping the ${state.catalog.source} catalogue.`,
    );
  }
}

/**
 * About 5 minutes after the API's announced next check. Once that moment has passed (always the case
 * after a 304, which carries no schedule), the next slot on the API's cadence.
 */
function scheduleNextFetch(now: number) {
  const { checkEveryMs, coachNextCheckAt } = state;
  let next = now + checkEveryMs;
  if (coachNextCheckAt !== null) {
    next = coachNextCheckAt + AFTER_NEXT_CHECK_MS;
    if (next <= now) next += (Math.floor((now - next) / checkEveryMs) + 1) * checkEveryMs;
  }
  state.nextFetchAt = Math.min(Math.max(next, now + MINUTE), now + MAX_WAIT_MS);
}

function publicEmployees(list: unknown[]): Map<string, AiEmployeeSummary> {
  const employees = new Map<string, AiEmployeeSummary>();
  for (const item of list) {
    const e = item as ApiEmployee | null;
    if (!e || typeof e.code !== 'string' || typeof e.name !== 'string') continue;
    if (maturityOf(e)?.toLowerCase() === 'concept') continue; // not built yet: never present it as ready
    employees.set(e.code, {
      code: e.code,
      name: e.name,
      category: typeof e.category === 'string' ? e.category : '',
      tagline: typeof e.tagline === 'string' ? e.tagline : '',
      videoUrl: httpUrl(e.videoUrl),
    });
  }
  return employees;
}

/** "Proven", "Concept", …: from the master's details.fields (any category, label "Maturity"), else the older shapes. */
function maturityOf(e: ApiEmployee | null): string | null {
  for (const group of Object.values(e?.details?.fields ?? {})) {
    for (const [label, value] of Object.entries(group ?? {})) {
      if (label.trim().toLowerCase() === 'maturity' && typeof value === 'string' && value.trim()) return value.trim();
    }
  }
  const legacy = e?.internal?.maturity ?? e?.maturity;
  return typeof legacy === 'string' && legacy.trim() ? legacy.trim() : null;
}

function fromSnapshot(): Catalog {
  return { version: snapshot.catalogVersion, source: 'snapshot', employees: publicEmployees(snapshot.employees) };
}

/** Only plain web links make it into an href. */
function httpUrl(value: unknown): string | null {
  return typeof value === 'string' && /^https?:\/\//i.test(value) ? value : null;
}

function resolveLinks(c: Catalog): AiEmployeeLinks {
  const byFunction: Record<string, AiEmployeeSummary[]> = {};
  for (const [l2Code, codes] of Object.entries(AI_EMPLOYEE_MAP)) {
    byFunction[l2Code] = codes
      .map((code) => c.employees.get(code))
      .filter((e): e is AiEmployeeSummary => e !== undefined)
      .slice(0, MAX_AI_EMPLOYEES_PER_FUNCTION);
  }
  return { catalogVersion: c.version, source: c.source, byFunction };
}
