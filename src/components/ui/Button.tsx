import React from 'react';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  tone?: "primary" | "danger" | "ghost";
}

export const Button: React.FC<ButtonProps> = ({ 
  children, 
  tone = "primary", 
  className = "", 
  ...props 
}) => {
  const cls =
    tone === "primary"
      ? "bg-blue-600 hover:bg-blue-700 text-white"
      : tone === "danger"
      ? "bg-red-600 hover:bg-red-700 text-white"
      : "bg-gray-100 hover:bg-gray-200 text-gray-900";
  return (
    <button
      {...props}
      className={`px-3 py-1.5 rounded-md text-sm transition ${cls} ${className}`}
    >
      {children}
    </button>
  );
};

export const Box: React.FC<{ title: string; subtitle?: string }> = ({ title, subtitle }) => {
  return (
    <div className="rounded-2xl shadow-md bg-white border border-gray-200 p-4 w-[320px]">
      <div className="text-sm text-gray-500 mb-1">{subtitle}</div>
      <div className="text-2xl font-extrabold text-gray-900">{title}</div>
    </div>
  );
};
