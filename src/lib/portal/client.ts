export async function portalFetch<T>(
  url: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  const response = await fetch(url, {
    method,
    cache: "no-store",
    ...(body !== undefined
      ? {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {}),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Request failed.");
  return data as T;
}
export async function downloadAssessment(
  id: string,
  original = false,
  shareToken?: string,
  data?: unknown,
  format: "pdf" | "xlsx" = "pdf",
) {
  const response = await fetch(
    shareToken
      ? `/api/shared/${shareToken}/${format}`
      : `/api/assessments/${id}/${format}${original ? "?version=original" : ""}`,
    shareToken
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ original, data }),
        }
      : { method: "POST" },
  );
  if (!response.ok) {
    const data = await response.json();
    throw new Error(data.error || "Report download failed.");
  }
  return saveDownload(
    response,
    `${original ? "Original-assessment" : "Assessment"}.${format}`,
    original ? "Original - " : "",
  );
}

export async function downloadBusinessCaseModel() {
  const response = await fetch("/api/admin/business-case-model", { method: "POST" });
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new Error(data?.error || "Model download failed. Please try again.");
  }
  return saveDownload(response, "NDI Business Case Model.xlsx");
}

async function saveDownload(response: Response, fallback: string, prefix = "") {
  const url = URL.createObjectURL(await response.blob());
  const a = document.createElement("a");
  a.href = url;
  const disposition = response.headers.get("Content-Disposition");
  const filename = disposition?.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
  a.download = filename
    ? prefix + decodeURIComponent(filename)
    : fallback;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
