import type {
  JourneyPayload,
  OneTimeCampaignPayload,
  JourneyLiveMetrics,
  CampaignPlanStats,
  CampaignSummary,
  CampaignAnalytics,
  FunnelResult,
  CohortResult,
  StoDecisionResponse,
} from "@pma/contracts";

export type JourneyId = string;

const API_BASE =
  import.meta.env.VITE_API_BASE ?? "http://localhost:3000/api/v1";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      "Content-Type": "application/json",
    },
    ...init,
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(
      `API ${init?.method ?? "GET"} ${path} failed ${res.status}: ${text}`
    );
  }

  if (res.status === 204) {
    return undefined as T;
  }

  return (await res.json()) as T;
}

type FlowNode = {
  id: string;
  type?: string;
  position: { x: number; y: number };
  data?: Record<string, unknown>;
  sourcePosition?: string;
  targetPosition?: string;
};

type FlowEdge = {
  id: string;
  source: string;
  target: string;
  label?: string;
  sourceHandle?: string | null;
  targetHandle?: string | null;
  type?: string;
  animated?: boolean;
};

function mapNodeToApi(node: FlowNode) {
  return {
    id: node.id,
    type: node.type ?? "default",
    cfg: {
      data: node.data ?? {},
      position: node.position,
      sourcePosition: node.sourcePosition,
      targetPosition: node.targetPosition,
    },
  };
}

function mapEdgeToApi(edge: FlowEdge) {
  return {
    from: edge.source,
    to: edge.target,
    cond: {
      label: edge.label,
      sourceHandle: edge.sourceHandle,
      targetHandle: edge.targetHandle,
    },
  };
}

function mapNodeFromApi(node: any): FlowNode {
  const cfg = node?.cfg ?? {};
  return {
    id: node.id,
    type: node.type ?? "default",
    position: cfg.position ?? { x: 0, y: 0 },
    data: cfg.data ?? {},
    sourcePosition: cfg.sourcePosition,
    targetPosition: cfg.targetPosition,
  };
}

function mapEdgeFromApi(edge: any): FlowEdge {
  const cond = edge?.condition ?? edge?.cond ?? {};
  return {
    id: `${edge.fromNodeId ?? edge.from}-${edge.toNodeId ?? edge.to}`,
    source: edge.fromNodeId ?? edge.from,
    target: edge.toNodeId ?? edge.to,
    label: cond.label ?? cond?.label ?? cond?.text,
    sourceHandle: cond.sourceHandle ?? null,
    targetHandle: cond.targetHandle ?? null,
  };
}

export async function health() {
  return request("/health");
}

export async function listSegments() {
  const res = await request<{ data: any[] }>("/segments");
  return res.data;
}

export async function createSegment(payload: {
  name: string;
  definition: string;
  description?: string;
}) {
  return request("/segments", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function listTemplates() {
  const res = await request<{ data: any[] }>("/templates");
  return res.data;
}

export async function listCampaigns() {
  const res = await request<{ data: any[] }>("/campaigns");
  return res.data;
}

export async function createOneTimeCampaign(payload: OneTimeCampaignPayload) {
  return request<{ campaign: any; stats: CampaignPlanStats }>("/campaigns/one-time", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function previewOneTimeCampaign(payload: OneTimeCampaignPayload) {
  const res = await request<{ stats: CampaignPlanStats }>(
    "/campaigns/one-time/preview",
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
  return res.stats;
}

export async function getCampaignSummary(id: string): Promise<CampaignSummary> {
  return request(`/analytics/campaigns/${encodeURIComponent(id)}/summary`);
}

export async function getCampaignSends(id: string, limit = 100) {
  const res = await request<{ data: any[] }>(
    `/campaigns/${encodeURIComponent(id)}/sends?limit=${limit}`
  );
  return res.data;
}

export async function saveJourney(payload: {
  id?: string;
  title: string;
  nodes: FlowNode[];
  edges: FlowEdge[];
}): Promise<{ id: JourneyId }> {
  const body: JourneyPayload = {
    name: payload.title,
    canvas: payload.nodes.map(mapNodeToApi),
    edges: payload.edges.map(mapEdgeToApi),
  };

  const path = payload.id
    ? `/journeys/${encodeURIComponent(payload.id)}`
    : "/journeys";

  const method = payload.id ? "PUT" : "POST";

  const res = await request<any>(path, {
    method,
    body: JSON.stringify(body),
  });

  return { id: res.id ?? payload.id };
}

export async function getJourney(id: JourneyId) {
  const journey = await request<any>(`/journeys/${encodeURIComponent(id)}`);
  const def = journey.definition ?? {};
  return {
    id: journey.id,
    title: journey.name,
    nodes: Array.isArray(def.nodes)
      ? def.nodes.map(mapNodeFromApi)
      : [],
    edges: Array.isArray(def.edges)
      ? def.edges.map(mapEdgeFromApi)
      : [],
  };
}

export async function listJourneys() {
  const res = await request<{ data: any[] }>("/journeys");
  return res.data.map((j) => ({
    id: j.id,
    title: j.name,
    status: j.status,
  }));
}

export async function getJourneyLive(id: JourneyId): Promise<JourneyLiveMetrics> {
  return request(`/journeys/${encodeURIComponent(id)}/live`);
}

export async function listJourneyLogs(id: JourneyId, limit = 100) {
  const res = await request<{ data: any[] }>(
    `/journeys/${encodeURIComponent(id)}/logs?limit=${limit}`
  );
  return res.data.map((log) => ({
    ts: log.createdAt,
    level: log.level,
    message: log.message,
    details: log.details,
  }));
}

export async function triggerJourney(payload: {
  id: JourneyId;
}): Promise<{ ok: true }> {
  return request(`/journeys/${encodeURIComponent(payload.id)}/trigger`, {
    method: "POST",
  });
}

export async function listCampaignAnalytics(): Promise<CampaignAnalytics[]> {
  const res = await request<{ data: CampaignAnalytics[] }>(`/analytics/campaigns`);
  return res.data;
}

export async function runFunnel(payload: {
  stages: Array<{ name: string; event: string; windowDays?: number }>;
  start?: string;
  end?: string;
}): Promise<FunnelResult> {
  return request("/analytics/funnels", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function runCohorts(payload: {
  metricEvent: string;
  periods?: number;
  interval?: "week" | "month";
}): Promise<CohortResult> {
  return request("/analytics/cohorts", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function listStoDecisions(params: {
  entityType?: string;
  entityId?: string;
  userId?: string;
  limit?: number;
  offset?: number;
} = {}): Promise<StoDecisionResponse> {
  const q = new URLSearchParams();
  if (params.entityType) q.set("entityType", params.entityType);
  if (params.entityId) q.set("entityId", params.entityId);
  if (params.userId) q.set("userId", params.userId);
  if (typeof params.limit === "number") q.set("limit", String(params.limit));
  if (typeof params.offset === "number") q.set("offset", String(params.offset));
  const suffix = q.toString() ? `?${q.toString()}` : "";
  return request(`/analytics/sto-decisions${suffix}`);
}

export { API_BASE };
