// src/components/HealthBadge.tsx
import { useEffect, useState } from "react";
import { API_BASE, ping } from "../lib/api";

export default function HealthBadge() {
  const [ok, setOk] = useState<boolean | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        await ping();
        if (alive) setOk(true);
      } catch {
        if (alive) setOk(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const color =
    ok === null ? "bg-gray-400" : ok ? "bg-green-500" : "bg-red-500";
  const label =
    ok === null ? "CHECKING..." : ok ? "API OK" : "HEALTH HTTP 404";

  return (
    <div className={`inline-flex items-center gap-2 px-2.5 py-1 rounded text-white text-xs ${color}`}>
      <span>{label}</span>
      <span className="opacity-80">({API_BASE})</span>
    </div>
  );
}
