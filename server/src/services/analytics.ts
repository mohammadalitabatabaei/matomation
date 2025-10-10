import { Prisma, PrismaClient } from "@prisma/client";
import { DateTime } from "luxon";

type JourneyLiveNode = {
  nodeId: string;
  label?: string;
  total: number;
  completed: number;
  failed: number;
  durationAvgSeconds: number;
};

export async function getJourneyLiveMetrics(prisma: PrismaClient, journeyId: string) {
  const journey = await prisma.journey.findUnique({ where: { id: journeyId } });
  if (!journey) throw new Error("journey_not_found");

  const [statusGroups, exitGroups, nodeVisits] = await Promise.all([
    prisma.journeyTrip.groupBy({
      by: ["status"],
      where: { journeyId },
      _count: true,
    }),
    prisma.journeyTrip.groupBy({
      by: ["exitReason"],
      where: { journeyId, exitReason: { not: null } },
      _count: true,
    }),
    prisma.journeyNodeVisit.findMany({
      where: { trip: { journeyId } },
      select: {
        nodeId: true,
        status: true,
        enteredAt: true,
        exitedAt: true,
        data: true,
      },
    }),
  ]);

  const entries = statusGroups.reduce((acc, item) => acc + item._count, 0);
  const active = statusGroups.find((item) => item.status === "RUNNING")?._count ?? 0;

  const nodeAggregate = new Map<string, JourneyLiveNode>();

  for (const visit of nodeVisits) {
    const existing = nodeAggregate.get(visit.nodeId) ?? {
      nodeId: visit.nodeId,
      total: 0,
      completed: 0,
      failed: 0,
      durationAvgSeconds: 0,
    };
    existing.total += 1;
    if (visit.status === "DONE") existing.completed += 1;
    if (visit.status === "FAILED" || visit.status === "ERROR") existing.failed += 1;

    if (visit.enteredAt && visit.exitedAt) {
      const diff = (visit.exitedAt.getTime() - visit.enteredAt.getTime()) / 1000;
      existing.durationAvgSeconds =
        existing.durationAvgSeconds === 0
          ? diff
          : (existing.durationAvgSeconds + diff) / 2;
    }

    nodeAggregate.set(visit.nodeId, existing);
  }

  return {
    journey_id: journeyId,
    entries,
    active_trips: active,
    exit_reasons: exitGroups.map((item) => ({
      reason: item.exitReason,
      count: item._count,
    })),
    nodes: Array.from(nodeAggregate.values()),
  };
}

export type FunnelStageInput = {
  name: string;
  event: string;
  windowDays?: number;
};

export type FunnelInput = {
  stages: FunnelStageInput[];
  start?: string;
  end?: string;
};

export async function computeFunnel(prisma: PrismaClient, input: FunnelInput) {
  if (!input.stages.length) throw new Error("funnel_requires_stages");

  const startDate = input.start ? new Date(input.start) : undefined;
  const endDate = input.end ? new Date(input.end) : undefined;

  const stageMaps: Array<Map<string, Date>> = [];

  for (const stage of input.stages) {
    const rows = await prisma.event.findMany({
      where: {
        name: stage.event,
        userId: { not: null },
        ...(startDate || endDate
          ? {
              occurredAt: {
                ...(startDate ? { gte: startDate } : {}),
                ...(endDate ? { lte: endDate } : {}),
              },
            }
          : {}),
      },
      orderBy: { occurredAt: "asc" },
      select: { userId: true, occurredAt: true },
    });

    const stageMap = new Map<string, Date>();
    for (const row of rows) {
      const userId = row.userId;
      if (!userId || stageMap.has(userId)) continue;
      stageMap.set(userId, row.occurredAt);
    }
    stageMaps.push(stageMap);
  }

  if (!stageMaps[0].size) {
    return { stages: [], totalUsers: 0 };
  }

  const stageResults: Array<{
    name: string;
    count: number;
    conversionRate: number;
    avgTimeSeconds: number;
  }> = [];

  let eligibleUsers = new Set(stageMaps[0].keys());
  const firstStageMap = stageMaps[0];

  stageResults.push({
    name: input.stages[0].name,
    count: eligibleUsers.size,
    conversionRate: 1,
    avgTimeSeconds: 0,
  });

  for (let i = 1; i < input.stages.length; i += 1) {
    const prevMap = stageMaps[i - 1];
    const currentMap = stageMaps[i];
    const stageDef = input.stages[i];

    const nextEligible = new Set<string>();
    let timeSum = 0;
    let timeCount = 0;

    const windowMs = stageDef.windowDays ? stageDef.windowDays * 24 * 3600 * 1000 : undefined;

    for (const userId of eligibleUsers) {
      const prevTime = prevMap.get(userId);
      const currTime = currentMap.get(userId);
      if (!prevTime || !currTime) continue;
      if (windowMs && currTime.getTime() - prevTime.getTime() > windowMs) continue;
      nextEligible.add(userId);
      const firstTime = firstStageMap.get(userId);
      if (firstTime) {
        timeSum += (currTime.getTime() - firstTime.getTime()) / 1000;
        timeCount += 1;
      }
    }

    eligibleUsers = nextEligible;
    const prevCount = stageResults[i - 1]?.count || 1;
    stageResults.push({
      name: stageDef.name,
      count: eligibleUsers.size,
      conversionRate: prevCount ? eligibleUsers.size / prevCount : 0,
      avgTimeSeconds: timeCount ? timeSum / timeCount : 0,
    });
  }

  return {
    totalUsers: stageResults[0].count,
    stages: stageResults,
  };
}

