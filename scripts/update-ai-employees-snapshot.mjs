// Refreshes src/data/ai-employees-snapshot.json — the copy of NDI's AI Employees catalogue the app
// falls back to when it can't reach the live API (no AI_EMPLOYEES_API_TOKEN, or the API is down).
//
// Usage (PowerShell):  $env:AI_EMPLOYEES_API_TOKEN = '<token>'; npm run ai-employees:snapshot
// Usage (bash):        AI_EMPLOYEES_API_TOKEN=<token> npm run ai-employees:snapshot
//
// Only public fields are written, and AI Employees still marked "Concept" (not built yet) are left
// out — the API's internal data must never end up in the repo or the browser.
import { writeFile } from 'node:fs/promises';

const API_URL = 'https://ndi-employee-master-production.up.railway.app/api/ai-employees?details=1';
const OUT_FILE = new URL('../src/data/ai-employees-snapshot.json', import.meta.url);

const token = process.env.AI_EMPLOYEES_API_TOKEN;
if (!token) {
  console.error('Set AI_EMPLOYEES_API_TOKEN first (see .env.local.example).');
  process.exit(1);
}

const res = await fetch(API_URL, { headers: { Authorization: `Bearer ${token}` } });
if (!res.ok) {
  console.error(`AI Employees API answered ${res.status}: ${(await res.text()).slice(0, 300)}`);
  process.exit(1);
}
const data = await res.json();

// The master gives maturity in details.fields (any category, label "Maturity") with ?details=1.
const maturityOf = (e) => {
  for (const group of Object.values(e?.details?.fields ?? {})) {
    for (const [label, value] of Object.entries(group ?? {})) {
      if (label.trim().toLowerCase() === 'maturity' && typeof value === 'string' && value.trim()) return value.trim();
    }
  }
  return e?.internal?.maturity ?? null;
};
if (data.aiEmployees.length && !data.aiEmployees.some((e) => maturityOf(e))) {
  console.error('No maturity in the response: Concept AI Employees cannot be left out. Nothing written.');
  process.exit(1);
}

const employees = data.aiEmployees
  .filter((e) => String(maturityOf(e) ?? '').toLowerCase() !== 'concept')
  .map((e) => ({
    code: e.code,
    name: e.name,
    category: e.category,
    tagline: e.tagline ?? '',
    videoUrl: e.videoUrl ?? null,
  }));

const snapshot = { catalogVersion: data.version, checkedAt: data.checkedAt ?? null, employees };
await writeFile(OUT_FILE, `${JSON.stringify(snapshot, null, 2)}\n`);
console.log(
  `Wrote ${employees.length} AI Employees (catalogue version ${data.version}; ` +
    `${data.aiEmployees.length - employees.length} concepts left out).`,
);
