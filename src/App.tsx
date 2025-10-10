// src/App.tsx
import React from "react";
import { NavLink, Navigate, Route, Routes } from "react-router-dom";
import { ReactFlowProvider } from "reactflow";
import { Toaster } from "react-hot-toast";
import ErrorBoundary from "./components/ErrorBoundary";
import HealthBadge from "./components/HealthBadge";
import JourneyCanvas from "./components/JourneyCanvas";
import JourneyLogs from "./components/JourneyLogs";
import CampaignBuilder from "./components/CampaignBuilder";
import { SelectedNodeProvider } from "./contexts/SelectedNodeContext";
import "./styles/app-layout.css";

function JourneyBuilderView() {
  return (
    <main className="journey-layout">
      <div className="journey-canvas-panel">
        <ReactFlowProvider>
          <JourneyCanvas />
        </ReactFlowProvider>
      </div>
      <aside className="journey-log-panel">
        <JourneyLogs />
      </aside>
    </main>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <SelectedNodeProvider>
        <div dir="rtl" className="app-shell">
          <header className="app-header">
            <div className="app-brand">
              <h1>PMA</h1>
              <nav className="app-nav">
                <NavLink
                  to="/journeys"
                  className={({ isActive }) =>
                    isActive ? "app-nav-link active" : "app-nav-link"
                  }
                >
                  Journey Builder
                </NavLink>
                <NavLink
                  to="/campaigns"
                  className={({ isActive }) =>
                    isActive ? "app-nav-link active" : "app-nav-link"
                  }
                >
                  One-time Campaigns
                </NavLink>
              </nav>
            </div>
            <HealthBadge />
          </header>

          <div className="app-content">
            <Routes>
              <Route path="/journeys" element={<JourneyBuilderView />} />
              <Route path="/campaigns" element={<CampaignBuilder />} />
              <Route path="*" element={<Navigate to="/journeys" replace />} />
            </Routes>
          </div>

          <Toaster position="top-center" />
        </div>
      </SelectedNodeProvider>
    </ErrorBoundary>
  );
}
