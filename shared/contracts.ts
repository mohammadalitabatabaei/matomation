export type CampaignChannel =
  | "EMAIL"
  | "PUSH"
  | "SMS"
  | "WEB_PUSH"
  | "WHATSAPP"
  | "IN_APP"
  | "ON_SITE"
  | "SLACK";

export type OneTimeCampaignPayload = {
  name: string;
  channel: CampaignChannel;
  segment_id: string;
  template_id: string;
  schedule: {
    type: "now" | "later";
    at?: string;
    user_timezone?: boolean;
  };
  dnd?: {
    start: string;
    end: string;
  };
  sto?: boolean;
  frequency_cap?: {
    scope: "global" | "channel";
    day?: number;
    week?: number;
    month?: number;
    gap_minutes?: number;
  };
  control_group?: {
    enabled: boolean;
    pct: number;
  };
};

export type JourneyCanvasNode = {
  id: string;
  type: string;
  cfg?: Record<string, unknown>;
};

export type JourneyCanvasEdge = {
  from: string;
  to: string;
  cond?: unknown;
};

export type JourneyPayload = {
  name: string;
  canvas: JourneyCanvasNode[];
  edges: JourneyCanvasEdge[];
  sto?: boolean;
  caps?: Record<string, unknown>;
  control_group?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
};

export type JourneyLiveMetrics = {
  journey_id: string;
  entries: number;
  active_trips: number;
  exit_reasons: { reason: string | null; count: number }[];
  nodes: { node_id: string; status: string; count: number }[];
};

export type CampaignPlanStats = {
  audience: number;
  scheduled: number;
  skipped: number;
  skipReasons: Record<string, number>;
  distribution: Record<string, number>;
  controlAssignments: number;
  dndSkips: number;
  frequencySkips: number;
  unreachableSkips: number;
};

export type CampaignSummary = {
  campaign: Record<string, unknown>;
  totals: Record<string, number>;
  skips: Array<{ reason: string | null; count: number }>;
  sto: { averageLift: number };
};

export type CampaignAnalytics = {
  id: string;
  name: string;
  metrics: {
    total: number;
    sent: number;
    failed: number;
    skipped: Array<{ reason: string | null; count: number }>;
  };
};

export type FunnelStage = {
  name: string;
  count: number;
  conversionRate: number;
  avgTimeSeconds: number;
};

export type FunnelResult = {
  totalUsers: number;
  stages: FunnelStage[];
};

export type CohortRow = {
  cohort: string;
  size: number;
  buckets: number[];
  retention: number[];
};

export type CohortResult = {
  interval: "week" | "month";
  periods: number;
  cohorts: CohortRow[];
};

export type StoDecisionLog = {
  id: string;
  entityType: string;
  entityId: string;
  userId: string;
  baselineAt: string;
  chosenAt: string;
  upliftScore?: number | null;
  reason?: string | null;
  metadata?: Record<string, unknown> | null;
  createdAt: string;
};

export type StoDecisionResponse = {
  average_uplift: number;
  count: number;
  decisions: StoDecisionLog[];
};
