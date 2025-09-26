import React from 'react';

export const SectionTitle: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="text-xs uppercase tracking-wide text-gray-500 mb-1">{children}</div>
);

export const Badge: React.FC<{ color?: "green" | "red" | "gray"; children: React.ReactNode }> = ({
  color = "gray",
  children,
}) => {
  const map: Record<string, string> = {
    green: "bg-green-100 text-green-800",
    red: "bg-red-100 text-red-800",
    gray: "bg-gray-100 text-gray-800",
  };
  return (
    <span className={`px-2 py-0.5 rounded text-[11px] ${map[color]}`}>{children}</span>
  );
};
