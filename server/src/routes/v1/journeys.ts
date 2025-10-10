import { Router } from "express";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { startJourneyTrip } from "../../services/journey-engine";
import { requireRole } from "../../middleware/rbac";
import { actorFromRequest, logAudit } from "../../services/audit";
import { getJourneyLiveMetrics } from "../../services/analytics";

const router = Router();

const nodeSchema = z.object({
  id: z.string(),
  type: z.string(),
  cfg: z.record(z.any()).optional(),
});

const edgeSchema = z.object({
  from: z.string(),
  to: z.string(),
  cond: z.any().optional(),
});

const journeySchema = z.object({
  name: z.string().min(1),
  canvas: z.array(nodeSchema),
  edges: z.array(edgeSchema),
  sto: z.boolean().default(false),
  caps: z.record(z.any()).optional(),
  control_group: z.record(z.any()).optional(),
  metadata: z.record(z.any()).optional(),
});

router.get("/", async (_req, res) => {
  const journeys = await prisma.journey.findMany({
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      name: true,
      status: true,
      createdAt: true,
      updatedAt: true,
    },
  });
  res.json({ data: journeys });
});

router.post("/", requireRole("editor"), async (req, res) => {
  const payload = journeySchema.parse(req.body);
  const journey = await prisma.$transaction(async (tx) => {
    const j = await tx.journey.create({
      data: {
        name: payload.name,
        status: "DRAFT",
        stoEnabled: payload.sto,
        caps: payload.caps ?? Prisma.JsonNull,
        controlGroup: payload.control_group ?? Prisma.JsonNull,
        definition: {
          nodes: payload.canvas,
          edges: payload.edges,
        },
        metadata: payload.metadata ?? Prisma.JsonNull,
      },
    });

    if (payload.canvas.length > 0) {
      await tx.journeyNode.createMany({
        data: payload.canvas.map((node) => ({
          journeyId: j.id,
          nodeId: node.id,
          kind: node.type,
          config: node.cfg ?? Prisma.JsonNull,
        })),
      });
    }

    if (payload.edges.length > 0) {
      await tx.journeyEdge.createMany({
        data: payload.edges.map((edge) => ({
          journeyId: j.id,
          fromNodeId: edge.from,
          toNodeId: edge.to,
          condition: edge.cond ?? Prisma.JsonNull,
        })),
      });
    }

    return j;
  });
  const actor = actorFromRequest(req);
  await logAudit({
    scope: "journey",
    scopeId: journey.id,
    action: "journey_created",
    ...actor,
  });

  res.status(201).json(journey);
});

router.put("/:id", requireRole("editor"), async (req, res) => {
  const payload = journeySchema.parse(req.body);

  const journey = await prisma.$transaction(async (tx) => {
    const updated = await tx.journey.update({
      where: { id: req.params.id },
      data: {
        name: payload.name,
        stoEnabled: payload.sto,
        caps: payload.caps ?? Prisma.JsonNull,
        controlGroup: payload.control_group ?? Prisma.JsonNull,
        definition: {
          nodes: payload.canvas,
          edges: payload.edges,
        },
        metadata: payload.metadata ?? Prisma.JsonNull,
      },
    });

    await tx.journeyNode.deleteMany({ where: { journeyId: updated.id } });
    await tx.journeyEdge.deleteMany({ where: { journeyId: updated.id } });

    if (payload.canvas.length > 0) {
      await tx.journeyNode.createMany({
        data: payload.canvas.map((node) => ({
          journeyId: updated.id,
          nodeId: node.id,
          kind: node.type,
          config: node.cfg ?? Prisma.JsonNull,
        })),
      });
    }

    if (payload.edges.length > 0) {
      await tx.journeyEdge.createMany({
        data: payload.edges.map((edge) => ({
          journeyId: updated.id,
          fromNodeId: edge.from,
          toNodeId: edge.to,
          condition: edge.cond ?? Prisma.JsonNull,
        })),
      });
    }

    return updated;
  });
  const actor = actorFromRequest(req);
  await logAudit({
    scope: "journey",
    scopeId: journey.id,
    action: "journey_updated",
    ...actor,
  });

  res.json(journey);
});

router.get("/:id", async (req, res) => {
  const journey = await prisma.journey.findUnique({
    where: { id: req.params.id },
  });
  if (!journey) {
    return res.status(404).json({ error: "journey_not_found" });
  }
  res.json(journey);
});

router.get("/:id/live", async (req, res) => {
  try {
    const data = await getJourneyLiveMetrics(prisma, req.params.id);
    res.json(data);
  } catch (error) {
    if ((error as Error).message === "journey_not_found") {
      return res.status(404).json({ error: "journey_not_found" });
    }
    throw error;
  }
});

router.get("/:id/logs", async (req, res) => {
  const params = z
    .object({
      limit: z.coerce.number().min(1).max(500).default(100),
    })
    .parse(req.query);

  const logs = await prisma.journeyLog.findMany({
    where: { journeyId: req.params.id },
    orderBy: { createdAt: "desc" },
    take: params.limit,
  });

  res.json({ data: logs });
});

router.post("/:id/trigger", requireRole("publisher"), async (req, res) => {
  const body = z
    .object({
      user_id: z.string().min(1),
      metadata: z.record(z.any()).optional(),
    })
    .parse(req.body ?? {});

  const journey = await prisma.journey.findUnique({
    where: { id: req.params.id },
  });
  if (!journey) {
    return res.status(404).json({ error: "journey_not_found" });
  }

  if (journey.status === "DRAFT") {
    await prisma.journey.update({
      where: { id: journey.id },
      data: { status: "ACTIVE" },
    });
  }

  try {
    const result = await startJourneyTrip({
      journeyId: journey.id,
      userId: body.user_id,
      metadata: body.metadata ?? {},
    });

    const actor = actorFromRequest(req);
    await logAudit({
      scope: "journey",
      scopeId: journey.id,
      action: "journey_triggered",
      metadata: {
        tripId: result.trip.id,
        controlSkipped: result.skipped,
      },
      ...actor,
    });

    res.json({
      ok: true,
      trip_id: result.trip.id,
      control_skipped: result.skipped,
    });
  } catch (error) {
    res.status(400).json({ error: `${error}` });
  }
});

export default router;
