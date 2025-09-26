// src/components/JourneysList.tsx
import React, { useEffect, useMemo, useState } from "react";
import { listJourneys, createJourney } from "../lib/api";
import type { JourneyRow } from "../lib/api";

const LS_CURRENT_ID = "pma_current_journey_id";

export default function JourneysList({
  onSelect,
  onAfterChange,
}: {
  onSelect: (id: string) => void;
  onAfterChange?: () => void;
}) {
  const [items, setItems] = useState<JourneyRow[]>([]);
  const [query, setQuery] = useState("");

  async function refresh() {
    const rows = await listJourneys();
    setItems(rows);
  }
  useEffect(() => {
    refresh().catch(console.error);
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (j) =>
        (j.name || "").toLowerCase().includes(q) ||
        (j.tags || []).join(" ").toLowerCase().includes(q)
    );
  }, [items, query]);

  function setCurrent(id: string) {
    try {
      localStorage.setItem(LS_CURRENT_ID, id);
    } catch {}
    onSelect(id);
  }

  async function createNew() {
    const j = await createJourney("جرنی جدید", []);
    setItems((prev) => [j, ...prev]);
    setCurrent(j.id);
    onAfterChange?.();
  }

  return (
    <div className="w-72 rounded-lg border bg-white p-3 shadow-sm space-y-3">
      <div className="flex items-center justify-between">
        <div className="text-sm font-bold">جرنی‌ها</div>
        <button
          onClick={createNew}
          className="rounded-lg bg-gray-900 text-white px-3 py-1.5 text-xs"
        >
          + ساخت جدید
        </button>
      </div>
      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="جستجو نام/تگ"
        className="w-full rounded-lg border px-3 py-2 text-sm"
      />
      <div className="space-y-2 max-h-[560px] overflow-auto">
        {filtered.map((j) => (
          <div key={j.id} className="rounded-lg border p-2">
            <div className="flex items-center justify-between">
              <div className="text-sm font-bold truncate mr-1">{j.name}</div>
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-gray-100">
                {faStatus(j.status)}
              </span>
            </div>
            <div className="mt-1 flex flex-wrap gap-1">
              {(j.tags || []).map((t) => (
                <span
                  key={t}
                  className="text-[10px] px-2 py-0.5 rounded-full bg-gray-50 border"
                >
                  {t}
                </span>
              ))}
            </div>
            <div className="mt-2 flex gap-2">
              <button
                onClick={() => setCurrent(j.id)}
                className="text-xs rounded border px-2 py-1"
              >
                باز کردن
              </button>
              <button
                disabled
                className="text-xs rounded border px-2 py-1 opacity-50 cursor-not-allowed"
              >
                کپی
              </button>
              <button
                disabled
                className="text-xs rounded border px-2 py-1 text-red-600 opacity-50 cursor-not-allowed"
              >
                حذف
              </button>
            </div>
            {j.scheduleAt && (
              <div className="mt-1 text-[11px] text-gray-500">
                اسکجول: {String(j.scheduleAt)}
              </div>
            )}
          </div>
        ))}
        {filtered.length === 0 && (
          <div className="text-xs text-gray-500">جرنی‌ای یافت نشد.</div>
        )}
      </div>
    </div>
  );
}

function faStatus(s: JourneyRow["status"]) {
  if (s === "DRAFT") return "Draft";
  if (s === "SCHEDULED") return "Scheduled";
  if (s === "RUNNING") return "Running";
  return "Stopped";
}

export function flowKey(journeyId: string) {
  return `pma_flow_v1_${journeyId}`;
}
export function getCurrentJourneyId() {
  try {
    return localStorage.getItem(LS_CURRENT_ID) || null;
  } catch {
    return null;
  }
}
