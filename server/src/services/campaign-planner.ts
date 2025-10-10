import type {
  PrismaClient,
  Campaign,
  Template,
  User,
  UserChannelPreference,
  Channel,
  SkipReason,
} from "@prisma/client";
import { Prisma } from "@prisma/client";
import { DateTime } from "luxon";
import type { OneTimeCampaignPayload } from "@pma/contracts";
import { selectStoSlot } from "./sto";
import { isWithinDnd } from "./dnd";
import { checkFrequencyCap, type FrequencyCapConfig } from "./frequency-cap";
import { assignControlGroup, type ControlGroupConfig } from "./control-group";
import { resolveSegmentMembers, type SegmentMember } from "./segment";
import { campaignQueue, defaultJobOpts } from "../lib/redis";
import { logger } from "../logger";
import { recordStoDecision } from "./sto-log";

type CampaignRuntimeConfig = {
  id: string;
  name: string;
  channel: Channel;
  scheduleType: "now" | "later";
  scheduledAt: Date | null;
  userLocalSend: boolean;
  stoEnabled: boolean;
  frequencyCap: FrequencyCapConfig | null;
  controlGroup: ControlGroupConfig | null;
  dndStart?: string | null;
  dndEnd?: string | null;
};

type TemplateRuntime = Template & { body: Record<string, any> | null };

export type PlanStats = {
  audience: number;
  scheduled: number;
  skipped: number;
  skipReasons: Record<SkipReason, number>;
  distribution: Record<string, number>;
  controlAssignments: number;
  dndSkips: number;
  frequencySkips: number;
  unreachableSkips: number;
};

type ScheduleHandler = (input: {
  user: SegmentMember;
  scheduledFor: Date;
  stoReason: string;
  stoUplift: number;
  controlVariant: "control" | "test" | null;
  baseline: Date;
}) => Promise<void>;

type SkipHandler = (input: {
  user: SegmentMember;
  reason: SkipReason;
  controlVariant: "control" | "test" | null;
}) => Promise<void>;

function initStats(): PlanStats {
  const skipReasons: Record<SkipReason, number> = {
    NONE: 0,
    DND_ACTIVE: 0,
    FREQUENCY_CAP: 0,
    CONTROL_GROUP: 0,
    UNREACHABLE: 0,
    USER_SUPPRESSED: 0,
    PROVIDER_ERROR: 0,
    UNKNOWN: 0,
  };

  return {
    audience: 0,
    scheduled: 0,
    skipped: 0,
    skipReasons,
    distribution: {},
    controlAssignments: 0,
    dndSkips: 0,
    frequencySkips: 0,
    unreachableSkips: 0,
  };
}

function normaliseTemplate(template: Template): TemplateRuntime {
  const body = typeof template.body === "object" && template.body !== null ? template.body : null;
  return { ...template, body };
}

function deriveScheduleAt(payload: OneTimeCampaignPayload): {
  scheduleType: "now" | "later";
  scheduledAt: Date | null;
} {
  if (payload.schedule.type === "now") {
    return { scheduleType: "now", scheduledAt: new Date() };
  }
  if (!payload.schedule.at) {
    return { scheduleType: "later", scheduledAt: new Date() };
  }
  return { scheduleType: "later", scheduledAt: new Date(payload.schedule.at) };
}

function computePlannedSendDate(opts: {
  config: CampaignRuntimeConfig;
  user: SegmentMember;
  now: Date;
}): Date {
  const { config, user, now } = opts;
  if (config.scheduleType === "now" || !config.scheduledAt) {
    return now;
  }

  const base = DateTime.fromJSDate(config.scheduledAt);
  if (config.userLocalSend) {
    const zone = user.timezone || "UTC";
    const local = base.setZone(zone, { keepLocalTime: true });
    return local.setZone("UTC").toJSDate();
  }

  return base.toUTC().toJSDate();
}

function registerDistribution(stats: PlanStats, date: Date) {
  const iso = DateTime.fromJSDate(date).toISODate();
  const dayKey = iso ?? date.toISOString().slice(0, 10);
  stats.distribution[dayKey] = (stats.distribution[dayKey] || 0) + 1;
}

