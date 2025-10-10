import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../lib/prisma";

const router = Router();

const upsertTemplateSchema = z.object({
  name: z.string().min(1),
  channel: z.enum(["EMAIL", "SMS", "PUSH", "WEB_PUSH", "WHATSAPP", "IN_APP", "ON_SITE", "SLACK"]),
  type: z.string().default("marketing"),
  subject: z.string().optional(),
  body: z.any().optional(),
  metadata: z.record(z.any()).optional(),
});

router.get("/", async (_req, res) => {
  const templates = await prisma.template.findMany({
    orderBy: { createdAt: "desc" },
  });
  res.json({ data: templates });
});

router.post("/", async (req, res) => {
  const payload = upsertTemplateSchema.parse(req.body);
  const template = await prisma.template.create({
    data: payload,
  });
  res.status(201).json(template);
});

router.put("/:id", async (req, res) => {
  const payload = upsertTemplateSchema.parse(req.body);
  const template = await prisma.template.update({
    where: { id: req.params.id },
    data: payload,
  });
  res.json(template);
});

export default router;
