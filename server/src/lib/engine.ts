// src/lib/engine.ts
import { prisma } from "./prisma";
import { journeyQueue, defaultJobOpts } from "./redis";

export type RFNode = { id: string; type: string; data?: any };
export type RFEdge = { id: string; source: string; target: string; label?: string };

export async function getLatestGraph(journeyId: string): Promise<{nodes: RFNode[], edges: RFEdge[]}> {
  const v = await prisma.journeyVersion.findFirst({
    where: { journeyId },
    orderBy: { createdAt: "desc" },
  });
  if (!v) throw new Error("Journey graph not found");
  return { nodes: (v.nodes as any) || [], edges: (v.edges as any) || [] };
}

export function nextEdges(edges: RFEdge[], nodeId: string) {
  return edges.filter(e => e.source === nodeId);
}

export async function enqueueNextStep(journeyId: string, instanceId: string, nextNodeId: string, delayMs = 0) {
  await journeyQueue.add(
    "journey:step",
    { journeyId, instanceId, nodeId: nextNodeId },
    { ...defaultJobOpts, delay: Math.max(0, delayMs) }
  );
}

export async function runNode(opts: {
  journeyId: string;
  instanceId: string;
  node: RFNode;
  nodes: RFNode[];
  edges: RFEdge[];
}) {
  const { journeyId, instanceId, node, edges } = opts;

  const step = await prisma.journeyStep.create({
    data: { instanceId, nodeId: node.id, type: node.type, status: "PENDING" }
  });

  try {
    if (node.type === "trigger") {
      const next = nextEdges(edges, node.id)[0];
      if (next) {
        await prisma.journeyInstance.update({ where: { id: instanceId }, data: { currentNode: next.target } });
        await enqueueNextStep(journeyId, instanceId, next.target);
      }
    } else if (node.type === "action") {
      const channel = node.data?.channel || "SMS";
      const text = node.data?.text || "";
      console.log("[ACTION]", channel, text, { journeyId, instanceId });

      const next = nextEdges(edges, node.id)[0];
      if (next) {
        await prisma.journeyInstance.update({ where: { id: instanceId }, data: { currentNode: next.target } });
        await enqueueNextStep(journeyId, instanceId, next.target);
      } else {
        await prisma.journeyInstance.update({ where: { id: instanceId }, data: { status: "COMPLETED", currentNode: null } });
        await prisma.journeyRunMetric.update({ where: { journeyId }, data: { active: { decrement: 1 }, exited: { increment: 1 } } });
      }
    } else if (node.type === "delay") {
      const hours = Number(node.data?.hours || 0);
      const ms = Math.max(0, Math.round(hours * 3600 * 1000));
      const next = nextEdges(edges, node.id)[0];
      if (next) {
        await prisma.journeyInstance.update({ where: { id: instanceId }, data: { currentNode: next.target } });
        await enqueueNextStep(journeyId, instanceId, next.target, ms);
      } else {
        await prisma.journeyInstance.update({ where: { id: instanceId }, data: { status: "COMPLETED", currentNode: null } });
        await prisma.journeyRunMetric.update({ where: { journeyId }, data: { active: { decrement: 1 }, exited: { increment: 1 } } });
      }
    } else if (node.type === "condition") {
      const inst = await prisma.journeyInstance.findUnique({ where: { id: instanceId } });
      const customer = inst ? await prisma.customer.findUnique({ where: { id: inst.customerId } }) : null;
      const threshold = Number(node.data?.threshold || 0);
      const pass = (customer?.aov || 0) >= threshold;

      const outs = nextEdges(edges, node.id);
      const picked = outs.find(e => (pass ? (e.label || "").includes("بله") : (e.label || "").includes("خیر"))) || outs[0];

      if (picked) {
        await prisma.journeyInstance.update({ where: { id: instanceId }, data: { currentNode: picked.target } });
        await enqueueNextStep(journeyId, instanceId, picked.target);
      } else {
        await prisma.journeyInstance.update({ where: { id: instanceId }, data: { status: "COMPLETED", currentNode: null } });
        await prisma.journeyRunMetric.update({ where: { journeyId }, data: { active: { decrement: 1 }, exited: { increment: 1 } } });
      }
    } else {
      await prisma.journeyInstance.update({ where: { id: instanceId }, data: { status: "COMPLETED", currentNode: null } });
      await prisma.journeyRunMetric.update({ where: { journeyId }, data: { active: { decrement: 1 }, exited: { increment: 1 } } });
    }

    await prisma.journeyStep.update({ where: { id: step.id }, data: { status: "DONE", finishedAt: new Date() } });
  } catch (err: any) {
    await prisma.journeyStep.update({ where: { id: step.id }, data: { status: "ERROR", error: String(err), finishedAt: new Date() } });
    throw err;
  }
}
