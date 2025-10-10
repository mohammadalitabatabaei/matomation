// src/components/JourneyCanvas.tsx
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import ReactFlow, {
  Background,
  Controls,
  MiniMap,
  Handle,
  Position,
  addEdge,
  useEdgesState,
  useNodesState,
  Connection,
  Edge,
  Node,
  ReactFlowInstance,
  Panel,
} from "reactflow";
import "reactflow/dist/style.css";
import * as api from "../api";
// import { saveJourney, triggerJourney, getJourney, type JourneyPayload } from "../api";
import NodeInspector from "./NodeInspector";
import dagre from "dagre";
import { useSelectedNode } from "../contexts/SelectedNodeContext";




/* ========== Reusable Box UI ========== */
const Box = ({ title, color, label }: { title: string; color: string; label: string }) => (
  <div className={`rounded-xl border ${color} bg-white px-3 py-2 shadow-sm min-w-[200px]`}>
    <div className="text-[11px] font-semibold mb-1">{title}</div>
    <div className="text-[12px] text-gray-800" dir="rtl">{label}</div>
  </div>
);

/* ========== Node Components ========== */
function EmailNode({ data }: { data: any }) {
  return (
    <div>
      <Box title="Email" color="border-blue-300" label={data?.label ?? "ایمیل خوش‌آمد"} />
      <Handle type="target" position={Position.Left} />
      <Handle type="source" position={Position.Right} />
    </div>
  );
}
function ConditionNode({ data }: { data: any }) {
  return (
    <div>
      <Box title="Condition" color="border-amber-300" label={data?.label ?? "کاربر ثبت‌نام کرده؟"} />
      <Handle type="target" position={Position.Left} />
      <Handle id="yes" type="source" position={Position.Bottom} />
      <Handle id="no" type="source" position={Position.Right} />
    </div>
  );
}
function SplitNode({ data }: { data: any }) {
  return (
    <div>
      <Box title="Split" color="border-sky-300" label={data?.label ?? "تقسیم به چند مسیر"} />
      <Handle type="target" position={Position.Left} />
      <Handle id="out1" type="source" position={Position.Top} />
      <Handle id="out2" type="source" position={Position.Right} />
      <Handle id="out3" type="source" position={Position.Bottom} />
    </div>
  );
}
function WaitNode({ data }: { data: any }) {
  return (
    <div>
      <Box title="Wait" color="border-purple-300" label={data?.label ?? "منتظر ۱ ساعت"} />
      <Handle type="target" position={Position.Left} />
      <Handle type="source" position={Position.Right} />
    </div>
  );
}
function InputNode({ data }: { data: any }) {
  return (
    <div>
      <Box title="Input" color="border-green-300" label={data?.label ?? "شروع"} />
      <Handle type="source" position={Position.Right} />
    </div>
  );
}
function OutputNode({ data }: { data: any }) {
  return (
    <div>
      <Box title="Output" color="border-red-300" label={data?.label ?? "پایان"} />
      <Handle type="target" position={Position.Left} />
    </div>
  );
}

// ❌ این خط را کامل حذف کن (بیرون از کامپوننت ممنوع):
// const { selectedId, setSelectedId } = useSelectedNode();

const nodeTypes = {
  email: EmailNode,
  condition: ConditionNode,
  split: SplitNode,
  wait: WaitNode,
  input: InputNode,
  output: OutputNode,
} as const;

/* ========== Initial Graph ========== */
const initialNodes: Node[] = [
  { id: "in", type: "input", position: { x: 60, y: 280 }, data: { label: "شروع" } },
  { id: "e1", type: "email", position: { x: 260, y: 260 }, data: { label: "ایمیل خوش‌آمد" } },
  { id: "c1", type: "condition", position: { x: 560, y: 260 }, data: { label: "ثبت‌نام شده؟" } },
  { id: "sp", type: "split", position: { x: 860, y: 260 }, data: { label: "A/B تست" } },
  { id: "out", type: "output", position: { x: 1160, y: 260 }, data: { label: "پایان" } },
];

