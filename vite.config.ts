// vite.config.ts
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

// توضیح: فرانت همیشه به /api/v1/* می‌زند (طبق api.ts).
// این پروکسی /api را حذف می‌کند، پس:
//   /api/v1/*  ->  /v1/*   (اگر بک‌اند /v1 دارد)
//   /api/health -> /health (اگر بک‌اند /health دارد)
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const API_TARGET = env.VITE_API_TARGET || "http://localhost:3000";

  return {
    plugins: [react()],
    server: {
      host: true,
      port: 5173,
      proxy: {
        "/api": {
          target: API_TARGET,
          changeOrigin: true,
          ws: true,
          secure: false,
          rewrite: (path) => path.replace(/^\/api/, ""),
          configure: (proxy) => {
            proxy.on("error", (err, req, res) => {
              console.error("[vite-proxy] error:", err?.message || err);
              if (!res.headersSent) {
                res.writeHead?.(500, { "Content-Type": "text/plain" });
              }
              res.end?.("Internal proxy error");
            });
            proxy.on("proxyReq", (proxyReq, req) => {
              console.log(`[vite-proxy] -> ${req.method} ${req.url}`);
            });
            proxy.on("proxyRes", (proxyRes, req) => {
              console.log(
                `[vite-proxy] <- ${req.method} ${req.url} :: ${proxyRes.statusCode}`
              );
            });
          },
        },
      },
    },
    // اختیاری: اگر vite preview استفاده می‌کنی، همین پروکسی را آنجا هم داشته باش
    preview: {
      host: true,
      port: 4173,
      proxy: {
        "/api": {
          target: API_TARGET,
          changeOrigin: true,
          ws: true,
          secure: false,
          rewrite: (path) => path.replace(/^\/api/, ""),
        },
      },
    },
  };
});
