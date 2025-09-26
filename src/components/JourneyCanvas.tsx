// src/components/JourneyCanvas.tsx
// Clean rebuild — single source of truth for journeyId, nodes/edges state, inspector, and actions.

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";


import ReactFlow, {
  Background,
  Controls,
  MiniMap,
  addEdge,
  useEdgesState,
  useNodesState,
  MarkerType,
  Handle,
  Position,
  type Connection,
  type Edge as RFEdge,
  type Node as RFNode,
  type OnConnectStart,
  type OnConnectEnd,
  type OnSelectionChangeParams,
} from "reactflow";
import "reactflow/dist/style.css";

import {
  API_BASE,
  getJourney,
  listSegments,
  listTemplates,
  saveVersion,
  startJourney,
  stopJourney,
  updateJourneyMeta,
  getJourneyState,
  debugEnter,
} from "../lib/api";

// (اختیاری) اگر فایلش را دارید فعال بماند
import JourneyLogs from "./JourneyLogs";
import * as api from "../lib/api";
import { toast } from "react-hot-toast";


// --- Toast shim: اگر کتابخانه‌ای نداری، همین کافیه تا ارورها برطرف شود
//const toast = {
//  success: (msg: string) => console.log("✅", msg),
//  info:    (msg: string) => console.log("ℹ️", msg),
//  error:   (msg: string) => console.error("❌", msg),
//};


/* -------------------------------------------------------------------------- */
/*                                   Types                                    */
/* -------------------------------------------------------------------------- */

type JourneyStatus = "DRAFT" | "SCHEDULED" | "RUNNING" | "STOPPED";

type TriggerData =
  | { kind: "segment"; segmentId?: string; label?: string }
  | { kind: "event"; event?: string; label?: string };

type ActionData =
  | { kind: "sms"; templateId?: string; label?: string }
  | { kind: "email"; templateId?: string; label?: string };

type DelayData = { hours: number; label?: string };
type ConditionData = { label?: string; expression?: string };

type SegmentDTO = {
  id: string;
  name: string;
  rules?: any;
};

type TemplateDTO = {
  id: string;
  channel: "sms" | "email";
  name: string;
  text?: string | null;
  subject?: string | null;
  html?: string | null;
};

type KPIState = {
  running: boolean;
  runId?: string;
  metrics: {
    entered: number;
    active: number;
    exited: number;
    updatedAt: string | Date;
  };
};

type JourneyDTO = {
  journey: {
    id: string;
    name: string;
    tags: string[];
    status: JourneyStatus;
    scheduleAt: string | null;
    updatedAt: string;
  };
  version: null | { nodes: RFNode[]; edges: RFEdge[] };
};

/* -------------------------------------------------------------------------- */
/*                                 UI helpers                                 */
/* -------------------------------------------------------------------------- */

const SectionTitle: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="text-xs uppercase tracking-wide text-gray-500 mb-1">{children}</div>
);

const Badge: React.FC<{ color?: "green" | "red" | "gray"; children: React.ReactNode }> = ({
  color = "gray",
  children,
}) => {
  const map: Record<string, string> = {
    green: "bg-green-100 text-green-800",
    red: "bg-red-100 text-red-800",
    gray: "bg-gray-100 text-gray-800",
  };
  return <span className={`px-2 py-0.5 rounded text-[11px] ${map[color]}`}>{children}</span>;
};

const Button: React.FC<
  React.ButtonHTMLAttributes<HTMLButtonElement> & { tone?: "primary" | "danger" | "ghost" }
> = ({ children, tone = "primary", className = "", ...props }) => {
  const cls =
    tone === "primary"
      ? "bg-blue-600 hover:bg-blue-700 text-white"
      : tone === "danger"
      ? "bg-red-600 hover:bg-red-700 text-white"
      : "bg-gray-100 hover:bg-gray-200 text-gray-900";
  return (
    <button {...props} className={`px-3 py-1.5 rounded-md text-sm transition ${cls} ${className}`}>
      {children}
    </button>
  );
};

