"use client";
import { useState, type FormEvent } from "react";
import { useUnsaved } from "./ModelFields";

const example =
  "We sell a support automation service to online retailers. They handle 12,000 tickets per month. Each ticket takes 6 minutes at €30 per hour. We expect 40% of tickets to be automated. Our platform costs €5,000 per month plus €12,000 setup. Show hours saved, monthly savings after fees and first-year net savings.";

// Extract visible cell text and formulas locally. Never send the binary workbook
// to the server or execute formulas, macros, links or external data connections.
async function attachment(file: File) {
  if (!file.size || file.size > 5 * 1024 * 1024)
    throw new Error("Choose a non-empty file up to 5 MB.");
  if (/\.xlsx$/i.test(file.name)) {
    const { default: ExcelJS } = await import("exceljs");
    const workbook = new ExcelJS.Workbook();
    try {
      await workbook.xlsx.load(await file.arrayBuffer());
    } catch {
      throw new Error(
        "Open an unprotected XLSX workbook or export the model as CSV.",
      );
    }
    let cells = "";
    let hasValue = false;
    for (const sheet of workbook.worksheets) {
      if (sheet.state !== "visible") continue;
      cells += "\nSheet " + sheet.name + "\n";
      sheet.eachRow((row) => {
        if (row.hidden) return;
        row.eachCell((cell) => {
          if (
            (cell.isMerged && cell.master !== cell) ||
            sheet.getColumn(Number(cell.col)).hidden
          )
            return;
          if (cell.formula || cell.text.trim()) hasValue = true;
          cells +=
            cell.address +
            " " +
            (cell.formula ? "=" + cell.formula + " → " : "") +
            cell.text +
            (cell.numFmt && cell.numFmt !== "General"
              ? " [format " + cell.numFmt + "]"
              : "") +
            "\n";
          if (cells.length > 60000)
            throw new Error(
              "The visible workbook exceeds 60,000 characters. Upload a smaller extract or a PDF.",
            );
        });
      });
    }
    if (!hasValue) throw new Error("No visible model cells found.");
    file = new File([cells], file.name + ".txt", { type: "text/plain" });
  }
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = () => reject(new Error("Cannot read the file."));
    reader.readAsDataURL(file);
  });
  return { name: file.name, data };
}

export default function ModelIntake({
  create,
  busy,
  submit,
  workspace,
}: {
  create: boolean;
  workspace?: string;
  busy: boolean;
  submit: (body: unknown) => Promise<void>;
}) {
  const [mode, setMode] = useState<"file" | "link" | "example">("file");
  const [exampleText, setExampleText] = useState("");
  const [error, setError] = useState("");
  const [reading, setReading] = useState(false);
  const [dirty, setDirty] = useState(false);
  useUnsaved(dirty || busy || reading);
  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    const data = new FormData(e.currentTarget);
    setReading(true);
    try {
      const body = create
        ? {
            kind: "create",
            product: data.get("product"),
            clients: data.get("clients"),
            goal: data.get("goal"),
            details: data.get("details"),
          }
        : mode === "file"
          ? { kind: mode, file: await attachment(data.get("file") as File) }
          : mode === "link"
            ? { kind: mode, url: data.get("url") }
            : { kind: mode, example: exampleText };
      await submit(body);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setReading(false);
    }
  }
  return (
    <form
      className="max-w-3xl space-y-5"
      onChange={() => setDirty(true)}
      onSubmit={send}
    >
      <div>
        <h1 className="text-2xl font-semibold">
          {create ? "Create new model" : "Upload an initial model"}
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          {create
            ? "Describe what you sell and who benefits. AI will draft a calculator you can test."
            : "Provide one source. AI will identify assumptions, propose formulas and ask about any gaps."}
        </p>
      </div>
      <fieldset
        disabled={busy || reading}
        className="min-w-0 space-y-5 rounded-xl border border-slate-200 bg-white p-5 sm:p-7"
      >
        {create ? (
          <>
            {[
              [
                "product",
                "What product or service do you offer?",
                "What does it do, and how do you charge for it?",
              ],
              [
                "clients",
                "Who are your clients?",
                "Describe a typical buyer, industry, scale and current process.",
              ],
              [
                "goal",
                "What should clients be able to measure?",
                "For example, cost per order, time saved or break-even volume.",
              ],
              [
                "details",
                "Which figures do you know? (optional)",
                "Include prices, volumes, costs, currency and time periods. AI will flag any estimates.",
              ],
            ].map(([key, title, placeholder]) => (
              <label key={key} className="portal-label">
                {title}
                <textarea
                  name={key}
                  className="portal-input"
                  rows={3}
                  maxLength={key === "details" ? 5000 : 3000}
                  placeholder={placeholder}
                  required={key !== "details"}
                />
              </label>
            ))}
          </>
        ) : (
          <>
            <div className="flex flex-wrap gap-2">
              {(["file", "link", "example"] as const).map((key) => (
                <button
                  type="button"
                  className={
                    mode === key ? "portal-primary" : "portal-secondary"
                  }
                  key={key}
                  aria-pressed={mode === key}
                  onClick={() => {
                    setMode(key);
                    setError("");
                  }}
                >
                  {{ file: "File", link: "Web link", example: "Example" }[key]}
                </button>
              ))}
            </div>
            <div
              hidden={mode !== "file"}
              className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-5"
            >
              <label className="portal-label">
                Select a model file
                <input
                  type="file"
                  className="portal-input file:mr-3 file:cursor-pointer file:font-semibold file:text-blue-700"
                  name="file"
                  required={mode === "file"}
                  accept=".xlsx,.csv,.tsv,.pdf,.txt,.md,.json,.png,.jpg,.jpeg,.webp"
                />
              </label>
              <p className="mt-3 text-xs leading-5 text-slate-500">
                Excel (.xlsx), CSV, TSV, PDF, TXT, Markdown, JSON or an image up
                to 5 MB. Text and visible Excel cells are limited to 60,000
                characters.
              </p>
            </div>
            <div hidden={mode !== "link"}>
              <label className="portal-label">
                Public model URL
                <input
                  type="url"
                  name="url"
                  required={mode === "link"}
                  disabled={mode !== "link"}
                  maxLength={2000}
                  placeholder="https://example.com/pricing"
                  className="portal-input"
                />
              </label>
              <p className="mt-2 text-xs text-slate-500">
                Use an HTTPS page that opens without a login. Leave private
                links and access tokens out.
              </p>
            </div>
            <div hidden={mode !== "example"}>
              <label className="portal-label">
                Paste a worked example or explain the calculation
                <textarea
                  className="portal-input"
                  rows={7}
                  maxLength={20000}
                  value={exampleText}
                  required={mode === "example"}
                  onChange={(e) => setExampleText(e.target.value)}
                />
              </label>
              <button
                type="button"
                className="mt-2 cursor-pointer text-sm font-medium text-blue-700 underline"
                onClick={() => {
                  setExampleText(example);
                  setDirty(true);
                }}
              >
                Use a sample support automation case
              </button>
            </div>
          </>
        )}
        <p className="text-xs leading-5 text-slate-500">
          The AI provider receives the source for review. Only submit material
          you can share.{" "}
          {workspace
            ? "Administrators of " +
              workspace +
              " can view and edit this draft."
            : "Your draft stays private until you add an approved copy to an assessment."}
        </p>
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
        <button type="submit" className="portal-primary">
          {busy
            ? "Reviewing model…"
            : reading
              ? "Reading source…"
              : create
                ? "Generate model for review"
                : "Review with AI"}
        </button>
      </fieldset>
    </form>
  );
}