const initialEdges: Edge[] = [
  { id: "in-e1", source: "in", target: "e1", animated: true, type: "smoothstep" },
  { id: "e1-c1", source: "e1", target: "c1", animated: true, type: "smoothstep" },
  { id: "c1-sp", source: "c1", target: "sp", animated: true, type: "smoothstep" },
  { id: "sp-out", source: "sp", target: "out", animated: true, type: "smoothstep" },
];

/* ========== Component ========== */
export default function JourneyCanvas() {
  const [nodes, setNodes, onNodesChange] = useNodesState(initialNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(initialEdges);
  const [title, setTitle] = useState("Journey نمونه");
  const [busySave, setBusySave] = useState(false);
  const [busyTrig, setBusyTrig] = useState(false);



  // ❗️فقط داخل کامپوننت از ref/instance استفاده می‌کنیم
  const rf = useRef<ReactFlowInstance | null>(null);

  const proOptions = useMemo(() => ({ hideAttribution: true }), []);
  const defaultEdgeOptions = useMemo(
    () => ({ type: "smoothstep", animated: true, style: { strokeWidth: 1.5 } }),
    []
  );

  const edgesWithValidation = useMemo(() => {
  const nodeIds = new Set(nodes.map(n => n.id));
  return edges.map((e) => {
    const bad = !nodeIds.has(e.source) || !nodeIds.has(e.target);
    const fromCondition = nodes.find(n => n.id === e.source)?.type === 'condition';
    const missingBranch = fromCondition && !e.sourceHandle; // باید yes/no داشته باشد
    return {
      ...e,
      style: {
        ...(e.style || {}),
        stroke: bad || missingBranch ? '#ef4444' : (e.style as any)?.stroke, // قرمز اگر مشکل
        strokeWidth: bad || missingBranch ? 2 : (e.style as any)?.strokeWidth || 1.5,
      },
      markerEnd: { type: 'arrowclosed' as const, color: bad || missingBranch ? '#ef4444' : undefined },
    };
  });
}, [edges, nodes]);

  

  const onConnect = useCallback(
    (params: Edge | Connection) => setEdges((eds) => addEdge({ ...params, animated: true }, eds)),
    [setEdges]
  );

  /* دابل‌کلیک برای افزودن Email روی بوم */
  const onPaneClick = useCallback(
    (e: React.MouseEvent) => {
      if ((e as any).detail !== 2) return; // فقط دابل‌کلیک
      if (!rf.current) return;
      const pos = rf.current.screenToFlowPosition({ x: e.clientX, y: e.clientY });
      const id = `n-${Date.now()}`;
      setNodes((nds) => [
        ...nds,
        { id, type: "email", position: pos, data: { label: "ایمیل جدید" } } as Node,
      ]);
    },
    [setNodes]
  );

  /* افزودن نود در مرکز دید */
  const addNode = useCallback(
    (type: Node["type"], label: string) => {
      const id = `n-${Date.now()}`;
      const center = rf.current
        ? rf.current.screenToFlowPosition({ x: window.innerWidth / 2, y: window.innerHeight / 2 })
        : { x: 200, y: 200 };
      setNodes((nds) => [...nds, { id, type, position: center, data: { label } } as Node]);
    },
    [setNodes]
  );



  const { selectedId, setSelectedId } = useSelectedNode();

  const selectedNode = useMemo(
  () => nodes.find((n) => n.id === selectedId) ?? null,
  [nodes, selectedId]
);

const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
const selectedEdge = useMemo(
  () => edges.find((e) => e.id === selectedEdgeId) ?? null,
  [edges, selectedEdgeId]
);

const onSelectionChange = useCallback((params?: { nodes?: Node[]; edges?: Edge[] }) => {
  const n = params?.nodes?.[0]?.id ?? null;
  const e = params?.edges?.[0]?.id ?? null;
  setSelectedId(n);
  setSelectedEdgeId(e);
}, [setSelectedId, setSelectedEdgeId]);



    const updateSelectedLabel = useCallback((next: string) => {
    if (!selectedNode) return;
    const id = selectedNode.id;
    setNodes((nds) => nds.map((n) => n.id === id ? { ...n, data: { ...n.data, label: next } } : n));
  }, [selectedNode, setNodes]);



// --- تغییر لیبل نود
const updateNodeLabel = (id: string, next: string) => {
  setNodes((nds) => nds.map((n) => (n.id === id ? { ...n, data: { ...n.data, label: next } } : n)));
};

const updateEdgeLabel = (id: string, next: string) => {
  setEdges((eds) => eds.map((e) => e.id === id ? { ...e, label: next } : e));
};

// فقط برای Edgeهای وصل‌شده به نود Condition: مقدار sourceHandle را yes/no می‌کنیم
const updateEdgeBranch = (id: string, branch: 'yes' | 'no') => {
  setEdges((eds) => eds.map((e) => e.id === id ? { ...e, sourceHandle: branch } : e));
};


// --- حذف/تکثیر سریع
const deleteSelected = useCallback(() => {
  if (!selectedId) return;
  setNodes((nds) => nds.filter((n) => n.id !== selectedId));
  setEdges((eds) => eds.filter((e) => e.source !== selectedId && e.target !== selectedId));
  setSelectedId(null);
}, [selectedId, setNodes, setEdges]);

const duplicateSelected = useCallback(() => {
  if (!selectedNode) return;
  const id = `n-${Date.now()}`;
  const pos = {
    x: (selectedNode.position?.x ?? 0) + 40,
    y: (selectedNode.position?.y ?? 0) + 40,
  };
  setNodes((nds) => [
    ...nds,
    { ...selectedNode, id, position: pos, selected: false },
  ]);
}, [selectedNode, setNodes]);

  /* ویرایش لیبل Edge با دابل‌کلیک روی Edge */
  const onEdgeDoubleClick = useCallback(
    (_: React.MouseEvent, edge: Edge) => {
      const next = window.prompt("لیبل اتصال:", edge.label?.toString() ?? "");
      if (next !== null) {
        setEdges((eds) => eds.map((e) => (e.id === edge.id ? { ...e, label: next } : e)));
      }
    },
    [setEdges]
  );

  /* حذف selection با Delete/Backspace */
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key !== "Delete" && ev.key !== "Backspace") return;
      setNodes((nds) => nds.filter((n) => !n.selected));
      setEdges((eds) => eds.filter((e) => !e.selected));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setNodes, setEdges]);

  /* Save / Trigger (اگر api نبود فقط لاگ می‌زند) */
  const [journeyId, setJourneyId] = useState<string | undefined>(() => {
    const q = new URLSearchParams(location.search);
    return q.get("id") || undefined;
  });

  const doSave = async () => {
    setBusySave(true);
    try {
      const payload = { id: journeyId, title, nodes, edges };
      if (api.saveJourney) {
        const res = await api.saveJourney(payload);
        if (res?.id && res.id !== journeyId) {
          setJourneyId(res.id);
          window.history.replaceState(null, "", `?id=${res.id}`);
        }
      }
    } finally {
      setBusySave(false);
    }
  };

  const doTrigger = async () => {
    if (!journeyId) {
      await doSave();
    }
    if (!journeyId) return;

    setBusyTrig(true);
    try {
      if (api.triggerJourney) await api.triggerJourney({ id: journeyId });
      console.log("Triggered:", journeyId);
    } finally {
      setBusyTrig(false);
    }
  };