const Box: React.FC<{ title: string; subtitle?: string }> = ({ title, subtitle }) => {
  return (
    <div className="rounded-2xl shadow-md bg-white border border-gray-200 p-4 w-[320px]">
      <div className="text-sm text-gray-500 mb-1">{subtitle}</div>
      <div className="text-2xl font-extrabold text-gray-900">{title}</div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/*                               Node renderers                               */
/* -------------------------------------------------------------------------- */

function TriggerNode(props: any) {
  const label = props.data?.kind === "segment" ? "Trigger — Segment" : "Trigger";
  return (
    <div className="node trigger">
      <Handle type="target" position={Position.Top} id="in" />
      <Box title={label} subtitle={props.data?.label} />
      <Handle type="source" position={Position.Bottom} id="out" />
      <style>{`
        .node.trigger .react-flow__handle { width: 12px; height: 12px; border-radius: 50%; background: #2563eb; }
      `}</style>
    </div>
  );
}

function ActionNode(props: any) {
  return (
    <div className="node action">
      <Handle type="target" position={Position.Top} id="in" />
      <Box title="Action" subtitle={props.data?.label || "—"} />
      <Handle type="source" position={Position.Bottom} id="out" />
      <style>{`
        .node.action .react-flow__handle { width: 10px; height: 10px; border-radius: 50%; background: #0ea5e9; }
      `}</style>
    </div>
  );
}

function DelayNode(props: any) {
  return (
    <div className="node delay">
      <Handle type="target" position={Position.Top} id="in" />
      <Box title="Delay" subtitle={props.data?.label || "—"} />
      <Handle type="source" position={Position.Bottom} id="out" />
      <style>{`
        .node.delay .react-flow__handle { width: 10px; height: 10px; border-radius: 50%; background: #f59e0b; }
      `}</style>
    </div>
  );
}

function ConditionNode(props: any) {
  return (
    <div className="node condition">
      <Handle type="target" position={Position.Top} id="in" />
      <Box title="Condition" subtitle={props.data?.label || "—"} />
      <Handle type="source" position={Position.Bottom} id="out" />
      <style>{`
        .node.condition .react-flow__handle { width: 10px; height: 10px; border-radius: 50%; background: #10b981; }
      `}</style>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*                         Helpers: ids, nodes, edges                          */
/* -------------------------------------------------------------------------- */

let nodeSeq = 1;
const nextId = (p: string) => `${p}-${nodeSeq++}`;
const center = (x = 220, y = 120) => ({ x, y });

function makeTriggerSegment(segment?: SegmentDTO): RFNode {
  return {
    id: nextId("trigger"),
    type: "trigger",
    position: center(240, 80),
    data: {
      kind: "segment",
      segmentId: segment?.id,
      label: segment?.name || "Segment",
    } as TriggerData,
  };
}

function makeActionSMS(tpl?: TemplateDTO): RFNode {
  return {
    id: nextId("action"),
    type: "action",
    position: center(240, 260),
    data: {
      kind: "sms",
      templateId: tpl?.id,
      label: tpl ? `SMS: ${tpl.name}` : "Action: ارسال SMS (نمونه)",
    } as ActionData,
  };
}

function makeDelay(hours = 24): RFNode {
  return {
    id: nextId("delay"),
    type: "delay",
    position: center(540, 260),
    data: { hours, label: `${hours} ساعت Delay` } as DelayData,
  };
}

function makeCondition(): RFNode {
  return {
    id: nextId("condition"),
    type: "condition",
    position: center(840, 260),
    data: { label: "Condition" } as ConditionData,
  };
}

function normalizeEdge(e: any): RFEdge {
  return {
    id: String(e.id ?? `e-${Date.now()}`),
    source: String(e.source),
    target: String(e.target),
    type: e.type || "default",
    label: e.label,
    sourceHandle: e.sourceHandle ?? "out",
    targetHandle: e.targetHandle ?? "in",
    markerEnd: { type: MarkerType.ArrowClosed, width: 20, height: 20 },
    animated: Boolean(e.animated),
  } as RFEdge;
}

/* -------------------------------------------------------------------------- */
/*                             Main Canvas Component                           */
/* -------------------------------------------------------------------------- */

type Props = { id?: string };

const JourneyCanvas: React.FC<Props> = ({ id: propId }) => {
  // تعیین journeyId از prop یا querystring
  const search =
    typeof window !== "undefined"
      ? new URLSearchParams(window.location.search)
      : new URLSearchParams();
  const queryId = search.get("id") ?? undefined;
  const journeyId = propId ?? queryId;

  // nodeTypes فقط یکبار ساخته شود
  const nodeTypes = useMemo(
    () => ({
      trigger: TriggerNode,
      action: ActionNode,
      delay: DelayNode,
      condition: ConditionNode,
    }),
    []
  );

  const [nodes, setNodes, onNodesChange] = useNodesState<any>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<any>([]);

  const [segments, setSegments] = useState<SegmentDTO[]>([]);
  const [templates, setTemplates] = useState<TemplateDTO[]>([]);
  const [journeyName, setJourneyName] = useState<string>("");
  const [status, setStatus] = useState<JourneyStatus>("DRAFT");
  const [scheduleAt, setScheduleAt] = useState<string | null>(null);

  const [kpi, setKpi] = useState<KPIState>({
    running: false,
    metrics: { entered: 0, active: 0, exited: 0, updatedAt: new Date() },
  });

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selectedNode = useMemo(
    () => nodes.find((n: any) => n.id === selectedId),
    [nodes, selectedId]
  );

  const pollRef = useRef<number | null>(null);

  // فرض: این stateها را قبلاً داری؛ اگر نداری از جایی که گراف/فرم می‌گیری جایگزین کن
// مثلا:
const [title, setTitle] = useState("");
const [description, setDescription] = useState("");
const [versionName, setVersionName] = useState("");
const [versionNote, setVersionNote] = useState("");

// برای زمان‌بندی (schedule)
const [scheduleMode, setScheduleMode] = useState<"once" | "cron">("once");
const [startAt, setStartAt] = useState<Date | null>(null);
const [cronExpr, setCronExpr] = useState<string>("");

// کمکی‌ها — همین‌ها جایگزین myDraft / schedObj / payload می‌شوند
const buildDraft = () => ({
  title,
  description,
  graph: { nodes, edges },
});

const buildSchedule = () => ({
  mode: scheduleMode,                 // "once" یا "cron"
  startAt: startAt ? startAt.toISOString() : null,
  cron: cronExpr || null,
  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
});

const buildSavePayload = () => ({
  name: versionName || `v-${Date.now()}`,
  note: versionNote || "",
  graph: { nodes, edges },
});


  // Debug: API base
  useEffect(() => {
  const metaKey = `journey:${journeyId}:meta`;
  const verKey  = `journey:${journeyId}:version`;
  try {
    const meta = JSON.parse(localStorage.getItem(metaKey) || "null");
    if (meta) {
      if (meta.draft) setDraft(meta.draft);
      if (meta.schedule) setSchedule(meta.schedule);
    }
    const ver = JSON.parse(localStorage.getItem(verKey) || "null");
    if (ver?.payload) setVersionPayload(ver.payload);
  } catch {}
}, [journeyId]);



  


  /* ----------------------------- Load initial data ----------------------------- */
  useEffect(() => {
    (async () => {
      try {
        const [segs, tpls] = await Promise.all([listSegments(), listTemplates()]);
        setSegments(segs);
        setTemplates(tpls);
      } catch (e) {
        // eslint-disable-next-line no-console
        console.warn("failed to load segments/templates", e);
      }
    })();
  }, []);

  useEffect(() => {
    if (!journeyId) return;
    (async () => {
      try {
        const data = (await getJourney(journeyId)) as JourneyDTO;
        setJourneyName(data.journey.name);
        setStatus(data.journey.status);
        setScheduleAt(data.journey.scheduleAt);

        if (data.version?.nodes && data.version.nodes.length > 0) {
          setNodes(data.version.nodes as RFNode[]);
        } else {
          const seg = segments[0];
          const trigger = seg ? makeTriggerSegment(seg) : makeTriggerSegment();
          const action = makeActionSMS();
          setNodes([trigger, action]);

          setEdges([
            normalizeEdge({
              id: "e1",
              source: trigger.id,
              target: action.id,
            }),
          ]);
        }

        if (data.version?.edges) {
          const fixed = (data.version.edges as RFEdge[]).map((e) => normalizeEdge(e));
          setEdges(fixed);
        }
      } catch (e) {
        // eslint-disable-next-line no-console
        console.warn("failed to load journey", e);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [journeyId]);

  /* ---------------------------------- KPI poll --------------------------------- */
  useEffect(() => {
    if (!journeyId) return;
    const poll = async () => {
      try {
        const s = await getJourneyState(journeyId);
        setKpi({
          running: !!s.running,
          runId: s.runId,
          metrics: { ...s.metrics, updatedAt: new Date() },
        });
      } catch (e) {
        // ignore in UI
      }
    };

    poll(); // first
    if (pollRef.current) window.clearInterval(pollRef.current);
    pollRef.current = window.setInterval(poll, 3000);

    return () => {
      if (pollRef.current) window.clearInterval(pollRef.current);
    };
  }, [journeyId]);

  /* ---------------------------- Flow event handlers ---------------------------- */
  const onConnect = useCallback(
    (params: Connection) => {
      const withHandles = {
        ...params,
        sourceHandle: params.sourceHandle ?? "out",
        targetHandle: params.targetHandle ?? "in",
      } as any;
      setEdges((eds) => addEdge(withHandles, eds));
    },
    [setEdges]
  );

  const onConnectStart: OnConnectStart = useCallback(() => {}, []);
  const onConnectEnd: OnConnectEnd = useCallback(() => {}, []);

  const onSelectionChange = useCallback((p: OnSelectionChangeParams) => {
    const first = p.nodes?.[0]?.id ?? null;
    setSelectedId(first);
  }, []);

/* ------------------------- Actions (buttons handlers) ------------------------- */

// لزوماً edgeها را قبل از ذخیره یک‌دست می‌کنیم
const normalizeEdge = (e: any) => ({
  ...e,
  sourceHandle: e?.sourceHandle ?? "out",
  targetHandle: e?.targetHandle ?? "in",
  animated: Boolean(e?.animated),
});

// ذخیره نسخه
const handleSaveVersion = async () => {
  try {
    const versionPayload = {
      name: versionName || 'v1',
      graph: { nodes, edges },
      // هر فیلد دیگری که لازم داری
    };
    await saveVersion(journeyId, versionPayload);
    toast.success('Version saved');
  } catch (e: any) {
    toast.error(e?.message || 'Save version failed');
  }
};



// Start
const doStart = useCallback(async () => {
  if (!journeyId) return;
  try {
    await startJourney(journeyId, {}); // بادی خالی تا 400 نگیری
    setStatus("RUNNING");
  } catch (err: any) {
    console.error("start failed", err);
    alert(`Start failed: ${err?.message || err}`);
  }
}, [journeyId]);

// Stop
const doStop = useCallback(async () => {
  if (!journeyId) return;
  try {
    await stopJourney(journeyId, {}); // بادی خالی
    setStatus("STOPPED");
  } catch (err: any) {
    console.error("stop failed", err);
    alert(`Stop failed: ${err?.message || err}`);
  }
}, [journeyId]);




const handleDraft = async () => {
  try {
    const draft = buildDraft();
    await api.updateJourneyMeta(journeyId, { draft }); // یا هر روتی که داری
    toast.success("Draft saved");
  } catch (e) {
    console.error(e);
    toast.error("Draft failed");
  }
};


const handleSchedule = async () => {
  try {
    const schedule = buildSchedule();
    await api.updateJourneyMeta(journeyId, { schedule });
    toast.success("Scheduled");
  } catch (e) {
    console.error(e);
    toast.error("Schedule failed");
  }
};



// Rename
const rename = useCallback(async () => {
  if (!journeyId) return;
  const newName = prompt("نام جرنی:", journeyName)?.trim();
  if (!newName || newName === journeyName) return;

  // Optimistic update + rollback در خطا
  const prev = journeyName;
  setJourneyName(newName);
  try {
    await updateJourneyMeta(journeyId, { name: newName });
  } catch (err: any) {
    setJourneyName(prev);
    console.error("rename failed", err);
    alert(`Rename failed: ${err?.message || err}`);
  }
}, [journeyId, journeyName]);


  /* ------------------------------- Node palette ------------------------------- */

  const addTriggerFromSegment = useCallback(
    (seg: SegmentDTO) => {
      const t = makeTriggerSegment(seg);
      setNodes((prev) => [...prev, t]);
    },
    [setNodes]
  );

  const addActionFromTemplate = useCallback(
    (tpl: TemplateDTO) => {
      const a = makeActionSMS(tpl);
      setNodes((prev) => [...prev, a]);
    },
    [setNodes]
  );

  const addDelayNode = useCallback(() => setNodes((p) => [...p, makeDelay(24)]), [setNodes]);
  const addConditionNode = useCallback(() => setNodes((p) => [...p, makeCondition()]), [setNodes]);

  /* ----------------------------- Data mutators -------------------------------- */

  // آپدیت ایمن data برای یک node
  const updateNodeData = useCallback(
    (id: string, patch: Partial<RFNode["data"]> | ((old: any) => any)) => {
      setNodes((prev) =>
        prev.map((nd: any) => {
          if (nd.id !== id) return nd;
          const nextData =
            typeof patch === "function" ? (patch as any)(nd.data ?? {}) : { ...(nd.data ?? {}), ...(patch as any) };
          return { ...nd, data: nextData };
        })
      );
    },
    []
  );

  // لینک کردن دو نود
  const linkNodes = useCallback(
    (aId: string, bId: string) => {
      if (!aId || !bId) return;
      setEdges((eds) =>
        eds.concat(
          normalizeEdge({
            id: `e-${aId}-${bId}`,
            source: aId,
            target: bId,
            sourceHandle: "out",
            targetHandle: "in",
          })
        )
      );
    },
    [setEdges]
  );

  // اعمال template روی اکشن انتخاب‌شده
  const applyTemplateToSelectedAction = useCallback(
    (tpl: TemplateDTO) => {
      if (!selectedId) return;
      const nd = nodes.find((n) => n.id === selectedId);
      if (!nd || nd.type !== "action") return;
      updateNodeData(selectedId, {
        kind: "sms",
        templateId: tpl.id,
        label: `SMS: ${tpl.name}`,
      });
    },
    [nodes, selectedId, updateNodeData]
  );

  /* ---------------------------------- Layout ---------------------------------- */

  const doSave = handleSaveVersion;
const doDraft = handleDraft;
const doSchedule = handleSchedule;

  return (
    <div className="flex w-full h-[calc(100vh-20px)]">
      {/* Left sidebar */}
      <div className="w-[320px] border-l border-gray-200 p-4 overflow-y-auto">
        <div className="flex items-center justify-between mb-3">
          <Badge color="green">{API_BASE}</Badge>
          <Badge>
            KPI —{" "}
            {new Date(kpi.metrics.updatedAt).toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
              second: "2-digit",
            })}
          </Badge>
        </div>

        {/* Journey controls */}
        <div className="rounded-xl border p-3">
          <SectionTitle>Journey</SectionTitle>
          <div className="flex items-center gap-2 mb-2">
            <Button tone="ghost" onClick={rename}>
              تغییر نام
            </Button>
            <Button onClick={doSave}>ذخیره نسخه</Button>
          </div>
          <div className="flex items-center gap-2 mb-3">
            <Button onClick={doStart}>Start</Button>
            <Button tone="danger" onClick={doStop}>
              Stop
            </Button>
          </div>
          <div className="flex items-center gap-2 mb-3">
            <Button tone="ghost" onClick={doSchedule}>
              Schedule
            </Button>
            <Button tone="ghost" onClick={doDraft}>
              Draft
            </Button>
          </div>

          <div className="text-xs text-gray-600 mb-3">
            وضعیت:{" "}
            <Badge color={status === "RUNNING" ? "green" : status === "STOPPED" ? "red" : "gray"}>
              {status}
            </Badge>
            {status === "SCHEDULED" && scheduleAt ? (
              <span className="ml-2">({new Date(scheduleAt).toLocaleString()})</span>
            ) : null}
          </div>

          <div className="text-xs text-gray-600 mb-2">KPI —</div>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="p-2 rounded border">
              <div className="text-xs text-gray-500">Exited</div>
              <div className="text-lg font-bold">{kpi.metrics.exited}</div>
            </div>
            <div className="p-2 rounded border">
              <div className="text-xs text-gray-500">Active</div>
              <div className="text-lg font-bold">{kpi.metrics.active}</div>
            </div>
            <div className="p-2 rounded border">
              <div className="text-xs text-gray-500">Entered</div>
              <div className="text-lg font-bold">{kpi.metrics.entered}</div>
            </div>
          </div>
        </div>

        {/* Segments */}
        <div className="rounded-xl border p-3 mt-4 mb-4">
          <SectionTitle>Segments</SectionTitle>
          <div className="space-y-2">
            {segments.length === 0 && <div className="text-xs text-gray-500">سگمنتی یافت نشد.</div>}
            {segments.map((s) => (
              <div
                key={s.id}
                className="text-sm px-3 py-1.5 rounded-md border hover:bg-gray-50 cursor-pointer flex items-center justify-between"
                onClick={() => addTriggerFromSegment(s)}
                title="افزودن Trigger از این سگمنت"
              >
                <span className="truncate">{s.name}</span>
                <span className="text-xs text-gray-500">+</span>
              </div>
            ))}
          </div>
        </div>

        {/* Templates */}
        <div className="rounded-xl border p-3 mb-4">
          <SectionTitle>Templates</SectionTitle>
          <div className="space-y-2">
            {templates.length === 0 && <div className="text-xs text-gray-500">قالبی ثبت نشده است.</div>}
            {templates
              .filter((t) => t.channel === "sms")
              .map((t) => (
                <div
                  key={t.id}
                  className="text-sm px-3 py-1.5 rounded-md border hover:bg-gray-50 cursor-pointer flex items-center justify-between"
                  onClick={() =>
                    selectedNode && selectedNode.type === "action"
                      ? applyTemplateToSelectedAction(t)
                      : addActionFromTemplate(t)
                  }
                  title={
                    selectedNode && selectedNode.type === "action"
                      ? "اعمال تمپلیت به اکشن انتخاب‌شده"
                      : "افزودن Action (SMS)"
                  }
                >
                  <span className="truncate">
                    {selectedNode && selectedNode.type === "action"
                      ? `Set template → ${t.name}`
                      : `Action (SMS) — ${t.name}`}
                  </span>
                  <span className="text-xs text-gray-500">
                    {selectedNode && selectedNode.type === "action" ? "↲" : "+"}
                  </span>
                </div>
              ))}
          </div>
        </div>

        {/* Nodes palette */}
        <div className="rounded-xl border p-3">
          <SectionTitle>Nodes</SectionTitle>
          <div className="space-y-2">
            <button
              className="w-full text-left text-sm px-3 py-2 rounded-md border hover:bg-gray-50"
              onClick={() => {
                const nd = makeCondition();
                setNodes((p) => [...p, nd]);
                if (selectedId) linkNodes(selectedId, nd.id);
              }}
              title="اگر نودی انتخاب شده باشد، Condition بعد از آن وصل می‌شود"
            >
              + Condition
            </button>

            <button
              className="w-full text-left text-sm px-3 py-2 rounded-md border hover:bg-gray-50"
              onClick={() => {
                const nd = makeDelay(24);
                setNodes((p) => [...p, nd]);
                if (selectedId) linkNodes(selectedId, nd.id);
              }}
              title="اگر نودی انتخاب شده باشد، Delay بعد از آن وصل می‌شود"
            >
              + Delay
            </button>
          </div>
        </div>

        {/* Inspector */}
        <div className="rounded-xl border p-3 mt-4">
          <SectionTitle>Inspector</SectionTitle>

          {!selectedNode && <div className="text-xs text-gray-500">هیچ نودی انتخاب نشده است.</div>}

          {selectedNode?.type === "trigger" && (
            <div className="space-y-2">
              <div className="text-xs text-gray-600">Trigger (Segment)</div>
              <select
                className="w-full border rounded px-2 py-1 text-sm"
                value={(selectedNode.data?.segmentId ?? "") as string}
                onChange={(e) =>
                  updateNodeData(selectedNode.id, (old: any) => {
                    const seg = segments.find((s) => s.id === e.target.value);
                    return {
                      ...(old ?? {}),
                      kind: "segment",
                      segmentId: e.target.value || undefined,
                      label: seg ? seg.name : "Segment",
                    };
                  })
                }
              >
                <option value="">— انتخاب سگمنت —</option>
                {segments.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {selectedNode?.type === "action" && (
            <div className="space-y-3">
              <div className="text-xs text-gray-600">Action</div>
              <div className="flex gap-2">
                <Button
                  tone={selectedNode.data?.kind === "sms" ? "primary" : "ghost"}
                  onClick={() => updateNodeData(selectedNode.id, { kind: "sms" })}
                >
                  SMS
                </Button>
                <Button
                  tone={selectedNode.data?.kind === "email" ? "primary" : "ghost"}
                  onClick={() => updateNodeData(selectedNode.id, { kind: "email" })}
                >
                  Email
                </Button>
              </div>

              <label className="block text-xs text-gray-600">Template</label>
              <select
                className="w-full border rounded px-2 py-1 text-sm"
                value={(selectedNode.data?.templateId ?? "") as string}
                onChange={(e) => {
                  const tpl = templates.find((t) => t.id === e.target.value);
                  updateNodeData(selectedNode.id, {
                    templateId: e.target.value || undefined,
                    label: tpl
                      ? `${(tpl.channel || "").toUpperCase()}: ${tpl.name}`
                      : selectedNode.data?.label || "Action",
                  });
                }}
              >
                <option value="">— انتخاب قالب —</option>
                {templates
                  .filter((t) =>
                    (selectedNode.data?.kind ?? "sms") === "sms" ? t.channel === "sms" : t.channel === "email"
                  )
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.channel.toUpperCase()} — {t.name}
                    </option>
                  ))}
              </select>

              <label className="block text-xs text-gray-600">Label</label>
              <input
                className="w-full border rounded px-2 py-1 text-sm"
                value={selectedNode.data?.label ?? ""}
                onChange={(e) => updateNodeData(selectedNode.id, { label: e.target.value })}
                placeholder="برچسب اکشن"
              />
            </div>
          )}

          {selectedNode?.type === "delay" && (
            <div className="space-y-3">
              <div className="text-xs text-gray-600">Delay</div>
              <label className="block text-xs text-gray-600">Hours</label>
              <input
                type="number"
                min={0}
                className="w-full border rounded px-2 py-1 text-sm"
                value={Number(selectedNode.data?.hours ?? 0)}
                onChange={(e) => {
                  const hours = Math.max(0, Number(e.target.value) || 0);
                  updateNodeData(selectedNode.id, { hours, label: `${hours} ساعت Delay` });
                }}
              />
            </div>
          )}

          {selectedNode?.type === "condition" && (
            <div className="space-y-3">
              <div className="text-xs text-gray-600">Condition</div>
              <label className="block text-xs text-gray-600">Label</label>
              <input
                className="w-full border rounded px-2 py-1 text-sm"
                value={(selectedNode.data?.label ?? "") as string}
                onChange={(e) => updateNodeData(selectedNode.id, { label: e.target.value })}
                placeholder="مثلاً: AOV > 50000"
              />

              <label className="block text-xs text-gray-600">Expression</label>
              <input
                className="w-full border rounded px-2 py-1 text-sm"
                value={(selectedNode.data?.expression ?? "") as string}
                onChange={(e) => updateNodeData(selectedNode.id, { expression: e.target.value })}
                placeholder='مثال: customer.city == "Tehran"'
              />
            </div>
          )}
        </div>

        {/* Debug enter */}
        <div className="rounded-xl border p-3 mt-4">
          <SectionTitle>Debug</SectionTitle>
          <div className="flex items-center gap-2 mb-1">
            <input
              id="dbg-cust"
              placeholder="Customer ID…"
              className="px-2 py-1 border rounded text-xs w-[160px]"
            />
            <Button
              tone="ghost"
              onClick={async () => {
                if (!journeyId) return;
                const inp = document.getElementById("dbg-cust") as HTMLInputElement | null;
                const cid = inp?.value?.trim();
                if (!cid) return alert("Customer ID را وارد کنید");
                await debugEnter(journeyId, cid);
                alert("queued");
              }}
            >
              Debug Enter
            </Button>
          </div>
        </div>

        {/* Logs (اختیاری) */}
        <div className="mt-4">{journeyId ? <JourneyLogs journeyId={journeyId} /> : null}</div>
      </div>

      {/* Canvas */}
      <div className="flex-1">
        <div className="px-6 py-3 border-b flex items-center justify-between">
          <div className="font-bold text-gray-800">
            {journeyName ? `JRNY — ${journeyName}` : "Journey Canvas"}
          </div>
          <div>
            <Badge color={kpi.running ? "green" : "gray"}>{kpi.running ? "RUNNING" : "IDLE"}</Badge>
          </div>
        </div>



        <div style={{ width: "100%", height: "calc(100% - 44px)" }}>
          <ReactFlow
            nodes={nodes}
            edges={edges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onConnectStart={onConnectStart}
            onConnectEnd={onConnectEnd}
            onSelectionChange={onSelectionChange}
            nodeTypes={nodeTypes}
            onClick={handleDraft}
            onClick={handleSchedule}
            onClick={handleSaveVersion}
            fitView
            proOptions={{ hideAttribution: true }}
          >
            <Background />
            <MiniMap />
            <Controls />
          </ReactFlow>
        </div>
      </div>

      {/* Styles */}
      <style>{`
        html, body, #root { height: 100%; }
        .react-flow__panel.react-flow__attribution { display: none !important; }
        .node .react-flow__handle { border: 2px solid #fff; box-shadow: 0 0 0 1px rgba(0,0,0,0.08); }
      `}</style>
    </div>
  );
};

export default JourneyCanvas;
