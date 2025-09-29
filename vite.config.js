import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

function mockApiPlugin() {
  // حافظه‌ی داخل Dev Server (با ری‌استارت پاک می‌شود)
  const store = {
    segments: [
      { id: "all-users", name: "تمام کاربران" },
      { id: "active-30d", name: "فعال 30 روز اخیر" }
    ],
    templates: [
      { id: "tpl-sms-1", channel: "sms", body: "سلام {{name}}!" },
      { id: "tpl-push-1", channel: "push", title: "خبر خوب!", body: "تخفیف ویژه امروز" }
    ],
    journeys: {
      "cmfthj4vq00028qecth21gqug": {
        id: "cmfthj4vq00028qecth21gqug",
        name: "نمونه Journey",
        nodes: [
          { id: "start", type: "input", position: { x: 80, y: 80 }, data: { label: "شروع" } },
          { id: "sms1", position: { x: 300, y: 220 }, data: { label: "ارسال SMS خوش‌آمد" } },
          { id: "end", type: "output", position: { x: 520, y: 360 }, data: { label: "پایان" } }
        ],
        edges: [
          { id: "e1", source: "start", target: "sms1", animated: true },
          { id: "e2", source: "sms1", target: "end" }
        ]
      }
    },
    // فقط آرایهٔ ساده؛ تایپ‌نویسی TS حذف شد
    logs: [],
    healthOk: true
  };

  const readBody = async (req) =>
    await new Promise((resolve) => {
      let data = "";
      req.on("data", (c) => (data += c));
      req.on("end", () => {
        try {
          resolve(data ? JSON.parse(data) : {});
        } catch {
          resolve({});
        }
      });
    });

  return {
    name: "mock-api",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = req.url || "";
        if (!url.startsWith("/api/v1")) return next();

        const ok = (data, status = 200) => {
          res.statusCode = status;
          res.setHeader("Content-Type", "application/json; charset=utf-8");
          res.end(JSON.stringify(data));
        };

        // HEALTH
        if (req.method === "GET" && url === "/api/v1/health") {
          return ok({ ok: store.healthOk, time: new Date().toISOString() });
        }

        // SEGMENTS / TEMPLATES
        if (req.method === "GET" && url === "/api/v1/segments") {
          return ok(store.segments);
        }
        if (req.method === "GET" && url === "/api/v1/templates") {
          return ok(store.templates);
        }

        // JOURNEYS
        const jMatch = url.match(/^\/api\/v1\/journeys\/([^\/\?]+)(?:\?.*)?$/);
        const logsMatch = url.match(/^\/api\/v1\/journeys\/([^\/\?]+)\/logs(?:\?.*)?$/);
        const stateMatch = url.match(/^\/api\/v1\/journeys\/([^\/\?]+)\/state(?:\?.*)?$/);
        const triggerMatch = url.match(/^\/api\/v1\/journeys\/([^\/\?]+)\/trigger(?:\?.*)?$/);

        if (req.method === "GET" && jMatch) {
          const id = decodeURIComponent(jMatch[1]);
          const j = store.journeys[id];
          if (!j) return ok({ error: "not found" }, 404);
          return ok(j);
        }

        if (req.method === "POST" && url === "/api/v1/journeys") {
          const body = await readBody(req);
          const id = Math.random().toString(36).slice(2);
          const j = {
            id,
            name: (body && body.name) || "Journey",
            nodes: (body && body.nodes) || [],
            edges: (body && body.edges) || []
          };
          store.journeys[id] = j;
          store.logs.unshift({
            journeyId: id,
            ts: new Date().toISOString(),
            level: "info",
            message: "Journey created"
          });
          return ok(j, 201);
        }

        if (req.method === "PUT" && jMatch) {
          const id = decodeURIComponent(jMatch[1]);
          const body = await readBody(req);
          if (!store.journeys[id]) return ok({ error: "not found" }, 404);
          const old = store.journeys[id];
          store.journeys[id] = {
            ...old,
            name: body && body.name != null ? body.name : old.name,
            nodes: body && body.nodes != null ? body.nodes : old.nodes,
            edges: body && body.edges != null ? body.edges : old.edges
          };
          store.logs.unshift({
            journeyId: id,
            ts: new Date().toISOString(),
            level: "info",
            message: "Journey updated"
          });
          return ok(store.journeys[id]);
        }

        if (req.method === "POST" && triggerMatch) {
          const id = decodeURIComponent(triggerMatch[1]);
          if (!store.journeys[id]) return ok({ error: "not found" }, 404);
          store.logs.unshift({
            journeyId: id,
            ts: new Date().toISOString(),
            level: "info",
            message: "manual trigger"
          });
          return ok({ ok: true });
        }

        if (req.method === "GET" && stateMatch) {
          const id = decodeURIComponent(stateMatch[1]);
          return ok({ id, status: "idle", lastCheck: new Date().toISOString() });
        }

        if (req.method === "GET" && logsMatch) {
          const id = decodeURIComponent(logsMatch[1]);
          const items = store.logs.filter((l) => l.journeyId === id).slice(0, 100);
          return ok({ items });
        }

        // Fallback
        return ok({ error: "Not Found (mock)" }, 404);
      });
    }
  };
}

module.exports = {
  plugins: [react()],
  server: { port: 5173, open: false }
};


export default defineConfig({
  plugins: [react()],
  server: { port: 5173, open: false },
});

resolve: { dedupe: ["react", "react-dom"] }
