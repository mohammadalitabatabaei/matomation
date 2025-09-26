// src/components/JourneyLogs.tsx
import React, { useEffect, useState, useCallback } from "react";
import { listJourneyLogs } from "../lib/api";


type Props = { journeyId?: string };

export default function JourneyLogs({ journeyId }: Props) {
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    if (!journeyId) return;
    setLoading(true);
    try {
      const data = await listJourneyLogs(journeyId, 100);

      setRows(data);
    } catch (e) {
      // eslint-disable-next-line no-console
      console.warn("log fetch failed", e);
    } finally {
      setLoading(false);
    }
  }, [journeyId]);

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 5000);
    return () => clearInterval(t);
  }, [refresh]);

  return (
    <div className="rounded-xl border p-3 mt-4">
      <div className="text-xs uppercase tracking-wide text-gray-500 mb-1">
        Logs
      </div>
      <button
        className="mb-2 text-xs px-2 py-1 rounded border hover:bg-gray-50"
        onClick={refresh}
        disabled={loading}
      >
        {loading ? "Loading..." : "Refresh"}
      </button>

      <div className="space-y-2 max-h-[220px] overflow-auto">
        {rows.length === 0 && (
          <div className="text-xs text-gray-500">لاگی وجود ندارد.</div>
        )}
        {rows.map((r, i) => (
          <div
  key={r.id ?? r._id ?? i}
  className="text-xs border rounded p-2 bg-white/50"
  title={String(r.createdAt ?? r.ts ?? r.time ?? "")}
>
  <div className="text-[11px] text-gray-500">
    {new Date(r.createdAt ?? r.ts ?? r.time ?? Date.now()).toLocaleString()}
  </div>
  <div className="font-mono break-all">
    {r.level ? `[${r.level}] ` : ""}
    {r.message ?? r.msg ?? JSON.stringify(r)}
  </div>
</div>

        ))}
      </div>
    </div>
  );
}