// لود اولیه از سرور اگر id هست
useEffect(() => {
  let mounted = true;
  (async () => {
    if (!journeyId) return;
    try {
      const j = await api.getJourney(journeyId);
      if (!mounted) return;
      setTitle(j.title || "Journey");
      setNodes(Array.isArray(j.nodes) ? j.nodes : []);
      setEdges(Array.isArray(j.edges) ? j.edges : []);
      // بعد از ست شدن، FitView کن که دیده شود:
      setTimeout(() => rf.current?.fitView?.({ padding: 0.2 }), 0);
    } catch (e) {
      console.error(e);
      alert("لود جرنی ناموفق بود.");
    }
  })();
  return () => { mounted = false; };
}, [journeyId, setNodes, setEdges]);





const onLabelChange = (value: string) => {
  if (!selectedNode) return;
  setNodes((nds) =>
    nds.map((n) => (n.id === selectedNode.id ? { ...n, data: { ...n.data, label: value } } : n))
  );
};

const deleteSelectedNode = () => {
  if (!selectedNode) return;
  setNodes((nds) => nds.filter((n) => n.id !== selectedNode.id));
  setEdges((eds) => eds.filter((e) => e.source !== selectedNode.id && e.target !== selectedNode.id));
  setSelectedId(null);
};

