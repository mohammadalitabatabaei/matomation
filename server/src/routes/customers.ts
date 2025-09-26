// src/routes/customers.ts
import { FastifyInstance } from "fastify";
import { prisma } from "../lib/prisma";

function tagsToCsv(tags?: string[]): string {
  return (tags ?? []).map((t) => String(t).trim()).filter(Boolean).join(",");
}
function csvToTags(csv?: string | null): string[] {
  return (csv ?? "").split(",").map((s) => s.trim()).filter(Boolean);
}

export default async function customersRoutes(app: FastifyInstance) {
  // ساخت مشتری
  app.post("/api/v1/customers", async (req, reply) => {
    const body = (req.body as any) || {};
    const {
      email,
      name,               // ورودی اختیاری - اگر بود به firstName/lastName می‌شکنیم
      firstName,
      lastName,
      phone,
      city,
      gender,
      externalId,
      tags,               // string[]
      aov,
      orderCount,
      lastPurchaseAt,
    } = body;

    if (!email) return reply.code(400).send({ error: "email is required" });

    let fn = firstName ? String(firstName) : null;
    let ln = lastName ? String(lastName) : null;

    if (name && (!fn || !ln)) {
      const parts = String(name).trim().split(/\s+/);
      fn = fn ?? (parts[0] ?? null);
      ln = ln ?? (parts.slice(1).join(" ") || null);
    }

    const created = await prisma.customer.create({
      data: {
        email: String(email),
        externalId: externalId ? String(externalId) : null,
        firstName: fn,
        lastName: ln,
        gender: gender ? String(gender) : null,
        phone: phone ? String(phone) : null,
        city: city ? String(city) : null,
        tagsCsv: tagsToCsv(Array.isArray(tags) ? tags : []),
        aov: typeof aov === "number" ? aov : undefined,
        orderCount: typeof orderCount === "number" ? orderCount : undefined,
        lastPurchaseAt: lastPurchaseAt ? new Date(lastPurchaseAt) : undefined,
      },
    });

    return {
      id: created.id,
      email: created.email,
      firstName: created.firstName,
      lastName: created.lastName,
      phone: created.phone,
      city: created.city,
      gender: created.gender,
      tags: csvToTags(created.tagsCsv),
      aov: created.aov,
      orderCount: created.orderCount,
      createdAt: created.createdAt,
      updatedAt: created.updatedAt,
      lastPurchaseAt: created.lastPurchaseAt,
    };
  });

  // لیست (برای تست سریع)
  app.get("/api/v1/customers", async () => {
    const rows = await prisma.customer.findMany({ orderBy: { createdAt: "desc" }, take: 100 });
    return rows.map((c) => ({
      id: c.id,
      email: c.email,
      firstName: c.firstName,
      lastName: c.lastName,
      city: c.city,
      tags: csvToTags(c.tagsCsv),
      createdAt: c.createdAt,
    }));
  });
}
