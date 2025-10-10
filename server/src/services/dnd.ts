import { DateTime } from "luxon";

export type DndWindow = {
  start?: string | null;
  end?: string | null;
};

function parseClock(clock?: string | null): { hour: number; minute: number } | null {
  if (!clock) return null;
  const match = /^(\d{2}):(\d{2})$/.exec(clock.trim());
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return { hour, minute };
}

function windowBounds(
  date: DateTime,
  window: DndWindow
): { start: DateTime; end: DateTime } | null {
  const startClock = parseClock(window.start);
  const endClock = parseClock(window.end);
  if (!startClock || !endClock) return null;

  const start = date.set({
    hour: startClock.hour,
    minute: startClock.minute,
    second: 0,
    millisecond: 0,
  });
  let end = date.set({
    hour: endClock.hour,
    minute: endClock.minute,
    second: 0,
    millisecond: 0,
  });

  if (end <= start) {
    end = end.plus({ days: 1 });
  }

  return { start, end };
}

export function isWithinDnd(
  target: Date,
  timezone: string | null | undefined,
  windows: DndWindow[]
): boolean {
  if (!windows.length) return false;
  const zone = timezone || "UTC";
  const dt = DateTime.fromJSDate(target, { zone });
  return windows.some((window) => {
    const bounds = windowBounds(dt, window);
    if (!bounds) return false;
    // Normalize to span that covers the target time
    let { start, end } = bounds;
    if (dt < start) {
      start = start.minus({ days: 1 });
      end = end.minus({ days: 1 });
    }
    if (dt >= start && dt < end) {
      return true;
    }
    return false;
  });
}

export function shiftOutOfDnd(
  target: Date,
  timezone: string | null | undefined,
  windows: DndWindow[]
): { date: Date; adjusted: boolean } {
  if (!windows.length) {
    return { date: target, adjusted: false };
  }
  const zone = timezone || "UTC";
  let dt = DateTime.fromJSDate(target, { zone });
  let adjusted = false;

  for (const window of windows) {
    let safety = 0;
    while (true) {
      const bounds = windowBounds(dt, window);
      if (!bounds) break;

      let { start, end } = bounds;
      if (dt < start) {
        start = start.minus({ days: 1 });
        end = end.minus({ days: 1 });
      }

      if (dt >= start && dt < end) {
        dt = end;
        adjusted = true;
        safety += 1;
        if (safety > 3) break;
        continue;
      }
      break;
    }
  }

  return { date: dt.setZone("UTC").toJSDate(), adjusted };
}
