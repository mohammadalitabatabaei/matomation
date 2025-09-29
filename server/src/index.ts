import express from "express";
import cors from "cors";
import { PrismaClient } from "@prisma/client";
import { Queue, Worker } from "bullmq";
import IORedis from "ioredis";

const app = express();
app.use(cors());
app.use(express.json());

const prisma = new PrismaClient();
const redis = new IORedis(process.env.REDIS_URL || "redis://localhost:6379");
const queue = new Queue("pma:journey", { connection: redis });

// Worker نمونه: هر  job فقط یک لاگ می‌نویسد
const worker = new Worker(
  "pma:journey",
  async (job) => {
    const { journeyId, note } = job.data || {};
    await prisma.log.create({
      data: {
        journeyId: String(journeyId || "unknown"),
        level: "info",
        message: String(note || "job processed")
      }
    });
  },
  { connection: redis }
);

// ----- Routes -----
const r = express.Router();

// Health
r.get("/health", async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ ok: true, db: "ok", time: new Date().toISOString() });
  } catch (e) {
    res.status(500).json({ ok: false, error: "db" });
  }
});

// Segments
r.get("/segments", async (_req, res) => {
  const list = await prisma.segment.findMany({ orderBy: { createdAt: "desc" } });
  res.json(list);
});
r.post("/segments", async (req, res) => {
  const { name } = req.body || {};
  if (!name) return res.status(400).json({ error: "name required" });
  const seg = await prisma.segment.create({ data: { name } });
  res.json(seg);
});

// Templates
r.get("/templates", async (_req, res) => {
  const list = await prisma.template.findMany({ orderBy: { createdAt: "desc" } });
  res.json(list);
});
r.post("/templates", async (req, res) => {
  const { channel, title, body } = req.body || {};
  const t = await prisma.template.create({ data: { channel, title, body } });
  res.json(t);
});

// Journeys
r.get("/journeys/:id", async (req, res) => {
  const j = await prisma.journey.findUnique({ where: { id: req.params.id } });
  if (!j) return res.status(404).json({ error: "not found" });
  res.json(j);
});
r.post("/journeys", async (req, res) => {
  const { name, nodes, edges } = req.body || {};
  if (!name || !nodes) return res.status(400).json({ error: "name and nodes required" });
  const j = await prisma.journey.create({ data: { name, nodes, edges } });
  res.json(j);
});
r.put("/journeys/:id", async (req, res) => {
  const { name, nodes, edges } = req.body || {};
  const j = await prisma.journey.update({
    where: { id: req.params.id },
    data: { name, nodes, edges }
  });
  res.json(j);
});

// Journey state (ساده)
r.get("/journeys/:id/state", async (req, res) => {
  res.json({ id: req.params.id, status: "idle", lastCheck: new Date().toISOString() });
});

// Logs
r.get("/journeys/:id/logs", async (req, res) => {
  const limit = Number(req.query.limit || 100);
  const items = await prisma.log.findMany({
    where: { journeyId: req.params.id },
    orderBy: { ts: "desc" },
    take: limit
  });
  res.json({ items });
});

// Trigger job (نمونه)
r.post("/journeys/:id/trigger", async (req, res) => {
  await queue.add("run", { journeyId: req.params.id, note: "manual trigger" });
  res.json({ ok: true });
});

app.use("/api/v1", r);

const port = Number(process.env.PORT || 3000);
app.listen(port, () => console.log("API listening on http://localhost:" + port));
