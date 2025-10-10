import type { Request } from "express";
import { prisma } from "../lib/prisma";
import { Prisma } from "@prisma/client";

type AuditParams = {
  scope: string;
  scopeId?: string | null;
  action: string;
  actorId?: string | null;
  actorEmail?: string | null;
  metadata?: Record<string, any> | null;
};

export async function logAudit(entry: AuditParams) {
  try {
    await prisma.auditLog.create({
      data: {
        scope: entry.scope,
        scopeId: entry.scopeId ?? null,
        action: entry.action,
        actorId: entry.actorId ?? null,
        actorEmail: entry.actorEmail ?? null,
        metadata: entry.metadata ?? Prisma.JsonNull,
      },
    });
  } catch (error) {
    // Avoid throwing from audit failures; instead log quietly.
    console.error("[audit] failed to persist", error);
  }
}

export function actorFromRequest(req: Request): {
  actorId?: string | null;
  actorEmail?: string | null;
} {
  return {
    actorId: req.header("x-user-id") ?? null,
    actorEmail: req.header("x-user-email") ?? null,
  };
}
