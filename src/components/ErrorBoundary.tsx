// src/components/ErrorBoundary.tsx
import React from "react";

type Props = { children: React.ReactNode };
type State = { hasError: boolean; error?: any };

export default class ErrorBoundary extends React.Component<Props, State> {
  state: State = { hasError: false, error: undefined };
  static getDerivedStateFromError(error: any) {
    return { hasError: true, error };
  }
  componentDidCatch(error: any, info: any) {
    console.error("ErrorBoundary caught:", error, info);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div dir="rtl" className="p-6">
          <div className="rounded-xl border-2 border-red-300 bg-red-50 p-4">
            <div className="font-bold text-red-800 mb-2">خطای اجرا در فرانت</div>
            <div className="text-xs text-red-700 whitespace-pre-wrap">
              {String(this.state.error?.message || this.state.error || "Unknown error")}
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
