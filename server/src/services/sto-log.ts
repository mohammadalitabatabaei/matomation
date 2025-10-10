import { prisma } from "../lib/prisma";
import { Prisma } from "@prisma/client";
import type { StoDecision } from "@prisma/client";

type StoEntry = {
  entityType: StoDecision["entityType"];
  entityId: StoDecision["entityId"];
  userId: StoDecision["userId"];
  baselineAt: Date;
  chosenAt: Date;
  upliftScore?: number | null;
  reason?: string | null;
  metadata?: Record<string, any> | null;
};

export async function recordStoDecision(entry: StoEntry) {
  try {
    await prisma.stoDecision.create({
      data: {
        entityType: entry.entityType,
        entityId: entry.entityId,
        userId: entry.userId,
        baselineAt: entry.baselineAt,
        chosenAt: entry.chosenAt,
        upliftScore: entry.upliftScore ?? null,
        reason: entry.reason ?? null,
        metadata: entry.metadata ?? Prisma.JsonNull,
      },
    });
  } catch (error) {
    console.error("[sto] failed to record decision", error);
  }
}
