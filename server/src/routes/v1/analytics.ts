import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../lib/prisma";
import {
  computeFunnel,
  computeCohorts,
  listStoDecisions,
  getJourneyLiveMetrics,
} from "../../services/analytics";

const router = Router();

router.get("/campaigns", async (_req, res) => {
  const campaigns = await prisma.campaign.findMany({
    orderBy: { createdAt: "desc" },
    select: { id: true, name: true },
  });

  const sends = await prisma.campaignSend.groupBy({
    by: ["campaignId", "status", "skipReason"],
    _count: true,
  });

  const response = campaigns.map((campaign) => {
    const rows = sends.filter((row) => row.campaignId === campaign.id);
    return {
      id: campaign.id,
      name: campaign.name,
      metrics: {
        total: rows.reduce((acc, row) => acc + row._count, 0),
        sent:
          rows
            .filter((row) => row.status === "SENT")
            .reduce((acc, row) => acc + row._count, 0) ?? 0,
        failed:
          rows
            .filter((row) => row.status === "FAILED")
            .reduce((acc, row) => acc + row._count, 0) ?? 0,
        skipped: rows
          .filter((row) => row.status === "SKIPPED")
          .map((row) => ({
            reason: row.skipReason,
            count: row._count,
          })),
      },
    };
  });

  res.json({ data: response });
});

router.get("/campaigns/:id/summary", async (req, res) => {
  const campaign = await prisma.campaign.findUnique({
    where: { id: req.params.id },
  });
  if (!campaign) {
    return res.status(404).json({ error: "campaign_not_found" });
  }

  const [statusGroups, skipGroups, stoStats] = await Promise.all([
    prisma.campaignSend.groupBy({
      by: ["status"],
      where: { campaignId: campaign.id },
      _count: true,
    }),
    prisma.campaignSend.groupBy({
      by: ["skipReason"],
      where: { campaignId: campaign.id, skipReason: { not: null } },
      _count: true,
    }),
    prisma.campaignSend.findMany({
      where: { campaignId: campaign.id, status: "SENT" },
      select: { metadata: true },
    }),
  ]);

  const totals = statusGroups.reduce<Record<string, number>>((acc, item) => {
    acc[item.status] = item._count;
    return acc;
  }, {});

  const skips = skipGroups
    .filter((item) => item.skipReason)
    .map((item) => ({ reason: item.skipReason, count: item._count }));

  const stoValues = stoStats
    .map((s) => {
      const sto = (s.metadata as any)?.sto;
      return typeof sto?.uplift === "number" ? sto.uplift : null;
    })
    .filter((x): x is number => x != null);
  const stoLift = stoValues.length
    ? stoValues.reduce((sum, val) => sum + val, 0) / stoValues.length
    : 0;

  res.json({
    campaign,
    totals,
    skips,
    sto: { averageLift: stoLift },
  });
});

router.get("/journeys/:id/live", async (req, res) => {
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

const funnelSchema = z.object({
  stages: z
    .array(
      z.object({
        name: z.string().min(1),
        event: z.string().min(1),
        windowDays: z.number().int().positive().optional(),
      })
    )
    .min(1),
  start: z.string().datetime().optional(),
  end: z.string().datetime().optional(),
});

router.post("/funnels", async (req, res) => {
  const payload = funnelSchema.parse(req.body ?? {});
  const result = await computeFunnel(prisma, payload);
  res.json(result);
});

const cohortsSchema = z.object({
  metricEvent: z.string().min(1),
  periods: z.number().int().positive().max(24).optional(),
  interval: z.enum(["week", "month"]).optional(),
});

router.post("/cohorts", async (req, res) => {
  const payload = cohortsSchema.parse(req.body ?? {});
  const result = await computeCohorts(prisma, payload);
  res.json(result);
});

router.get("/sto-decisions", async (req, res) => {
  const params = z
    .object({
      entityType: z.string().optional(),
      entityId: z.string().optional(),
      userId: z.string().optional(),
      limit: z.coerce.number().min(1).max(500).optional(),
      offset: z.coerce.number().min(0).optional(),
    })
    .parse(req.query);

  const result = await listStoDecisions(prisma, params);
  res.json(result);
});

export default router;
