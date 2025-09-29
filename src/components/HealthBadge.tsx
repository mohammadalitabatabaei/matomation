// src/components/HealthBadge.tsx
import { useEffect, useState } from "react";
import { health } from "../api";

export default function HealthBadge() {
  const [ok, setOk] = useState<boolean | null>(null);
  useEffect(() => {
    health().then(() => setOk(true)).catch(() => setOk(false));
  }, []);
  return (
    <div style={{ fontFamily: "sans-serif", fontSize: 12, marginBottom: 8 }}>
      API Health:{" "}
      <span style={{ color: ok ? "green" : ok === false ? "crimson" : "gray" }}>
        {ok === null ? "…" : ok ? "OK ✅" : "DOWN ❌"}
      </span>
    </div>
  );
}
