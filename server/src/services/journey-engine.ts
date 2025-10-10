import { TripExitReason, TripStatus } from "@prisma/client";
import type {
  Channel,
  Journey,
  JourneyNodeVisit,
  JourneyTrip,
  User,
  UserChannelPreference,
} from "@prisma/client";
import { Duration } from "luxon";
import { prisma } from "../lib/prisma";
import { journeyQueue, defaultJobOpts } from "../lib/redis";
import { logger } from "../logger";
import { getEmailProvider } from "../providers/email";
import { getSmsProvider } from "../providers/sms";
import { selectStoSlot } from "./sto";
import { assignControlGroup } from "./control-group";
import { isWithinDnd } from "./dnd";
import { checkFrequencyCap, type FrequencyCapConfig } from "./frequency-cap";
import { recordStoDecision } from "./sto-log";

type JourneyNodeConfig = {
  id: string;
  type: string;
  cfg?: Record<string, any>;
  data?: Record<string, any>;
};

type JourneyEdgeConfig = {
  from: string;
  to: string;
  cond?: Record<string, any>;
};

type JourneyDefinition = {
  nodes: JourneyNodeConfig[];
  edges: JourneyEdgeConfig[];
};

type JourneyContext = {
  journey: Journey;
  trip: JourneyTrip & { user: User & { channels: UserChannelPreference[] } };
  node: JourneyNodeConfig;
  definition: JourneyDefinition;
  visit: JourneyNodeVisit;
  now: Date;
};

const emailProvider = getEmailProvider();
const smsProvider = getSmsProvider();

export type StartTripInput = {
  journeyId: string;
  userId: string;
  metadata?: Record<string, unknown>;
};

export async function startJourneyTrip(input: StartTripInput) {
  const journey = await prisma.journey.findUnique({
    where: { id: input.journeyId },
  });
  if (!journey) {
    throw new Error("journey_not_found");
  }

  const user = await prisma.user.findUnique({ where: { id: input.userId }, include: { channels: true } });
  if (!user) {
    throw new Error("user_not_found");
  }

  const definition = (journey.definition as JourneyDefinition | null) ?? { nodes: [], edges: [] };
  if (!definition.nodes.length) {
    throw new Error("journey_definition_empty");
  }

  const controlAssignment = assignControlGroup(user.id, journey.id, journey.controlGroup as any);

  const trip = await prisma.journeyTrip.create({
    data: {
      journeyId: journey.id,
      userId: user.id,
      status: controlAssignment?.variant === "control" ? TripStatus.EXITED : TripStatus.RUNNING,
      exitReason: controlAssignment?.variant === "control" ? TripExitReason.CONTROL_GROUP : null,
      metadata: {
        control: controlAssignment,
        ...input.metadata,
      },
    },
  });

  await prisma.journeyLog.create({
    data: {
      journeyId: journey.id,
      tripId: trip.id,
      level: "info",
      message: controlAssignment?.variant === "control" ? "trip_assigned_control" : "trip_started",
      details: {
        userId: user.id,
        control: controlAssignment,
      },
    },
  });

  if (controlAssignment?.variant === "control") {
    return { trip, skipped: true } as const;
  }

  const startNodes = definition.nodes.filter((node) => node.type === "input" || node.type === "trigger");
  if (!startNodes.length) {
    throw new Error("no_start_node");
  }

  for (const node of startNodes) {
    await enqueueNode({
      journeyId: journey.id,
      tripId: trip.id,
      nodeId: node.id,
      delayMs: 0,
    });
  }

  return { trip, skipped: false } as const;
}

export async function enqueueNode(opts: { journeyId: string; tripId: string; nodeId: string; delayMs?: number }) {
  const delay = Math.max(0, opts.delayMs ?? 0);
  await journeyQueue.add(
    "journey:step",
    { journeyId: opts.journeyId, tripId: opts.tripId, nodeId: opts.nodeId },
    {
      ...defaultJobOpts,
      delay,
      attempts: 5,
      backoff: { type: "exponential", delay: 30_000 },
    }
  );
}

