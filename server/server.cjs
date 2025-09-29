// server/server.cjs
const path = require("path");
const fs = require("fs");
const express = require("express");
const cors = require("cors");
const bodyParser = require("body-parser");

const PORT = process.env.PORT ? Number(process.env.PORT) : 8787;
const app = express();
app.use(cors());
app.use(bodyParser.json({ limit: "2mb" }));

// --------- فایل داده‌ها ----------
const DATA_DIR = path.join(__dirname, "data");
const DB_FILE = path.join(DATA_DIR, "db.json");

function ensureDb() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DB_FILE)) {
    const seed = {
      segments: [
        { id: "all", name: "All Users" },
        { id: "vip", name: "VIP" },
      ],
      templates: [
        { id: "welcome-email", type: "email", name: "ایمیل خوش‌آمد" },
        { id: "welcome-sms", type: "sms", name: "SMS خوش‌آمد" },
      ],
      journeys: {},
      logs: {},
      state: {},
    };
    fs.writeFileSync(DB_FILE, JSON.stringify(seed, null, 2), "utf-8");
  }
}

function readDb() {
  ensureDb();
  return JSON.parse(fs.readFileSync(DB_FILE, "utf-8"));
}

function writeDb(db) {
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), "utf-8");
}

function nowTs() {
  return new Date().toISOString();
}

// یک سناریوی پیش‌فرض اگر چیزی نبود
function defaultJourney(id = "cmfthj4vq00028qecth21gqug") {
  return {
    id,
    name: "Welcome Journey",
    nodes: [
      { id: "in", type: "input", data: { label: "شروع" }, position: { x: 100, y: 180 } },
      { id: "email1", type: "email", data: { label: "ایمیل خوش‌آمد" }, position: { x: 380, y: 160 } },
      { id: "cond1", type: "condition", data: { label: "Is VIP?" }, position: { x: 650, y: 160 } },
      { id: "split1", type: "split", data: { label: "A/B 50-50" }, position: { x: 840, y: 160 } },
      { id: "out", type: "output", data: { label: "پایان" }, position: { x: 1060, y: 180 } },
    ],
    edges: [
      { id: "e1", source: "in", target: "email1", animated: true },
      { id: "e2", source: "email1", target: "cond1", animated: true },
      { id: "e3", source: "cond1", target: "split1", animated: true, sourceHandle: "true" },
      { id: "e4", source: "split1", target: "out", animated: true },
    ],
    updatedAt: nowTs(),
  };
}

// --------- Routes API ----------
const base = "/api/v1";

app.get(`${base}/health`, (req, res) => {
  res.json({ ok: true, ts: nowTs(), service: "PMA API" });
});

app.get(`${base}/segments`, (req, res) => {
  const db = readDb();
  res.json(db.segments || []);
});

app.get(`${base}/templates`, (req, res) => {
  const db = readDb();
  res.json(db.templates || []);
});

app.get(`${base}/journeys/:id`, (req, res) => {
  const { id } = req.params;
  const db = readDb();
  const j = db.journeys[id] || defaultJourney(id);
  // اگر نبود در DB، با پیش‌فرض ذخیره کن که پایدار شود
  if (!db.journeys[id]) {
    db.journeys[id] = j;
    db.logs[id] = db.logs[id] || [];
    db.state[id] = db.state[id] || { status: "idle", ts: nowTs() };
    writeDb(db);
  }
  res.json(j);
});

app.get(`${base}/journeys/:id/state`, (req, res) => {
  const { id } = req.params;
  const db = readDb();
  const st = db.state[id] || { status: "idle", ts: nowTs() };
  res.json(st);
});

app.get(`${base}/journeys/:id/logs`, (req, res) => {
  const { id } = req.params;
  const limit = Math.max(1, Math.min(Number(req.query.limit || 50), 200));
  const db = readDb();
  const logs = (db.logs[id] || []).slice(-limit);
  res.json(logs);
});

app.post(`${base}/journeys/:id/save`, (req, res) => {
  const { id } = req.params;
  const { name, nodes, edges } = req.body || {};
  const db = readDb();
  const j = db.journeys[id] || defaultJourney(id);
  j.name = name || j.name;
  j.nodes = Array.isArray(nodes) ? nodes : j.nodes;
  j.edges = Array.isArray(edges) ? edges : j.edges;
  j.updatedAt = nowTs();
  db.journeys[id] = j;

  db.logs[id] = db.logs[id] || [];
  db.logs[id].push({ ts: nowTs(), level: "INFO", msg: "journey updated" });

  writeDb(db);
  res.json({ ok: true, savedAt: j.updatedAt });
});

app.post(`${base}/journeys/:id/trigger`, (req, res) => {
  const { id } = req.params;
  const db = readDb();

  db.state[id] = { status: "running", ts: nowTs() };
  db.logs[id] = db.logs[id] || [];
  db.logs[id].push({ ts: nowTs(), level: "INFO", msg: "triggered" });
  writeDb(db);

  // شبیه‌سازی اجرای کوتاه
  setTimeout(() => {
    const db2 = readDb();
    db2.logs[id].push({ ts: nowTs(), level: "INFO", msg: "completed" });
    db2.state[id] = { status: "idle", ts: nowTs() };
    writeDb(db2);
  }, 1200);

  res.json({ ok: true, startedAt: nowTs() });
});

// --------- Start ----------
app.listen(PORT, () => {
  console.log(`PMA API running on http://localhost:${PORT}${base}`);
});