function addSkip(stats: PlanStats, reason: SkipReason) {
  stats.skipReasons[reason] = (stats.skipReasons[reason] ?? 0) + 1;
}

async function walkMembers(opts: {
  prisma: PrismaClient | Prisma.TransactionClient;
  config: CampaignRuntimeConfig;
  template: TemplateRuntime;
  members: SegmentMember[];
  now: Date;
  onSchedule: ScheduleHandler;
  onSkip: SkipHandler;
}): Promise<PlanStats> {
  const { prisma, config, members, now, onSchedule, onSkip } = opts;
  const stats = initStats();
  stats.audience = members.length;

  const frequencyConfig = config.frequencyCap;
  const capMemory = new Map<string, Date[]>();

  for (const member of members) {
    const timezone = member.timezone || "UTC";
    const scheduleDate = computePlannedSendDate({ config, user: member, now });

    const channelPref = member.channels.find((p) => p.channel === config.channel);

    if (!channelPref?.reachable || channelPref.consent === false) {
      stats.skipped += 1;
      stats.unreachableSkips += 1;
      addSkip(stats, "UNREACHABLE");
      await onSkip({ user: member, reason: "UNREACHABLE", controlVariant: null });
      continue;
    }

    let controlVariant: "control" | "test" | null = null;
    if (config.controlGroup?.enabled) {
      const assignment = assignControlGroup(member.id, config.id, config.controlGroup);
      if (assignment) {
        controlVariant = assignment.variant;
        stats.controlAssignments += 1;
        if (assignment.variant === "control") {
          stats.skipped += 1;
          addSkip(stats, "CONTROL_GROUP");
          await onSkip({ user: member, reason: "CONTROL_GROUP", controlVariant });
          continue;
        }
      }
    }

    const dndWindows = [
      { start: config.dndStart, end: config.dndEnd },
      { start: channelPref.dndStart, end: channelPref.dndEnd },
    ].filter((w) => w.start || w.end);

    if (dndWindows.length && isWithinDnd(scheduleDate, timezone, dndWindows)) {
      stats.skipped += 1;
      stats.dndSkips += 1;
      addSkip(stats, "DND_ACTIVE");
      await onSkip({ user: member, reason: "DND_ACTIVE", controlVariant });
      continue;
    }

    const capKey = frequencyConfig
      ? frequencyConfig.scope === "channel"
        ? `${member.id}:${config.channel}`
        : member.id
      : undefined;

    if (capKey && frequencyConfig) {
      const key = capKey as string;
      const arr = capMemory.get(key) ?? [];
      const dt = DateTime.fromJSDate(scheduleDate, { zone: timezone });
      if (frequencyConfig.day) {
        const start = dt.startOf("day");
        const count = arr.filter((d) => DateTime.fromJSDate(d, { zone: timezone }) >= start).length;
        if (count >= frequencyConfig.day) {
          stats.skipped += 1;
          stats.frequencySkips += 1;
          addSkip(stats, "FREQUENCY_CAP");
          await onSkip({ user: member, reason: "FREQUENCY_CAP", controlVariant });
          continue;
        }
      }
      if (frequencyConfig.week) {
        const start = dt.startOf("week");
        const count = arr.filter((d) => DateTime.fromJSDate(d, { zone: timezone }) >= start).length;
        if (count >= frequencyConfig.week) {
          stats.skipped += 1;
          stats.frequencySkips += 1;
          addSkip(stats, "FREQUENCY_CAP");
          await onSkip({ user: member, reason: "FREQUENCY_CAP", controlVariant });
          continue;
        }
      }
      if (frequencyConfig.month) {
        const start = dt.startOf("month");
        const count = arr.filter((d) => DateTime.fromJSDate(d, { zone: timezone }) >= start).length;
        if (count >= frequencyConfig.month) {
          stats.skipped += 1;
          stats.frequencySkips += 1;
          addSkip(stats, "FREQUENCY_CAP");
          await onSkip({ user: member, reason: "FREQUENCY_CAP", controlVariant });
          continue;
        }
      }
      if (frequencyConfig.gap_minutes) {
        const last = arr[arr.length - 1];
        if (last) {
          const diffMinutes = (scheduleDate.getTime() - last.getTime()) / (60 * 1000);
          if (diffMinutes < frequencyConfig.gap_minutes) {
            stats.skipped += 1;
            stats.frequencySkips += 1;
            addSkip(stats, "FREQUENCY_CAP");
            await onSkip({ user: member, reason: "FREQUENCY_CAP", controlVariant });
            continue;
          }
        }
      }
    }

    const sto = selectStoSlot({
      enabled: config.stoEnabled,
      baseline: scheduleDate,
      userId: member.id,
      channel: config.channel,
    });

    const targetDate = sto.slot;

    const freqResult = await checkFrequencyCap({
      prisma,
      userId: member.id,
      channel: config.channel,
      when: targetDate,
      timezone,
      config: frequencyConfig,
    });

    if (!freqResult.ok) {
      stats.skipped += 1;
      stats.frequencySkips += 1;
      addSkip(stats, "FREQUENCY_CAP");
      await onSkip({ user: member, reason: "FREQUENCY_CAP", controlVariant });
      continue;
    }

    await onSchedule({
      user: member,
      scheduledFor: targetDate,
      stoReason: sto.reason,
      stoUplift: sto.upliftScore,
      controlVariant,
      baseline: scheduleDate,
    });

    if (capKey && frequencyConfig) {
      const key = capKey as string;
      const arr = capMemory.get(key) ?? [];
      arr.push(targetDate);
      capMemory.set(key, arr);
    }

    stats.scheduled += 1;
    registerDistribution(stats, targetDate);
  }

  return stats;
}

