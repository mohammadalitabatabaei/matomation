// src/lib/api.ts
/* eslint-disable no-console */

export const API_BASE = (() => {
  const base = import.meta.env.VITE_API_URL?.trim() || "/api";
  const ver  = import.meta.env.VITE_API_VERSION?.trim() || "v1";
  // اطمینان از اسلش‌ها
  const norm = (s: string) => s.replace(/\/+$/, "");
  const left = (s: string) => (s.startsWith("/") ? s : `/${s}`);
  const full = `${norm(base)}${left(ver)}`;
  if (typeof window !== "undefined") {
    console.log("API:", full);
  }
  return full;
})();

// Helper
type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

async function httpRequest<T>(
  path: string,
  method: HttpMethod = "GET",
  body?: unknown,
  signal?: AbortSignal
): Promise<T> {
  const url =
    path.startsWith("http") ? path : `${API_BASE}${path.startsWith("/") ? "" : "/"}${path}`;

  const headers: Record<string, string> = {};
if (body !== undefined) headers["Content-Type"] = "application/json";

const res = await fetch(url, {
  method,
  headers,
  body: body === undefined ? undefined : JSON.stringify(body),
  signal,
});


  // برای دیباگ، وضعیت‌ها را لاگ کن
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    const msg = `HTTP ${res.status} ${res.statusText} :: Route ${method}:${new URL(url, location.origin).pathname}`;
    console.error(msg, text || "");
    throw new Error(msg);
  }

  // some endpoints may return empty
  const ct = res.headers.get("content-type") || "";
  if (ct.includes("application/json")) {
    return (await res.json()) as T;
  }
  // @ts-expect-error
  return (await res.text()) as T;
}

/** ===== API FNS ===== */

// util: تشخیص 404 از متن خطا
function is404(err: unknown) {
  return String((err as any)?.message || "").includes("404");
}

// util: کلیدهای ذخیره‌سازی لوکال
function lsKey(...parts: string[]) {
  return ["journey", ...parts].join(":");
}


// Health/Ping
export async function health() {
  return httpRequest<{ ok: boolean }>("/health", "GET");
}
// برای سازگاری با کدهای فعلی
export async function ping() {
  return health();
}

// Catalog
export async function listSegments() {
  return httpRequest<any[]>("/segments", "GET");
}
export async function listTemplates() {
  return httpRequest<any[]>("/templates", "GET");
}

// Journey
export async function getJourney(journeyId: string) {
  return httpRequest<any>(`/journeys/${journeyId}`, "GET");
}
export async function getJourneyState(journeyId: string) {
  return httpRequest<any>(`/journeys/${journeyId}/state`, "GET");
}
export async function listJourneyLogs(journeyId: string, limit = 100) {
  const qs = new URLSearchParams({ limit: String(limit) }).toString();
  return httpRequest<any[]>(`/journeys/${journeyId}/logs?${qs}`, "GET");
}
export async function saveVersion(journeyId: string, payload: any) {
  const attempts = [
    () => httpRequest(`/journeys/${journeyId}/versions`, "POST", payload),
    () => httpRequest(`/journeys/${journeyId}/version`, "PUT", payload),
    () => httpRequest(`/journeys/${journeyId}/save`, "POST", payload),
  ];
  
for (const run of attempts) {
    try {
      const res = await run();
      // موفق روی سرور
      return { ok: true, remote: true, res };
    } catch (e) {
      if (!is404(e)) throw e; // خطاهای غیر 404 رو پاس بده بیرون
      // اگر 404 بود برو تلاش بعدی
    }
  }

  // هیچ مسیری روی سرور نبود → لوکال ذخیره کن
  try {
    localStorage.setItem(lsKey(journeyId, "version"), JSON.stringify({
      payload,
      savedAt: Date.now(),
    }));
  } catch {}
  return { ok: true, remote: false }; // به UI بگو محلی ذخیره شد
}

export async function startJourney(id: string, data: any = {}) {
  return httpRequest(`/journeys/${id}/start`, "POST", data);
}
export async function stopJourney(id: string, data: any = {}) {
  return httpRequest(`/journeys/${id}/stop`, "POST", data);
}

export async function updateJourneyMeta(journeyId: string, patch: any) {
  // 1) سعی کن روی سرور
  try {
    const res = await httpRequest(`/journeys/${journeyId}`, "PATCH", patch);
    return { ok: true, remote: true, res };
  } catch (e) {
    if (!is404(e)) throw e;
  }

  try {
    const res = await httpRequest(`/journeys/${journeyId}`, "POST", patch);
    return { ok: true, remote: true, res };
  } catch (e2) {
    if (!is404(e2)) throw e2;
  }

  // 2) اگر سرور مسیر نداشت، لوکال ذخیره کن
  try {
    const key = lsKey(journeyId, "meta");
    const prev = JSON.parse(localStorage.getItem(key) || "{}");
    const next = { ...prev, ...patch, savedAt: Date.now() };
    localStorage.setItem(key, JSON.stringify(next));
  } catch {}
  return { ok: true, remote: false };
}



// ابزار دیباگ دلخواه
export function debugEnter(label: string, data?: unknown) {
  if (import.meta.env.DEV) {
    console.log(`[debug:${label}]`, data ?? "");
  }
}
