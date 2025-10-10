import { DateTime } from "luxon";

export type StoResult = {
  slot: Date;
  baseline: Date;
  upliftScore: number;
  reason: string;
};

export function selectStoSlot(opts: {
  enabled: boolean;
  baseline: Date;
  userId: string;
  channel: string;
}): StoResult {
  const { enabled, baseline } = opts;
  if (!enabled) {
    return {
      slot: baseline,
      baseline,
      upliftScore: 0,
      reason: "sto_disabled",
    };
  }

  // Placeholder heuristic: nudge by +30 minutes to simulate uplift.
  const dt = DateTime.fromJSDate(baseline).plus({ minutes: 30 });
  return {
    slot: dt.toJSDate(),
    baseline,
    upliftScore: 0.05,
    reason: "stub_sto_offset_30m",
  };
}