export async function previewOneTimeCampaign(prisma: PrismaClient | Prisma.TransactionClient, payload: OneTimeCampaignPayload) {
  const template = await prisma.template.findUnique({ where: { id: payload.template_id } });
  if (!template) {
    throw new Error("template_not_found");
  }

  const channel = (payload.channel as string).toUpperCase() as Channel;

  const segmentMembers = await resolveSegmentMembers({
    prisma,
    segmentId: payload.segment_id,
  });

  const schedule = deriveScheduleAt(payload);

  const config: CampaignRuntimeConfig = {
    id: "preview",
    name: payload.name,
    channel,
    scheduleType: schedule.scheduleType,
    scheduledAt: schedule.scheduledAt,
    userLocalSend: Boolean(payload.schedule.user_timezone),
    stoEnabled: Boolean(payload.sto),
    frequencyCap: (payload.frequency_cap as FrequencyCapConfig | undefined) ?? null,
    controlGroup: payload.control_group ?? null,
    dndStart: payload.dnd?.start,
    dndEnd: payload.dnd?.end,
  };

  const stats = await walkMembers({
    prisma,
    config,
    template: normaliseTemplate(template),
    members: segmentMembers,
    now: new Date(),
    onSchedule: async (_args) => undefined,
    onSkip: async (_args) => undefined,
  });

  return stats;
}

