import React, { useMemo } from "react";
import { useReactFlow } from "reactflow";
import { useSelectedNode } from "../contexts/SelectedNodeContext";

export default function NodeInspector() {
  const { selectedId, setSelectedId } = useSelectedNode();
  const rf = useReactFlow();

  const node = useMemo(() => {
    if (!selectedId) return null;
    return rf.getNodes().find((n) => n.id === selectedId) ?? null;
  }, [selectedId, rf]);

  if (!node) {
    return (
      <div style={{ padding: 12, color: "#666", fontSize: 12 }}>
        هیچ نودی انتخاب نشده است.
      </div>
    );
  }

  const updateLabel = (val: string) => {
    rf.setNodes((nds) =>
      nds.map((n) => (n.id === node.id ? { ...n, data: { ...n.data, label: val } } : n))
    );
  };

  const removeNode = () => {
    const id = node.id;
    rf.setNodes((nds) => nds.filter((n) => n.id !== id));
    rf.setEdges((eds) => eds.filter((e) => e.source !== id && e.target !== id));
    setSelectedId(null);
  };

  return (
    <div style={{ padding: 12, display: "grid", gap: 10 }}>
      <div style={{ fontWeight: 600, fontSize: 13 }}>ویژگی‌های نود</div>

      <div style={{ fontSize: 12, color: "#444" }}>
        <div><b>ID:</b> {node.id}</div>
        <div><b>Type:</b> {node.type ?? "default"}</div>
      </div>

      <label style={{ fontSize: 12 }}>
        لیبل
        <input
          value={node.data?.label ?? ""}
          onChange={(e) => updateLabel(e.target.value)}
          placeholder="Label…"
          dir="rtl"
          style={{
            width: "100%",
            marginTop: 6,
            padding: "6px 8px",
            border: "1px solid #ddd",
            borderRadius: 8,
            fontSize: 12,
          }}
        />
      </label>

      <button
        onClick={removeNode}
        style={{
          marginTop: 6,
          padding: "8px 10px",
          borderRadius: 8,
          border: "1px solid #f2dada",
          background: "#fff5f5",
          color: "#b82a2a",
          fontSize: 12,
          cursor: "pointer",
        }}
      >
        حذف نود
      </button>
    </div>
  );
}
