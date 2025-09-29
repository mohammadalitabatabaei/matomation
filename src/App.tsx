// src/App.tsx
import React from "react";
import { ReactFlowProvider } from "reactflow";
import { Toaster } from "react-hot-toast";
import ErrorBoundary from "./components/ErrorBoundary";
import HealthBadge from "./components/HealthBadge";
import JourneyCanvas from "./components/JourneyCanvas";
import JourneyLogs from "./components/JourneyLogs";
import { SelectedNodeProvider } from "./contexts/SelectedNodeContext";

export default function App() {
  return (
    <ErrorBoundary>
      <div dir="rtl" style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
        <header
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "12px 16px",
            borderBottom: "1px solid #eee",
            background: "#fff",
          }}
        >
          <h1 style={{ margin: 0, fontSize: 18 }}>PMA</h1>
          <HealthBadge />
        </header>

        <main className="flex-1 min-h-0 grid grid-cols-[1fr_360px] gap-3 p-3">
          {/* ستون بوم (ارتفاع صریح لازم برای ReactFlow) */}
          <div className="min-h-0 h-[calc(100vh-90px)]">
            <ReactFlowProvider>
              <SelectedNodeProvider>
                <JourneyCanvas />
              </SelectedNodeProvider>
            </ReactFlowProvider>
          </div>

          {/* ستون لاگ‌ها */}
          <aside className="min-h-0 h-[calc(100vh-90px)] border rounded-lg overflow-auto p-2 bg-white">
            <JourneyLogs />
          </aside>
        </main>

        <Toaster position="top-center" />
      </div>
    </ErrorBoundary>
  );
}
