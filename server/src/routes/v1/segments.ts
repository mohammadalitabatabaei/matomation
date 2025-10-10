import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../lib/prisma";

const router = Router();

const createSegmentSchema = z.object({
  name: z.string().min(1),
  description: z.string().optional(),
  definition: z.string().min(1),
  metadata: z.record(z.any()).optional(),
});

router.get("/", async (_req, res) => {
  const segments = await prisma.segment.findMany({
    orderBy: { createdAt: "desc" },
  });
  res.json({ data: segments });
});

router.post("/", async (req, res) => {
  const payload = createSegmentSchema.parse(req.body);
  const segment = await prisma.segment.create({
    data: payload,
  });
  res.status(201).json(segment);
});

router.get("/:id", async (req, res) => {
  const segment = await prisma.segment.findUnique({
    where: { id: req.params.id },
  });
  if (!segment) {
    return res.status(404).json({ error: "segment_not_found" });
  }
  return res.json(segment);
});

router.get("/:id/members", async (req, res) => {
  const params = z
    .object({
      limit: z.coerce.number().min(1).max(200).default(50),
      cursor: z.string().nullish(),
    })
    .parse(req.query);

  // Placeholder: the actual segment DSL compiler will populate a materialized view.
  // For Phase 1 we return an empty list with paging metadata.
  res.json({
    data: [],
    pageSize: params.limit,
    nextCursor: null,
  });
});

export default router;