export async function createOneTimeCampaign(prisma: PrismaClient, payload: OneTimeCampaignPayload) {
  const template = await prisma.template.findUnique({ where: { id: payload.template_id } });
  if (!template) throw new Error("template_not_found");

  const segment = await prisma.segment.findUnique({ where: { id: payload.segment_id } });
  if (!segment) throw new Error("segment_not_found");

  const schedule = deriveScheduleAt(payload);
  const channel = (payload.channel as string).toUpperCase() as Channel;

  const campaign = await prisma.campaign.create({
    data: {
      name: payload.name,
      kind: "ONE_TIME",
      channel,
      status: "SCHEDULED",
      segmentId: payload.segment_id,
      templateId: payload.template_id,
      scheduleType: schedule.scheduleType,
      scheduledAt: schedule.scheduledAt,
      userLocalSend: Boolean(payload.schedule.user_timezone),
      stoEnabled: Boolean(payload.sto),
      dndStart: payload.dnd?.start ?? null,
      dndEnd: payload.dnd?.end ?? null,
      frequencyConfig: payload.frequency_cap ?? Prisma.JsonNull,
      controlGroup: payload.control_group ?? Prisma.JsonNull,
    },
  });

  const members = await resolveSegmentMembers({ prisma, segmentId: payload.segment_id });

  const config: CampaignRuntimeConfig = {
    id: campaign.id,
    name: campaign.name,
    channel: campaign.channel,
    scheduleType: campaign.scheduleType as "now" | "later",
    scheduledAt: campaign.scheduledAt,
    userLocalSend: campaign.userLocalSend,
    stoEnabled: campaign.stoEnabled,
    frequencyCap: (campaign.frequencyConfig as FrequencyCapConfig | null) ?? null,
    controlGroup: (campaign.controlGroup as ControlGroupConfig | null) ?? null,
    dndStart: campaign.dndStart,
    dndEnd: campaign.dndEnd,
  };

  const jobsToQueue: { id: string; when: Date }[] = [];
  const stoDecisions: Array<{
    sendId: string;
    userId: string;
    baselineAt: Date;
    chosenAt: Date;
    uplift: number;
    reason: string;
  }> = [];
  const controlAssignments: { userId: string; bucket: string }[] = [];

  const stats = await prisma.$transaction(async (tx) => {
    const stats = await walkMembers({
      prisma: tx,
      config,
      template: normaliseTemplate(template),
      members,
      now: new Date(),
      onSchedule: async ({ user, scheduledFor, stoReason, stoUplift, controlVariant, baseline }) => {
        const send = await tx.campaignSend.create({
          data: {
            campaignId: campaign.id,
            userId: user.id,
            channel: campaign.channel,
            status: "SCHEDULED",
            scheduledFor,
            metadata: {
              sto: {
                reason: stoReason,
                uplift: stoUplift,
              },
              control: controlVariant,
            },
          },
        });
        jobsToQueue.push({ id: send.id, when: scheduledFor });
        if (controlVariant) {
          controlAssignments.push({ userId: user.id, bucket: controlVariant });
        }
        stoDecisions.push({
          sendId: send.id,
          userId: user.id,
          baselineAt: baseline,
          chosenAt: scheduledFor,
          uplift: stoUplift,
          reason: stoReason,
        });
      },
      onSkip: async ({ user, reason, controlVariant }) => {
        if (controlVariant) {
          controlAssignments.push({ userId: user.id, bucket: controlVariant });
        }
        await tx.campaignSend.create({
          data: {
            campaignId: campaign.id,
            userId: user.id,
            channel: campaign.channel,
            status: "SKIPPED",
            skipReason: reason,
          },
        });
      },
    });

    if (controlAssignments.length) {
      await tx.campaignControlAssignment.createMany({
        data: controlAssignments.map((c) => ({
          campaignId: campaign.id,
          userId: c.userId,
          bucket: c.bucket,
        })),
        skipDuplicates: true,
      });
    }

    return stats;
  });

  for (const job of jobsToQueue) {
    const delay = Math.max(0, job.when.getTime() - Date.now());
    await campaignQueue.add(
      "dispatch",
      { sendId: job.id },
      {
        ...defaultJobOpts,
        delay,
        attempts: 5,
        backoff: { type: "exponential", delay: 30_000 },
      }
    );
  }

  if (stoDecisions.length) {
    await Promise.all(
      stoDecisions.map((log) =>
        recordStoDecision({
          entityType: "campaign_send",
          entityId: log.sendId,
          userId: log.userId,
          baselineAt: log.baselineAt,
          chosenAt: log.chosenAt,
          upliftScore: log.uplift,
          reason: log.reason,
          metadata: { campaignId: campaign.id },
        })
      )
    );
  }

  if (stats.scheduled === 0) {
    await prisma.campaign.update({
      where: { id: campaign.id },
      data: { status: "COMPLETED" },
    });
  } else {
    await prisma.campaign.update({
      where: { id: campaign.id },
      data: { status: "RUNNING" },
    });
  }

  logger.info({ campaignId: campaign.id, stats }, "campaign planned");

  return { campaign, stats };
}
