// src/routes/journeys.ts
import { FastifyInstance } from "fastify";
import { prisma } from "../lib/prisma";
import { journeyQueue, defaultJobOpts } from "../lib/redis";
import { buildWhere, type Rule } from "../lib/segmentWhere";

/* ---------- helpers: tags csv <-> array ---------- */
function tagsToCsv(tags?: string[]): string {
  return (tags ?? []).map((t) => t.trim()).filter(Boolean).join(",");
}
function csvToTags(csv?: string | null): string[] {
  return (csv ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}
  // --- Execution Logs ---
    async (req, reply) => {
    const { id } = req.params as { id: string };
    const limit = Number((req.query as any)?.limit ?? 50);
    const steps = await prisma.journeyStep.findMany({
      where: { instance: { journeyId: id } },
      orderBy: { createdAt: "desc" },
      take: Math.min(limit, 200),
      include: {
        instance: {
          select: {
            customer: {
              select: { id: true, firstName: true, lastName: true, email: true, phone: true, city: true }
            }
          }
        }
      }
    });
    return steps.map(s => ({
      id: s.id,
      createdAt: s.createdAt,
      nodeId: s.nodeId,
      type: s.type,
      status: s.status,
      meta: s.meta as any,
      customer: s.instance?.customer ?? null,
    }));
  };

export default async function journeysRoutes(app: FastifyInstance) {
  /* --------------------------------- List --------------------------------- */
  // لیست لاگ/استپ‌های اجرا (برای مشاهده‌ی تاریخچه اجراها)
// ---- Logs (synthetic from JourneyInstance & JourneyStep) --------------------
app.get("/api/v1/journeys/:id/logs", async (req, reply) => {
  const { id } = req.params as { id: string };
  const { limit, since } = (req.query as any) || {};

  const take = Math.min(Math.max(parseInt(limit ?? "100", 10) || 100, 1), 500);
  const sinceDate =
    since && !Number.isNaN(Date.parse(since)) ? new Date(since) : undefined;

  try {
    // صحت وجود جرنی
    const j = await prisma.journey.findUnique({ where: { id } });
    if (!j) return reply.code(404).send({ error: "journey not found" });

    // گام‌ها (JourneyStep)
    const steps = await prisma.journeyStep
      .findMany({
        where: {
          instance: { journeyId: id },
          ...(sinceDate ? { createdAt: { gt: sinceDate } } : {}),
        },
        orderBy: { createdAt: "asc" },
        take,
        select: {
          id: true,
          nodeId: true,
          kind: true,
          status: true,
          createdAt: true,
          instanceId: true,
        },
      })
      .catch(() => [] as any[]);

    // اینستنس‌ها (JourneyInstance) — تغییر وضعیت‌ها
    const instances = await prisma.journeyInstance
      .findMany({
        where: {
          journeyId: id,
          ...(sinceDate
            ? {
                OR: [
                  { createdAt: { gt: sinceDate } },
                  { updatedAt: { gt: sinceDate } },
                ],
              }
            : {}),
        },
        orderBy: { createdAt: "asc" },
        take,
        select: {
          id: true,
          status: true,
          createdAt: true,
          updatedAt: true,
          customerId: true,
        },
      })
      .catch(() => [] as any[]);

    // نگاشت به فرمت یکنواخت برای UI
    type Row = {
      ts: string;
      level: "info" | "warn" | "error" | string;
      msg: string;
      meta?: Record<string, any>;
    };

    const stepRows: Row[] = steps.map((s) => ({
      ts: new Date(s.createdAt).toISOString(),
      level: s.status === "FAILED" ? "error" : "info",
      msg: `step ${s.kind || "node"} (${s.nodeId || "?"}) → ${s.status}`,
      meta: { stepId: s.id, instanceId: s.instanceId },
    }));

    const instRows: Row[] = instances.map((ins) => ({
      ts: new Date((ins.updatedAt ?? ins.createdAt) as Date).toISOString(),
      level:
        ins.status === "EXITED" || ins.status === "COMPLETED"
          ? "info"
          : ins.status === "FAILED"
          ? "error"
          : "info",
      msg: `instance ${ins.id} → ${ins.status}`,
      meta: { customerId: ins.customerId },
    }));

    // ادغام + مرتب‌سازی + برش به limit
    const all = [...instRows, ...stepRows].sort(
      (a, b) => +new Date(a.ts) - +new Date(b.ts)
    );
    const sliced =
      all.length > take ? all.slice(all.length - take, all.length) : all;

    return reply.send(sliced);
  } catch (err) {
    req.log.error({ err, journeyId: id }, "logs endpoint failed");
    // حتی در صورت خطا، 200 با آرایه خالی می‌دهیم تا UI نپاشد
    return reply.code(200).send([]);
  }
});



  /* --------------------------------- Create -------------------------------- */
  app.post("/api/v1/journeys", async (req) => {
    const { name, tags } = (req.body as any) || {};
    const j = await prisma.journey.create({
      data: { name: name || "جرنی جدید", tagsCsv: tagsToCsv(tags), status: "DRAFT" },
    });
    return {
      id: j.id,
      name: j.name,
      tags: csvToTags(j.tagsCsv),
      status: j.status,
      scheduleAt: j.scheduleAt,
      updatedAt: j.updatedAt,
    };
  });

  /* ----------------------- Details + latest version ------------------------ */
  app.get("/api/v1/journeys/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const j = await prisma.journey.findUnique({ where: { id } });
    if (!j) return reply.code(404).send({ error: "journey not found" });

    const version = await prisma.journeyVersion.findFirst({
      where: { journeyId: id },
      orderBy: { createdAt: "desc" },
    });

    return {
      journey: {
        id: j.id,
        name: j.name,
        tags: csvToTags(j.tagsCsv),
        status: j.status,
        scheduleAt: j.scheduleAt,
        updatedAt: j.updatedAt,
      },
      version: version ? { nodes: version.nodes, edges: version.edges } : null,
    };
  });

/* ------------------------------- Update meta ----------------------------- */
app.put("/api/v1/journeys/:id", async (req, reply) => {
  const { id } = req.params as { id: string };
  const body = req.body as Partial<{
    name: string;
    tags: string[];
    status: "DRAFT" | "SCHEDULED" | "RUNNING" | "STOPPED";
    scheduleAt: string | null;
  }>;

  try {
    const j = await prisma.journey.update({
      where: { id },
      data: {
        name: body.name ?? undefined,
        tagsCsv: body.tags ? tagsToCsv(body.tags) : undefined,
        status: body.status ?? undefined,
        scheduleAt: body.scheduleAt
          ? new Date(body.scheduleAt)
          : body.scheduleAt === null
          ? null
          : undefined,
      },
    });

    // اگر SCHEDULED شد و زمان داده شد، جاب تأخیری بساز
    if (body.status === "SCHEDULED" && body.scheduleAt) {
      const when = new Date(body.scheduleAt).getTime();
      const delay = Math.max(0, when - Date.now());
      try {
        await journeyQueue.add(
          "journey:start",
          { journeyId: id },
          { delay, removeOnComplete: 100, removeOnFail: 100 }
        );
      } catch (e) {
        req.log.error({ err: e }, "schedule enqueue failed");
      }
    }

    return {
      id: j.id,
      name: j.name,
      tags: csvToTags(j.tagsCsv),
      status: j.status,
      scheduleAt: j.scheduleAt,
      updatedAt: j.updatedAt,
    };
  } catch {
    return reply.code(404).send({ error: "journey not found" });
  }
});


  /* ------------------------------ Save version ----------------------------- */
  app.post("/api/v1/journeys/:id/version", async (req, reply) => {
    const { id } = req.params as { id: string };
    const { nodes, edges } = (req.body as any) || {};
    if (!Array.isArray(nodes) || !Array.isArray(edges)) {
      return reply.code(400).send({ error: "nodes & edges required" });
    }
    const v = await prisma.journeyVersion.create({ data: { journeyId: id, nodes, edges } });
    return { id: v.id, createdAt: v.createdAt };
  });

  /* ---------------------------------- Start -------------------------------- */
  app.post("/api/v1/journeys/:id/start", async (req, reply) => {
    const { id } = req.params as { id: string };

    // تغییر وضعیت
    try {
      await prisma.journey.update({ where: { id }, data: { status: "RUNNING" } });
    } catch {
      return reply.code(404).send({ error: "journey not found" });
    }

    // متریک ذخیره‌ای همگن
    await prisma.journeyRunMetric.upsert({
      where: { journeyId: id },
      create: { journeyId: id, entered: 0, active: 0, exited: 0 },
      update: {},
    });

    // باید نسخهٔ گراف داشته باشیم
    const version = await prisma.journeyVersion.findFirst({
      where: { journeyId: id },
      orderBy: { createdAt: "desc" },
    });
    if (!version) return reply.code(400).send({ error: "Journey graph not found" });

    // اگر Trigger از نوع سگمنت است، اعضای سگمنت را enqueue کن
    let triggerNode: any | null = null;
    try {
      const nodes = (version.nodes as any[]) || [];
      triggerNode = nodes.find((n) => n.type === "trigger");
    } catch {
      triggerNode = null;
    }

    if (triggerNode && triggerNode.data?.kind === "segment") {
      const segId = triggerNode.data.segmentId as string | undefined;
      if (!segId) return reply.code(400).send({ error: "Trigger(kind=segment) needs segmentId" });

      const seg = await prisma.segment.findUnique({ where: { id: segId } });
      if (!seg) return reply.code(404).send({ error: "Segment not found" });

      const rules = (seg.rulesJson as Rule[]) || [];
      const where = buildWhere(rules);

      const customers = await prisma.customer.findMany({ where, select: { id: true } });
      for (const c of customers) {
        await journeyQueue.add("journey:enter", { journeyId: id, customerId: c.id }, defaultJobOpts);
      }
    }

    return { runId: `run_${Date.now()}` };
  });

  /* ---------------------------------- Stop --------------------------------- */
  app.post("/api/v1/journeys/:id/stop", async (req, reply) => {
    const { id } = req.params as { id: string };
    try {
      await prisma.journey.update({ where: { id }, data: { status: "STOPPED" } });
      return { ok: true };
    } catch {
      return reply.code(404).send({ error: "journey not found" });
    }
  });
  // باز-بارگذاری اعضای سگمنتِ Trigger و enqueue مجدد (بدون تغییر وضعیت)
app.post("/api/v1/journeys/:id/reseed", async (req, reply) => {
  const { id } = req.params as { id: string };

  const j = await prisma.journey.findUnique({ where: { id } });
  if (!j) return reply.code(404).send({ error: "journey not found" });

  // آخرین نسخه گراف
  const version = await prisma.journeyVersion.findFirst({
    where: { journeyId: id },
    orderBy: { createdAt: "desc" },
  });
  if (!version) return reply.code(400).send({ error: "Journey graph not found" });

  // پیدا کردن Trigger از نوع سگمنت
  let triggerNode: any | null = null;
  try {
    const nodes = (version.nodes as any[]) || [];
    triggerNode = nodes.find((n) => n.type === "trigger");
  } catch {
    triggerNode = null;
  }
  if (!triggerNode || triggerNode.data?.kind !== "segment") {
    return reply.code(400).send({ error: "Trigger(kind=segment) not found" });
  }

  const segId = triggerNode.data.segmentId as string | undefined;
  if (!segId) return reply.code(400).send({ error: "Trigger(kind=segment) needs segmentId" });

  const seg = await prisma.segment.findUnique({ where: { id: segId } });
  if (!seg) return reply.code(404).send({ error: "Segment not found" });

  // where از قوانین سگمنت (از importهای بالای فایل استفاده می‌کنیم)
  const rules = (seg.rulesJson as Rule[]) || [];
  const where = buildWhere(rules);

  // مشتری‌های منطبق را enqueue کن
  const customers = await prisma.customer.findMany({ where, select: { id: true } });
  let queued = 0;
  for (const c of customers) {
    await journeyQueue.add("journey:enter", { journeyId: id, customerId: c.id }, defaultJobOpts);
    queued++;
  }

  return { ok: true, queued };
});


  /* ---------------------------------- KPI ---------------------------------- */
  // نسخه fault-tolerant: اگر شمارش‌ها خطا دادند، صفر برمی‌گرداند و لاگ می‌زند.
  app.get("/api/v1/journeys/:id/state", async (req, reply) => {
    const { id } = req.params as { id: string };

    try {
      const j = await prisma.journey.findUnique({ where: { id } });
      if (!j) return reply.code(404).send({ error: "journey not found" });

      const safeCount = async (fn: () => Promise<number>, key: string) => {
        try {
          return await fn();
        } catch (err) {
          req.log.error({ err, key, journeyId: id }, "kpi count failed -> fallback=0");
          return 0;
        }
      };

      const entered = await safeCount(
        () => prisma.journeyInstance.count({ where: { journeyId: id } }),
        "entered"
      );
      const active = await safeCount(
        () => prisma.journeyInstance.count({ where: { journeyId: id, status: "ACTIVE" } }),
        "active"
      );
      const exited = await safeCount(
        () =>
          prisma.journeyInstance.count({
            where: { journeyId: id, status: { in: ["COMPLETED", "EXITED"] } },
          }),
        "exited"
      );

      return {
        running: j.status === "RUNNING",
        runId: j.status === "RUNNING" ? `run` : undefined,
        metrics: { entered, active, exited, updatedAt: new Date() },
      };
    } catch (err) {
      req.log.error({ err, journeyId: id }, "kpi state fatal");
      return reply.code(200).send({
        running: false,
        runId: undefined,
        metrics: { entered: 0, active: 0, exited: 0, updatedAt: new Date() },
      });
    }
  });

  /* ---------------------------- Delete (+ cleanup) ------------------------- */
  app.delete("/api/v1/journeys/:id", async (req, reply) => {
    const { id } = req.params as { id: string };

    await prisma.journeyStep.deleteMany({ where: { instance: { journeyId: id } } }).catch(() => {});
    await prisma.journeyInstance.deleteMany({ where: { journeyId: id } }).catch(() => {});
    await prisma.journeyVersion.deleteMany({ where: { journeyId: id } }).catch(() => {});
    await prisma.journeyRunMetric.deleteMany({ where: { journeyId: id } }).catch(() => {});

    try {
      await prisma.journey.delete({ where: { id } });
      return { ok: true };
    } catch {
      return reply.code(404).send({ error: "journey not found" });
    }
  });

  /* ------------------------------- Duplicate ------------------------------- */
  app.post("/api/v1/journeys/:id/duplicate", async (req, reply) => {
    const { id } = req.params as { id: string };
    const src = await prisma.journey.findUnique({ where: { id } });
    if (!src) return reply.code(404).send({ error: "journey not found" });

    const latest = await prisma.journeyVersion.findFirst({
      where: { journeyId: id },
      orderBy: { createdAt: "desc" },
    });

    const copy = await prisma.journey.create({
      data: { name: `${src.name} (Copy)`, tagsCsv: src.tagsCsv, status: "DRAFT", scheduleAt: null },
    });

    if (latest) {
      await prisma.journeyVersion.create({
        data: { journeyId: copy.id, nodes: latest.nodes, edges: latest.edges },
      });
    }

    return {
      id: copy.id,
      name: copy.name,
      tags: csvToTags(copy.tagsCsv),
      status: copy.status,
      scheduleAt: copy.scheduleAt,
      updatedAt: copy.updatedAt,
    };
  });

  /* ---------------------------- Debug: manual enter ------------------------ */
  app.post("/api/v1/journeys/:id/debug-enter/:customerId", async (req, reply) => {
    const { id, customerId } = req.params as { id: string; customerId: string };
    const j = await prisma.journey.findUnique({ where: { id } });
    if (!j) return reply.code(404).send({ error: "journey not found" });

    await journeyQueue.add("journey:enter", { journeyId: id, customerId }, defaultJobOpts);
    return { ok: true };
  });
}