export async function processJourneyJob(job: { data: { journeyId: string; tripId: string; nodeId: string } }) {
  const { journeyId, tripId, nodeId } = job.data;

  const [journey, trip] = await Promise.all([
    prisma.journey.findUnique({ where: { id: journeyId } }),
    prisma.journeyTrip.findUnique({ where: { id: tripId }, include: { user: { include: { channels: true } } } }),
  ]);

  if (!journey || !trip) {
    logger.warn({ journeyId, tripId }, "journey job missing journey or trip");
    return;
  }

  if (trip.status !== TripStatus.RUNNING) {
    logger.debug({ tripId }, "trip already finished");
    return;
  }

  const definition = (journey.definition as JourneyDefinition | null) ?? { nodes: [], edges: [] };
  const node = definition.nodes.find((n) => n.id === nodeId);
  if (!node) {
    logger.error({ journeyId, tripId, nodeId }, "node_not_found");
    await markTripFailed(tripId, "node_not_found");
    return;
  }

  const visit = await prisma.journeyNodeVisit.create({
    data: {
      tripId,
      nodeId: node.id,
      kind: node.type,
      status: "RUNNING",
      data: {},
    },
  });

  const context: JourneyContext = {
    journey,
    trip,
    node,
    definition,
    visit,
    now: new Date(),
  };

  try {
    await executeNode(context);
  } catch (error) {
    logger.error({ error, journeyId, tripId, nodeId }, "node_execution_failed");
    await prisma.journeyNodeVisit.update({
      where: { id: visit.id },
      data: {
        status: "FAILED",
        exitedAt: new Date(),
        data: {
          error: `${error}`,
        },
      },
    });
    await markTripFailed(tripId, "NODE_ERROR");
  }
}

async function executeNode(ctx: JourneyContext) {
  switch (ctx.node.type) {
    case "input":
    case "trigger":
      await completeVisit(ctx, { status: "DONE" });
      await routeNext(ctx, ctx.definition.edges.filter((e) => e.from === ctx.node.id));
      return;
    case "output":
    case "end":
      await completeVisit(ctx, { status: "DONE" });
      await finishTrip(ctx.trip.id, TripExitReason.EXIT_NODE);
      return;
    case "wait":
    case "delay":
      await handleWaitNode(ctx);
      return;
    case "condition":
      await handleConditionNode(ctx);
      return;
    case "split":
    case "ab":
      await handleSplitNode(ctx);
      return;
    case "webhook":
      await handleWebhookNode(ctx);
      return;
    case "email":
    case "sms":
    case "action":
    default:
      await handleActionNode(ctx);
      return;
  }
}

async function completeVisit(ctx: JourneyContext, options: { status: string; data?: Record<string, unknown> }) {
  await prisma.journeyNodeVisit.update({
    where: { id: ctx.visit.id },
    data: {
      status: options.status,
      exitedAt: new Date(),
      data: {
        ...(ctx.visit.data as any ?? {}),
        ...(options.data ?? {}),
      },
    },
  });
}

async function routeNext(ctx: JourneyContext, edges: JourneyEdgeConfig[]) {
  if (!edges.length) {
    await finishTrip(ctx.trip.id, TripExitReason.COMPLETED);
    return;
  }

  for (const edge of edges) {
    await enqueueNode({ journeyId: ctx.journey.id, tripId: ctx.trip.id, nodeId: edge.to });
  }
}

async function handleWaitNode(ctx: JourneyContext) {
  const config = ctx.node.cfg ?? {};
  const wait = config.wait ?? ctx.node.cfg?.delay ?? {};

  let delayMs = 0;
  if (wait.ms) {
    delayMs = Number(wait.ms);
  } else if (wait.duration) {
    try {
      delayMs = Duration.fromISO(wait.duration).as("milliseconds");
    } catch (err) {
      logger.warn({ err }, "invalid_wait_duration");
    }
  } else if (wait.hours) {
    delayMs = Number(wait.hours) * 3600 * 1000;
  } else if (typeof wait.minutes === "number") {
    delayMs = wait.minutes * 60 * 1000;
  }

  if (delayMs <= 0) {
    await completeVisit(ctx, { status: "DONE" });
    await routeNext(ctx, ctx.definition.edges.filter((e) => e.from === ctx.node.id));
    return;
  }

  await completeVisit(ctx, {
    status: "WAITING",
    data: { delayMs },
  });

  const nextEdge = ctx.definition.edges.find((e) => e.from === ctx.node.id);
  if (!nextEdge) {
    await finishTrip(ctx.trip.id, TripExitReason.COMPLETED);
    return;
  }

  await enqueueNode({
    journeyId: ctx.journey.id,
    tripId: ctx.trip.id,
    nodeId: nextEdge.to,
    delayMs,
  });
}

