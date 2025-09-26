// src/routes/segments.ts
import type { FastifyInstance } from "fastify";
import { prisma } from "../lib/prisma";
import { buildWhere, type Rule } from "../lib/segmentWhere";

export default async function segmentsRoutes(app: FastifyInstance) {
  // لیست سگمنت‌ها
  app.get("/api/v1/segments", async () => {
    const rows = await prisma.segment.findMany({ orderBy: { updatedAt: "desc" } });
    return rows.map((s) => ({
      id: s.id,
      name: s.name,
      rules: s.rulesJson as Rule[],
      updatedAt: s.updatedAt,
      createdAt: s.createdAt,
    }));
  });

  // ساخت سگمنت
  app.post("/api/v1/segments", async (req, reply) => {
    const { name, rules } = (req.body as any) || {};
    if (!name) return reply.code(400).send({ error: "name required" });
    const rulesArr: Rule[] = Array.isArray(rules) ? rules : [];

    const seg = await prisma.segment.create({
      data: {
        name,
        rulesJson: rulesArr,
      },
    });

    return {
      id: seg.id,
      name: seg.name,
      rules: seg.rulesJson as Rule[],
      createdAt: seg.createdAt,
    };
  });

  // بروزرسانی سگمنت
  app.put("/api/v1/segments/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const { name, rules } = (req.body as any) || {};
    const rulesArr: Rule[] = Array.isArray(rules) ? rules : undefined;

    try {
      const seg = await prisma.segment.update({
        where: { id },
        data: {
          name: name ?? undefined,
          rulesJson: rulesArr ?? undefined,
        },
      });

      return {
        id: seg.id,
        name: seg.name,
        rules: seg.rulesJson as Rule[],
        updatedAt: seg.updatedAt,
      };
    } catch {
      return reply.code(404).send({ error: "segment not found" });
    }
  });

  // حذف سگمنت
  app.delete("/api/v1/segments/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    try {
      await prisma.segment.delete({ where: { id } });
      return { ok: true };
    } catch {
      return reply.code(404).send({ error: "segment not found" });
    }
  });

  // Preview شمارش اعضای سگمنت
  app.post("/api/v1/segments/preview", async (req) => {
    const { rules } = (req.body as any) || {};
    const rulesArr: Rule[] = Array.isArray(rules) ? rules : [];
    const where = buildWhere(rulesArr);
    const count = await prisma.customer.count({ where });
    return { count };
  });
}
