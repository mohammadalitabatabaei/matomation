import { describe, expect, it } from "vitest";
import { assignControlGroup } from "../src/services/control-group";

describe("control group assignment", () => {
  it("assigns deterministic bucket per user", () => {
    const cfg = { enabled: true, pct: 20 } as const;
    const a = assignControlGroup("user-1", "campaign-1", cfg);
    const b = assignControlGroup("user-1", "campaign-1", cfg);
    expect(a?.bucket).toBe(b?.bucket);
    expect(a?.variant).toBe(b?.variant);
  });

  it("returns null when disabled", () => {
    const assignment = assignControlGroup("user-1", "campaign-1", { enabled: false, pct: 10 });
    expect(assignment).toBeNull();
  });
});
