import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../lib/prisma";
import {
  previewOneTimeCampaign,
  createOneTimeCampaign,
} from "../../services/campaign-planner";
import { requireRole } from "../../middleware/rbac";
import { actorFromRequest, logAudit } from "../../services/audit";

const router = Router();

const channelEnum = z.enum([
  "EMAIL",
  "PUSH",
  "SMS",
  "WEB_PUSH",
  "WHATSAPP",
  "IN_APP",
  "ON_SITE",
  "SLACK",
]);

const oneTimeCampaignSchema = z
  .object({
    name: z.string().min(1).default("One-time Campaign"),
    channel: channelEnum,
    segment_id: z.string().min(1),
    template_id: z.string().min(1),
    schedule: z
      .object({
        type: z.enum(["now", "later"]),
        at: z.string().datetime().optional(),
        user_timezone: z.boolean().default(false),
      })
      .refine(
        (val) => (val.type === "later" ? Boolean(val.at) : true),
        "schedule.at required when type=later"
      ),
    dnd: z
      .object({
        start: z.string().regex(/^\d{2}:\d{2}$/),
        end: z.string().regex(/^\d{2}:\d{2}$/),
      })
      .optional(),
    sto: z.boolean().default(false),
    frequency_cap: z
      .object({
        scope: z.enum(["global", "channel"]),
        day: z.number().int().min(0).optional(),
        week: z.number().int().min(0).optional(),
        month: z.number().int().min(0).optional(),
        gap_minutes: z.number().int().min(0).optional(),
      })
      .optional(),
    control_group: z
      .object({
        enabled: z.boolean(),
        pct: z.number().min(0).max(50),
      })
      .optional(),
  })
  .strict()
  .refine((val) => !val.sto || Boolean(val.dnd), {
    message: "STO requires DND window",
    path: ["sto"],
  });

router.get("/", async (_req, res) => {
  const campaigns = await prisma.campaign.findMany({
    orderBy: { createdAt: "desc" },
  });
  res.json({ data: campaigns });
});

router.get("/:id", async (req, res) => {
  const campaign = await prisma.campaign.findUnique({
    where: { id: req.params.id },
  });
  if (!campaign) {
    return res.status(404).json({ error: "campaign_not_found" });
  }
  res.json(campaign);
});

router.get("/:id/sends", async (req, res) => {
  const params = z
    .object({
      limit: z.coerce.number().min(1).max(500).default(100),
    })
    .parse(req.query);

  const sends = await prisma.campaignSend.findMany({
    where: { campaignId: req.params.id },
    orderBy: { createdAt: "desc" },
    take: params.limit,
  });

  res.json({ data: sends });
});

router.get("/:id/summary", async (req, res) => {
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

router.post("/one-time/preview", requireRole("editor"), async (req, res) => {
  const payload = oneTimeCampaignSchema.parse(req.body);
  const stats = await previewOneTimeCampaign(prisma, payload);
  const actor = actorFromRequest(req);
  await logAudit({
    scope: "campaign",
    scopeId: null,
    action: "campaign_preview",
    metadata: {
      channel: payload.channel,
      segmentId: payload.segment_id,
    },
    ...actor,
  });
  res.json({ stats });
});

router.post("/one-time", requireRole("publisher"), async (req, res) => {
  const payload = oneTimeCampaignSchema.parse(req.body);
  const result = await createOneTimeCampaign(prisma, payload);
  const actor = actorFromRequest(req);
  await logAudit({
    scope: "campaign",
    scopeId: result.campaign.id,
    action: "campaign_created",
    metadata: {
      channel: result.campaign.channel,
      segmentId: result.campaign.segmentId,
    },
    ...actor,
  });
  res.status(201).json(result);
});

export default router;
