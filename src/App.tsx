// src/App.tsx
import React from "react";
import JourneyCanvas from "./components/JourneyCanvas";
import ErrorBoundary from "./components/ErrorBoundary";
import HealthBadge from "./components/HealthBadge";
import { Toaster } from "react-hot-toast";

export default function App() {
  return (
    <ErrorBoundary>
      <div dir="rtl" className="min-h-screen bg-gray-50 text-gray-900">
        <div className="w-full bg-white border-b">
          <div className="mx-auto max-w-7xl p-3 flex items-center justify-between">
            <div className="font-bold">اتوماسیون مارکتینگ فارسی</div>
            <Toaster position="top-right" />
            <HealthBadge />
          </div>
        </div>
        <div className="mx-auto max-w-7xl p-4">
          <JourneyCanvas />
        </div>
      </div>
    </ErrorBoundary>
  );
}