async function handleConditionNode(ctx: JourneyContext) {
  const predicate = ctx.node.cfg?.predicate ?? ctx.node.cfg?.condition;
  const result = evaluatePredicate(predicate, ctx.trip);
  await completeVisit(ctx, {
    status: "DONE",
    data: { result },
  });

  const edges = ctx.definition.edges.filter((e) => e.from === ctx.node.id);
  if (!edges.length) {
    await finishTrip(ctx.trip.id, TripExitReason.COMPLETED);
    return;
  }

  const yesEdge = edges.find((edge) => matchesLabel(edge, ["yes", "true", "بله"]));
  const noEdge = edges.find((edge) => matchesLabel(edge, ["no", "false", "خیر"]));

  const target = result ? yesEdge ?? edges[0] : noEdge ?? edges[0];
  await enqueueNode({ journeyId: ctx.journey.id, tripId: ctx.trip.id, nodeId: target.to });
}

async function handleSplitNode(ctx: JourneyContext) {
  const edges = ctx.definition.edges.filter((e) => e.from === ctx.node.id);
  if (!edges.length) {
    await completeVisit(ctx, { status: "DONE" });
    await finishTrip(ctx.trip.id, TripExitReason.COMPLETED);
    return;
  }

  const mode = ctx.node.cfg?.mode ?? "branch";
  if (mode === "ab" || ctx.node.cfg?.arms) {
    const arms = ctx.node.cfg?.arms ?? edges.map((edge) => ({ id: edge.to, pct: 100 / edges.length }));
    const roll = Math.random() * 100;
    let cumulative = 0;
    let selectedEdge = edges[0];
    for (let i = 0; i < arms.length; i += 1) {
      cumulative += Number(arms[i].pct ?? 0);
      if (roll <= cumulative) {
        selectedEdge = edges[i] ?? edges[0];
        break;
      }
    }
    await completeVisit(ctx, {
      status: "DONE",
      data: { arm: selectedEdge.to },
    });
    await enqueueNode({ journeyId: ctx.journey.id, tripId: ctx.trip.id, nodeId: selectedEdge.to });
    return;
  }

  await completeVisit(ctx, { status: "DONE" });
  for (const edge of edges) {
    await enqueueNode({ journeyId: ctx.journey.id, tripId: ctx.trip.id, nodeId: edge.to });
  }
}

async function handleWebhookNode(ctx: JourneyContext) {
  const cfg = ctx.node.cfg ?? {};
  const url = cfg.url ?? cfg.endpoint;
  if (!url) {
    await completeVisit(ctx, {
      status: "SKIPPED",
      data: { reason: "missing_url" },
    });
    await routeNext(ctx, ctx.definition.edges.filter((e) => e.from === ctx.node.id));
    return;
  }

  const journeyMeta = (ctx.journey.metadata as Record<string, any> | null) ?? {};
  const secret = cfg.secret ?? journeyMeta.webhookSecret;
  const payload = {
    journeyId: ctx.journey.id,
    tripId: ctx.trip.id,
    nodeId: ctx.node.id,
    userId: ctx.trip.userId,
    timestamp: new Date().toISOString(),
  };

  try {
    await callSignedWebhook(url, payload, secret);
    await completeVisit(ctx, {
      status: "DONE",
      data: { url },
    });
    await routeNext(ctx, ctx.definition.edges.filter((e) => e.from === ctx.node.id));
  } catch (error) {
    await completeVisit(ctx, {
      status: "FAILED",
      data: { error: `${error}` },
    });
    throw error;
  }
}

