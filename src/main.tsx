// src/main.tsx
import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App"; // پسوند لازم نیست
import "./index.css";    // اگر Tailwind داری همین بمونه

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