type CtxMenu = { x: number; y: number; nodeId: string } | null;
const [ctx, setCtx] = useState<CtxMenu>(null);

const onNodeContextMenu = useCallback((_: any, node: Node) => {
  _.preventDefault();
  setCtx({ x: _.clientX, y: _.clientY, nodeId: node.id });
}, []);

useEffect(() => {
  const close = () => setCtx(null);
  window.addEventListener("click", close);
  return () => window.removeEventListener("click", close);
}, []);




// کلید ذخیره‌سازی محلی
const LOCAL_KEY = "pma:journey";

// ایمپورت از فایل JSON
const fileInputRef = useRef<HTMLInputElement | null>(null);
const onClickImport = () => fileInputRef.current?.click();

const onImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
  const f = e.target.files?.[0];
  e.target.value = ""; // اجازه‌ی ایمپورت دوباره‌ی همان فایل
  if (!f) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(String(reader.result || "{}"));
      if (!Array.isArray(data.nodes) || !Array.isArray(data.edges)) {
        alert("قالب فایل نامعتبر است.");
        return;
      }
      setTitle(typeof data.title === "string" ? data.title : "Journey");
      setNodes(data.nodes);
      setEdges(data.edges);
      localStorage.setItem(LOCAL_KEY, JSON.stringify({ title: data.title, nodes: data.nodes, edges: data.edges }));
    } catch (err) {
      console.error(err);
      alert("خواندن فایل ناموفق بود.");
    }
  };
  reader.readAsText(f);
};