async function handleActionNode(ctx: JourneyContext) {
  const channel = normaliseChannel(ctx.node);
  const journeyCaps = (ctx.journey.caps as { frequency?: FrequencyCapConfig; dnd?: { start?: string; end?: string } } | null) ?? {};
  const timezone = ctx.trip.user.timezone ?? "UTC";
  const dndWindows = [] as Array<{ start?: string | null; end?: string | null }>;
  if (journeyCaps.dnd) dndWindows.push(journeyCaps.dnd);
  const channelPref = ctx.trip.user.channels.find((c) => c.channel === channel);
  if (channelPref) {
    dndWindows.push({ start: channelPref.dndStart, end: channelPref.dndEnd });
  }

  const baseline = ctx.now;

  if (isWithinDnd(baseline, timezone, dndWindows)) {
    await completeVisit(ctx, {
      status: "SKIPPED",
      data: { reason: "DND_ACTIVE" },
    });
    await routeNext(ctx, ctx.definition.edges.filter((e) => e.from === ctx.node.id));
    return;
  }

  const freqConfig = journeyCaps.frequency;
  const freqCheck = await checkFrequencyCap({
    prisma,
    userId: ctx.trip.userId,
    channel,
    when: new Date(),
    timezone,
    config: freqConfig ?? null,
  });

  if (!freqCheck.ok) {
    await completeVisit(ctx, {
      status: "SKIPPED",
      data: { reason: freqCheck.reason },
    });
    await routeNext(ctx, ctx.definition.edges.filter((e) => e.from === ctx.node.id));
    return;
  }

  const sto = selectStoSlot({
    enabled: Boolean(ctx.journey.stoEnabled),
    baseline,
    userId: ctx.trip.userId,
    channel,
  });

  const sendAt = sto.slot;

  try {
  if (channel === "EMAIL") {
    if (!ctx.trip.user.email) throw new Error("user_missing_email");
    await emailProvider.send({
      to: ctx.trip.user.email,
      subject: ctx.node.cfg?.subject ?? ctx.journey.name,
      html: ctx.node.cfg?.html ?? `<p>${ctx.node.cfg?.text ?? ctx.node.data?.label ?? "Email"}</p>`,
      text: ctx.node.cfg?.text ?? undefined,
    });
  } else if (channel === "SMS" || channel === "WHATSAPP") {
    if (!ctx.trip.user.phone) throw new Error("user_missing_phone");
    await smsProvider.send({
      to: ctx.trip.user.phone,
      text: ctx.node.cfg?.text ?? ctx.node.data?.label ?? "Message",
    });
    } else {
      logger.info({ channel, tripId: ctx.trip.id }, "no-op action channel executed");
    }

    await completeVisit(ctx, {
      status: "DONE",
      data: {
        channel,
        sto,
        sendAt,
      },
    });
    await recordStoDecision({
      entityType: "journey_node",
      entityId: `${ctx.journey.id}:${ctx.node.id}`,
      userId: ctx.trip.userId,
      baselineAt: baseline,
      chosenAt: sendAt,
      upliftScore: sto.upliftScore,
      reason: sto.reason,
      metadata: {
        journeyId: ctx.journey.id,
        tripId: ctx.trip.id,
        nodeId: ctx.node.id,
      },
    });
    await prisma.journeyLog.create({
      data: {
        journeyId: ctx.journey.id,
        tripId: ctx.trip.id,
        level: "info",
        message: "action_sent",
        details: {
          nodeId: ctx.node.id,
          channel,
        },
      },
    });
    await routeNext(ctx, ctx.definition.edges.filter((e) => e.from === ctx.node.id));
  } catch (error) {
    await completeVisit(ctx, {
      status: "FAILED",
      data: { error: `${error}` },
    });
    throw error;
  }
}

async function callSignedWebhook(url: string, payload: any, secret?: string) {
  const body = JSON.stringify(payload);
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (secret) {
    const crypto = await import("node:crypto");
    const signature = crypto.createHmac("sha256", secret).update(body).digest("hex");
    headers["X-PMA-Signature"] = signature;
  }
  const res = await fetch(url, {
    method: "POST",
    headers,
    body,
  });
  if (!res.ok) {
    throw new Error(`webhook_failed_${res.status}`);
  }
}

function matchesLabel(edge: JourneyEdgeConfig, candidates: string[]) {
  const label = (edge.cond?.label ?? "").toString().toLowerCase();
  return candidates.some((candidate) => label.includes(candidate));
}

function evaluatePredicate(predicate: any, trip: JourneyTrip) {
  if (!predicate) return true;
  if (typeof predicate === "boolean") return predicate;
  if (predicate.type === "attribute_eq") {
    const value = (trip.metadata as any)?.attributes?.[predicate.key];
    return value === predicate.value;
  }
  if (predicate.type === "segment_member") {
    return Boolean((trip.metadata as any)?.segments?.includes?.(predicate.segmentId));
  }
  return true;
}

function normaliseChannel(node: JourneyNodeConfig): Channel {
  const value = (node.cfg?.channel ?? node.type ?? "EMAIL") as string;
  const upper = value.toUpperCase();
  if (["SMS", "WHATSAPP", "PUSH", "WEB_PUSH", "IN_APP", "ON_SITE"].includes(upper)) {
    return upper as Channel;
  }
  return "EMAIL" as Channel;
}

async function finishTrip(tripId: string, reason: TripExitReason) {
  await prisma.journeyTrip.update({
    where: { id: tripId },
    data: {
      status: reason === TripExitReason.COMPLETED ? TripStatus.COMPLETED : TripStatus.EXITED,
      exitReason: reason,
      completedAt: new Date(),
    },
  });
}

async function markTripFailed(tripId: string, error: string) {
  await prisma.journeyTrip.update({
    where: { id: tripId },
    data: {
      status: TripStatus.FAILED,
      exitReason: TripExitReason.ERROR,
      completedAt: new Date(),
      metadata: {
        error,
      },
    },
  });
}
