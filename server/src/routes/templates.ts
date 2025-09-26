// server/src/routes/templates.ts
import { FastifyInstance } from "fastify";
import { prisma } from "../lib/prisma";

export default async function templatesRoutes(app: FastifyInstance) {
  // لیست تمپلیت‌ها (با فیلتر اختیاری channel)
  app.get("/api/v1/templates", async (req) => {
    const q = req.query as { channel?: "EMAIL" | "SMS"; search?: string };
    const where: any = {};
    if (q?.channel) where.channel = q.channel;
    if (q?.search) {
      where.OR = [
        { name: { contains: q.search, mode: "insensitive" } },
        { subject: { contains: q.search, mode: "insensitive" } },
      ];
    }
    const rows = await prisma.template.findMany({
      where,
      orderBy: { updatedAt: "desc" },
    });
    return rows;
  });

  // ساخت تمپلیت
  app.post("/api/v1/templates", async (req, reply) => {
    const body = req.body as {
      name: string;
      channel: "EMAIL" | "SMS";
      subject?: string | null;
      html?: string | null;
      text?: string | null;
    };

    if (!body?.name || !body?.channel) {
      return reply.code(400).send({ error: "name & channel are required" });
    }

    // اعتبارسنجی ساده
    if (body.channel === "EMAIL" && !body.subject && !body.html && !body.text) {
      return reply.code(400).send({ error: "EMAIL template needs subject and html/text" });
    }
    if (body.channel === "SMS" && !body.text) {
      return reply.code(400).send({ error: "SMS template needs text" });
    }

    const created = await prisma.template.create({
      data: {
        name: body.name,
        channel: body.channel,
        subject: body.subject ?? null,
        html: body.html ?? null,
        text: body.text ?? null,
      },
    });
    return created;
  });

  // دریافت یک تمپلیت
  app.get("/api/v1/templates/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const t = await prisma.template.findUnique({ where: { id } });
    if (!t) return reply.code(404).send({ error: "template not found" });
    return t;
  });

  // ویرایش تمپلیت
  app.put("/api/v1/templates/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = req.body as Partial<{
      name: string;
      subject: string | null;
      html: string | null;
      text: string | null;
    }>;
    try {
      const updated = await prisma.template.update({
        where: { id },
        data: {
          name: body.name ?? undefined,
          subject: body.subject === undefined ? undefined : body.subject,
          html: body.html === undefined ? undefined : body.html,
          text: body.text === undefined ? undefined : body.text,
        },
      });
      return updated;
    } catch {
      return reply.code(404).send({ error: "template not found" });
    }
  });

  // حذف تمپلیت
  app.delete("/api/v1/templates/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    try {
      await prisma.template.delete({ where: { id } });
      return { ok: true };
    } catch {
      return reply.code(404).send({ error: "template not found" });
    }
  });
}