type CohortInput = {
  metricEvent: string;
  periods?: number;
  interval?: "week" | "month";
};

export async function computeCohorts(prisma: PrismaClient, input: CohortInput) {
  const periods = input.periods ?? 6;
  const interval = input.interval ?? "week";
  const users = await prisma.user.findMany({
    select: { id: true, createdAt: true },
  });

  if (!users.length) {
    return { interval, periods, cohorts: [] };
  }

  const cohortMap = new Map<
    string,
    { size: number; buckets: number[]; createdAt: Date }
  >();
  const userInfo = new Map<string, { cohortKey: string; createdAt: Date }>();

  for (const user of users) {
    const createdAt = user.createdAt ?? new Date();
    const dt = DateTime.fromJSDate(createdAt);
    const cohort = interval === "month" ? dt.startOf("month") : dt.startOf("week");
    const key = cohort.toISODate() ?? cohort.toFormat("yyyy-LL-dd");

    userInfo.set(user.id, { cohortKey: key, createdAt });
    if (!cohortMap.has(key)) {
      cohortMap.set(key, {
        size: 0,
        buckets: Array.from({ length: periods }, () => 0),
        createdAt: cohort.toJSDate(),
      });
    }
    cohortMap.get(key)!.size += 1;
  }

  const metricEvents = await prisma.event.findMany({
    where: {
      name: input.metricEvent,
      userId: { in: Array.from(userInfo.keys()) },
    },
    select: { userId: true, occurredAt: true },
  });

  for (const evt of metricEvents) {
    if (!evt.userId) continue;
    const info = userInfo.get(evt.userId);
    if (!info) continue;
    const cohort = cohortMap.get(info.cohortKey);
    if (!cohort) continue;

    const start = DateTime.fromJSDate(info.createdAt);
    const occurred = DateTime.fromJSDate(evt.occurredAt);
    const diff =
      interval === "month"
        ? Math.floor(occurred.diff(start, "months").months)
        : Math.floor(occurred.diff(start, "weeks").weeks);

    if (diff >= 0 && diff < periods) {
      cohort.buckets[diff] += 1;
    }
  }

  const cohorts = Array.from(cohortMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([key, value]) => {
      const retention = value.buckets.map((count) =>
        value.size ? count / value.size : 0
      );
      return {
        cohort: key,
        size: value.size,
        buckets: value.buckets,
        retention,
      };
    });

  return { interval, periods, cohorts };
}

export type StoQuery = {
  entityType?: string;
  entityId?: string;
  userId?: string;
  limit?: number;
  offset?: number;
};

export async function listStoDecisions(prisma: PrismaClient, query: StoQuery) {
  const where: Prisma.StoDecisionWhereInput = {};
  if (query.entityType) where.entityType = query.entityType;
  if (query.entityId) where.entityId = query.entityId;
  if (query.userId) where.userId = query.userId;

  const decisions = await prisma.stoDecision.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: Math.min(query.limit ?? 100, 500),
    skip: query.offset ?? 0,
  });

  const avgUplift =
    decisions.length > 0
      ? decisions.reduce((sum, d) => sum + (d.upliftScore ?? 0), 0) /
        decisions.length
      : 0;

  return {
    average_uplift: avgUplift,
    count: decisions.length,
    decisions,
  };
}
