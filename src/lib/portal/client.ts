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
) {
  const response = await fetch(
    shareToken
      ? `/api/shared/${shareToken}/pdf`
      : `/api/assessments/${id}/pdf${original ? "?version=original" : ""}`,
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
  const url = URL.createObjectURL(await response.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = original ? "Original-assessment.pdf" : "Assessment.pdf";
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
