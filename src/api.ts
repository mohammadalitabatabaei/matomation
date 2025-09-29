// src/api.ts
const DEFAULT_API =
  (import.meta as any).env?.VITE_API_BASE ||
  "http://localhost:8787/api/v1";

console.log("API:", DEFAULT_API);

async function http(url: string, init?: RequestInit) {
  const res = await fetch(url, {
    headers: { "Content-Type": "application/json" },
    ...(init || {}),
  });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
  return res.json();
}

export async function health() {
  return http(`${DEFAULT_API}/health`);
}

export async function listSegments() {
  return http(`${DEFAULT_API}/segments`);
}

export async function listTemplates() {
  return http(`${DEFAULT_API}/templates`);
}

export async function getJourney(id: string) {
  return http(`${DEFAULT_API}/journeys/${id}`);
}

export async function getJourneyState(id: string) {
  return http(`${DEFAULT_API}/journeys/${id}/state`);
}

export async function listJourneyLogs(id: string, limit = 50) {
  return http(`${DEFAULT_API}/journeys/${id}/logs?limit=${limit}`);
}

export async function saveJourney(payload: {
  id: string;
  name: string;
  nodes: any[];
  edges: any[];
}) {
  return http(`${DEFAULT_API}/journeys/${payload.id}/save`, {
    method: "POST",
    body: JSON.stringify({
      name: payload.name,
      nodes: payload.nodes,
      edges: payload.edges,
    }),
  });
}

export async function triggerJourney(id: string) {
  return http(`${DEFAULT_API}/journeys/${id}/trigger`, { method: "POST" });
}
