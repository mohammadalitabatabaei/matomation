import { describe, expect, it } from "vitest";
import { isWithinDnd, shiftOutOfDnd } from "../src/services/dnd";

describe("dnd logic", () => {
  it("detects when inside DND window", () => {
    const outside = new Date("2025-01-01T12:30:00Z");
    expect(
      isWithinDnd(outside, "Asia/Tehran", [
        { start: "21:00", end: "08:00" },
      ])
    ).toBe(false);

    const quiet = new Date("2025-01-01T18:30:00Z");
    expect(
      isWithinDnd(quiet, "America/New_York", [
        { start: "09:00", end: "19:00" },
      ])
    ).toBe(true);
  });

  it("shifts timestamp to end of quiet hours", () => {
    const base = new Date("2025-01-01T21:30:00Z");
    const { date: shifted, adjusted } = shiftOutOfDnd(base, "Asia/Tehran", [
      { start: "21:00", end: "07:00" },
    ]);
    expect(adjusted).toBe(true);
    expect(shifted.getTime()).toBeGreaterThan(base.getTime());
  });
});