// اکسپورت به JSON
const onExportJSON = () => {
  const payload = { title, nodes, edges };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${title || "journey"}.json`;
  a.click();
  URL.revokeObjectURL(url);
};

// ذخیره/لود لوکال‌استوریج
const saveLocal = () => {
  const payload = { title, nodes, edges };
  localStorage.setItem(LOCAL_KEY, JSON.stringify(payload));
  console.log("Saved to localStorage");
};
const loadLocal = () => {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    if (!raw) return false;
    const data = JSON.parse(raw);
    if (!Array.isArray(data.nodes) || !Array.isArray(data.edges)) return false;
    setTitle(typeof data.title === "string" ? data.title : "Journey");
    setNodes(data.nodes);
    setEdges(data.edges);
    return true;
  } catch {
    return false;
  }
};
const clearLocalAndReset = () => {
  localStorage.removeItem(LOCAL_KEY);
  setTitle("Journey نمونه");
  setNodes(initialNodes);
  setEdges(initialEdges);
};

// لود خودکار در اولین رندر
useEffect(() => {
  loadLocal();
}, []);
useEffect(() => {
  const t = setTimeout(() => {
    localStorage.setItem(LOCAL_KEY, JSON.stringify({ title, nodes, edges }));
  }, 500); // debounce
  return () => clearTimeout(t);
}, [title, nodes, edges]);

// ---- Dagre Auto Layout ----
type RankDir = "LR" | "TB";  // چیدمان افقی یا عمودی
const NODE_W = 220;
const NODE_H = 70;

function getNodeSizeByType(type?: Node["type"]) {
  // اگر خواستی برای هر تایپ اندازه متفاوت بدی، اینجا تنظیم کن
  return { width: NODE_W, height: NODE_H };
}

function layoutWithDagre(
  ns: Node[],
  es: Edge[],
  rankdir: RankDir = "LR"
): Node[] {
  const g = new dagre.graphlib.Graph();
  g.setGraph({
    rankdir,      // LR: چپ→راست  |  TB: بالا→پایین
    nodesep: 40,  // فاصله افقی نودها
    ranksep: 80,  // فاصله عمودی لایه‌ها
    marginx: 20,
    marginy: 20,
  });
  g.setDefaultEdgeLabel(() => ({}));

  ns.forEach((n) => {
    const { width, height } = getNodeSizeByType(n.type);
    g.setNode(n.id, { width, height });
  });
  es.forEach((e) => {
    // dagre فقط از id مبدأ/مقصد استفاده می‌کند
    g.setEdge(e.source, e.target);
  });

  dagre.layout(g);

  // موقعیت‌های جدید را روی نودها ست می‌کنیم
  const laidOut = ns.map((n) => {
    const pos = g.node(n.id);
    if (!pos) return n;
    // React Flow مختصات را از گوشه بالا-چپ می‌خواهد
    return {
      ...n,
      position: { x: pos.x - NODE_W / 2, y: pos.y - NODE_H / 2 },
      // برای کناره‌های مناسب فلش‌ها:
      sourcePosition: rankdir === "LR" ? Position.Right : Position.Bottom,
      targetPosition: rankdir === "LR" ? Position.Left : Position.Top,
    };
  });

  return laidOut;
}

// دکمه‌ی اجراکننده‌ی لایوت
const runAutoLayout = (dir: RankDir = "LR") => {
  setNodes((curr) => {
    const next = layoutWithDagre(curr, edges, dir);
    // بعد از ست‌شدن، نمای گراف را فیت کنیم تا همه دیده شوند
    requestAnimationFrame(() => {
      rf.current?.fitView({ padding: 0.2, duration: 400 });
    });
    return next;
  });
};

useEffect(() => {
  if (rf.current) requestAnimationFrame(() => rf.current?.fitView({ padding: 0.2, duration: 300 }));
}, []);

useEffect(() => {
  if (!rf.current) return;
  const hasGraph = nodes.length > 0 || edges.length > 0;
  if (!hasGraph) return;
  const t = setTimeout(() => rf.current?.fitView({ padding: 0.2, duration: 300 }), 50);
  return () => clearTimeout(t);
}, [nodes, edges]);

return (
  <div className="relative w-full h-full min-h-0">
    {/* رَپر ReactFlow با عرض/ارتفاع کامل */}
    <div style={{ width: "100%", height: "100%" }}>
      {/* نوار ابزار شناور داخل کانواس */}
      <div className="canvas-toolbar">
        <button onClick={doSave} disabled={busySave} className="btn" type="button">
          {busySave ? "Saving…" : "Save"}
        </button>
        <button onClick={doTrigger} disabled={busyTrig} className="btn primary" type="button">
          {busyTrig ? "…" : "Trigger"}
        </button>
      </div>

      <ReactFlow
        className="w-full h-full"
        nodeTypes={nodeTypes}
        nodes={nodes}
        edges={edges}
        onInit={(inst) => (rf.current = inst)}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onPaneClick={onPaneClick}
        onEdgeDoubleClick={onEdgeDoubleClick}
        onSelectionChange={onSelectionChange}
        onNodeContextMenu={onNodeContextMenu}
        fitView
        proOptions={proOptions}
        defaultEdgeOptions={defaultEdgeOptions}
        snapToGrid
        snapGrid={[16, 16]}
        elevateEdgesOnSelect
        elevateNodesOnSelect
        selectionOnDrag
      >
        {/* Inspector */}
        <Panel className="rf-panel" position="top-right">
          {selectedEdge ? (
            <div className="rounded-xl border bg-white/95 backdrop-blur px-3 py-2 shadow-sm w-[260px]">
              <div className="text-xs text-gray-500 mb-2">ویرایش اتصال</div>
              <div className="text-[11px] text-gray-600 mb-1">ID: {selectedEdge.id}</div>
              <div className="text-[11px] text-gray-600 mb-2">
                {selectedEdge.source} → {selectedEdge.target}
              </div>

              <label className="text-[11px] text-gray-600">لیبل:</label>
              <input
                className="w-full border rounded px-2 py-1 text-sm mb-2"
                dir="rtl"
                value={String(selectedEdge.label ?? "")}
                onChange={(e) => updateEdgeLabel(selectedEdge.id, e.target.value)}
                placeholder="لیبل اتصال…"
              />

              <div className="text-[11px] text-gray-600 mb-1">شاخه‌ی شرط (اختیاری):</div>
              <div className="flex gap-2 mb-2">
                <button
                  type="button"
                  className={`px-2 py-1 text-xs rounded border ${selectedEdge.sourceHandle === "yes" ? "bg-emerald-50 border-emerald-300" : ""}`}
                  onClick={() => updateEdgeBranch(selectedEdge.id, "yes")}
                >
                  yes
                </button>
                <button
                  type="button"
                  className={`px-2 py-1 text-xs rounded border ${selectedEdge.sourceHandle === "no" ? "bg-rose-50 border-rose-300" : ""}`}
                  onClick={() => updateEdgeBranch(selectedEdge.id, "no")}
                >
                  no
                </button>
              </div>

              <button
                type="button"
                className="px-2 py-1 text-xs rounded border border-red-300 text-red-600"
                onClick={() => {
                  setEdges((eds) => eds.filter((e) => e.id !== selectedEdge.id));
                  setSelectedEdgeId(null);
                }}
              >
                حذف Edge
              </button>
            </div>
          ) : selectedNode ? (
            <div className="rounded-xl border bg-white/95 backdrop-blur px-3 py-2 shadow-sm w-[260px]">
              <div className="text-xs text-gray-500 mb-2">ویرایش نود</div>
              <div className="text-[11px] text-gray-600 mb-1">ID: {selectedNode.id}</div>
              <div className="text-[11px] text-gray-600 mb-2">Type: {selectedNode.type}</div>

              <input
                className="w-full border rounded px-2 py-1 text-sm"
                dir="rtl"
                value={selectedNode.data?.label ?? ""}
                onChange={(e) => updateNodeLabel(selectedNode.id, e.target.value)}
                placeholder="لیبل نود…"
              />

              <div className="flex gap-2 mt-2">
                <button
                  type="button"
                  className="px-2 py-1 text-xs rounded border"
                  onClick={() =>
                    setNodes((nds) => nds.map((n) => (n.id === selectedNode.id ? { ...n, selected: false } : n)))
                  }
                >
                  عدم انتخاب
                </button>
                <button
                  type="button"
                  className="px-2 py-1 text-xs rounded border border-red-300 text-red-600"
                  onClick={() => {
                    setNodes((nds) => nds.filter((n) => n.id !== selectedNode.id));
                    setEdges((eds) => eds.filter((e) => e.source !== selectedNode.id && e.target !== selectedNode.id));
                    setSelectedId(null);
                  }}
                >
                  حذف
                </button>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border bg-white/90 px-3 py-2 text-xs text-gray-500">هیچ موردی انتخاب نشده</div>
          )}
        </Panel>

        <Background variant="dots" gap={22} size={1} color="#E2E8F0" />
        <MiniMap />
        <Controls />
      </ReactFlow>
    </div>

    {/* کانتکست‌منو (کلیک راست) */}
    {ctx && (
      <div
        className="absolute z-40 rounded-lg border bg-white shadow"
        style={{ left: ctx.x, top: ctx.y }}
      >
        <button
          type="button"
          className="block w-full text-right px-3 py-1 text-sm hover:bg-gray-50"
          onClick={() => {
            const n = nodes.find((x) => x.id === ctx.nodeId);
            if (!n) return;
            const next = window.prompt("لیبل جدید:", n.data?.label ?? "");
            if (next !== null) updateNodeLabel(n.id, next);
            setCtx(null);
          }}
        >
          Rename
        </button>

        <button
          type="button"
          className="block w-full text-right px-3 py-1 text-sm hover:bg-gray-50"
          onClick={() => {
            const n = nodes.find((x) => x.id === ctx.nodeId);
            if (!n) return;
            const clone: Node = {
              ...n,
              id: `n-${Date.now()}`,
              position: { x: n.position.x + 40, y: n.position.y + 40 },
              selected: false,
            };
            setNodes((nds) => [...nds, clone]);
            setCtx(null);
          }}
        >
          Duplicate
        </button>

        <button
          type="button"
          className="block w-full text-right px-3 py-1 text-sm text-red-600 hover:bg-red-50"
          onClick={() => {
            setNodes((nds) => nds.filter((n) => n.id !== ctx.nodeId));
            setEdges((eds) => eds.filter((e) => e.source !== ctx.nodeId && e.target !== ctx.nodeId));
            if (selectedId === ctx.nodeId) setSelectedId(null);
            setCtx(null);
          }}
        >
          Delete
        </button>
      </div>
    )}
  </div>
);
}
