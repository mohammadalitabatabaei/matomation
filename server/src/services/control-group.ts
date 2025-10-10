import { createHash } from "crypto";

export type ControlGroupConfig = {
  enabled: boolean;
  pct: number; // 0-50 per product requirements
};

export type ControlAssignment = {
  bucket: number;
  variant: "control" | "test";
};

export function assignControlGroup(
  userId: string,
  campaignId: string,
  config?: ControlGroupConfig | null
): ControlAssignment | null {
  if (!config?.enabled || config.pct <= 0) return null;

  const hash = createHash("sha256")
    .update(`${campaignId}:${userId}`)
    .digest();
  const bucket = hash.readUInt32BE(0) % 100;
  const inControl = bucket < config.pct;
  return {
    bucket,
    variant: inControl ? "control" : "test",
  };
}
