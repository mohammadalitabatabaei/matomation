// src/index.ts
import "dotenv/config";
import Fastify from "fastify";
import cors from "@fastify/cors";
import multipart from "@fastify/multipart";
import journeysRoutes from "./routes/journeys";
import customersRoutes from "./routes/customers";
import segmentsRoutes from "./routes/segments";
import templatesRoutes from "./routes/templates";


const app = Fastify({ logger: true });

await app.register(cors, {
  origin: (origin, cb) => cb(null, true),
  methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
});
await app.register(multipart, { attachFieldsToBody: false });

app.get("/api/v1/health", async () => ({ ok: true }));

await app.register(journeysRoutes);
await app.register(customersRoutes);
await app.register(segmentsRoutes); // ✅ جدید
await app.register(templatesRoutes);

const PORT = Number(process.env.PORT ?? 3030);
app
  .listen({ port: PORT, host: "0.0.0.0" })
  .then(() => console.log(`API on http://127.0.0.1:${PORT}`))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
