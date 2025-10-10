// src/components/JourneyLogs.tsx
import { useEffect, useState } from "react";
import { listJourneyLogs } from "../api";

const DEFAULT_ID = "cmfthj4vq00028qecth21gqug";

export default function JourneyLogs({ journeyId = DEFAULT_ID }: { journeyId?: string }) {
  const [items, setItems] = useState<{ ts: string; level: string; message: string }[]>([]);

  useEffect(() => {
    let alive = true;
    const tick = async () => {
      try {
        const data = await listJourneyLogs(journeyId, 50);
        if (alive) setItems(Array.isArray(data) ? data : []);
      } catch {}
    };
    tick();
    const t = setInterval(tick, 1500);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [journeyId]);

  return (
    <div style={{ fontFamily: "monospace", fontSize: 12, background: "#0b1020", color: "#cde3ff", padding: 8, borderRadius: 8, height: 160, overflow: "auto" }}>
      {items.map((x, i) => (
        <div key={i}>
          <span style={{ opacity: 0.7 }}>{new Date(x.ts).toLocaleTimeString()}</span>{" "}
          <b>[{x.level.toUpperCase()}]</b> {x.message}
        </div>
      ))}
      {items.length === 0 && <div style={{ opacity: 0.6 }}>no logs…</div>}
    </div>
  );
}
