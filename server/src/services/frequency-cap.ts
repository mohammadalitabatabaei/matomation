import type { PrismaClient, Channel, SkipReason } from "@prisma/client";
import { Prisma } from "@prisma/client";
import { DateTime } from "luxon";

export type FrequencyCapConfig = {
  scope: "global" | "channel";
  day?: number;
  week?: number;
  month?: number;
  gap_minutes?: number;
};

type CheckResult =
  | { ok: true }
  | { ok: false; reason: SkipReason };

export async function checkFrequencyCap(opts: {
  prisma: PrismaClient | Prisma.TransactionClient;
  userId: string;
  channel: Channel;
  when: Date;
  timezone: string | null | undefined;
  config?: FrequencyCapConfig | null;
}): Promise<CheckResult> {
  const { prisma, userId, channel, when, config, timezone } = opts;
  if (!config) return { ok: true };

  const zone = timezone || "UTC";
  const baseWhere: any = {
    userId,
    status: { in: ["SENT", "SCHEDULED"] },
  };
  if (config.scope === "channel") {
    baseWhere.channel = channel;
  }

  const dt = DateTime.fromJSDate(when, { zone });

  if (config.day && config.day > 0) {
    const startOfDay = dt.startOf("day").toUTC().toJSDate();
    const count = await prisma.campaignSend.count({
      where: {
        ...baseWhere,
        scheduledFor: { gte: startOfDay },
      },
    });
    if (count >= config.day) {
      return { ok: false, reason: "FREQUENCY_CAP" };
    }
  }

  if (config.week && config.week > 0) {
    const startOfWeek = dt.startOf("week").toUTC().toJSDate();
    const count = await prisma.campaignSend.count({
      where: {
        ...baseWhere,
        scheduledFor: { gte: startOfWeek },
      },
    });
    if (count >= config.week) {
      return { ok: false, reason: "FREQUENCY_CAP" };
    }
  }

  if (config.month && config.month > 0) {
    const startOfMonth = dt.startOf("month").toUTC().toJSDate();
    const count = await prisma.campaignSend.count({
      where: {
        ...baseWhere,
        scheduledFor: { gte: startOfMonth },
      },
    });
    if (count >= config.month) {
      return { ok: false, reason: "FREQUENCY_CAP" };
    }
  }

  if (config.gap_minutes && config.gap_minutes > 0) {
    const lastSend = await prisma.campaignSend.findFirst({
      where: baseWhere,
      orderBy: [{ scheduledFor: "desc" }, { sentAt: "desc" }, { createdAt: "desc" }],
    });
    if (lastSend) {
      const lastTs =
        lastSend.sentAt ??
        lastSend.scheduledFor ??
        lastSend.createdAt ??
        new Date(0);
      const diffMinutes =
        (when.getTime() - lastTs.getTime()) / (60 * 1000);
      if (diffMinutes < config.gap_minutes) {
        return { ok: false, reason: "FREQUENCY_CAP" };
      }
    }
  }

  return { ok: true };
}
