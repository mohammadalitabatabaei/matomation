import { Router } from "express";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../../lib/prisma";

const router = Router();

const deliverySchema = z.object({
  send_id: z.string().optional(),
  provider_id: z.string(),
  status: z.enum(["delivered", "failed", "bounced", "opened", "clicked"]),
  error: z.string().optional(),
  metadata: z.record(z.any()).optional(),
});

router.post("/delivery", async (req, res) => {
  const payload = deliverySchema.parse(req.body);

  if (payload.send_id) {
    await prisma.campaignSend.updateMany({
      where: { id: payload.send_id },
      data: {
        status:
          payload.status === "delivered" || payload.status === "opened" || payload.status === "clicked"
            ? "SENT"
            : "FAILED",
        metadata: payload.metadata ?? Prisma.JsonNull,
      },
    });
  }

  res.json({ ok: true });
});

const optOutSchema = z.object({
  user_id: z.string(),
  channel: z.enum([
    "EMAIL",
    "SMS",
    "PUSH",
    "WEB_PUSH",
    "WHATSAPP",
    "IN_APP",
    "ON_SITE",
    "SLACK",
  ]),
  reason: z.string().optional(),
});

router.post("/optout", async (req, res) => {
  const payload = optOutSchema.parse(req.body);

  await prisma.userChannelPreference.upsert({
    where: { userId_channel: { userId: payload.user_id, channel: payload.channel } },
    update: {
      consent: false,
      reachable: false,
      lastUpdated: new Date(),
    },
    create: {
      userId: payload.user_id,
      channel: payload.channel,
      consent: false,
      reachable: false,
      lastUpdated: new Date(),
    },
  });

  res.json({ ok: true });
});

export default router;
