import { describe, expect, it } from "vitest";
import type { OneTimeCampaignPayload } from "@pma/contracts";
import { previewOneTimeCampaign } from "../src/services/campaign-planner";
import { Channel } from "@prisma/client";

type MockUser = {
  id: string;
  email: string | null;
  phone: string | null;
  timezone: string | null;
  channels: Array<{ channel: Channel; reachable: boolean; consent: boolean; dndStart?: string | null; dndEnd?: string | null }>;
};

const users: MockUser[] = [
  {
    id: "u-1",
    email: "a@example.com",
    phone: "+989111111111",
    timezone: "Asia/Tehran",
    channels: [
      { channel: "EMAIL", reachable: true, consent: true },
      { channel: "SMS", reachable: true, consent: true },
    ],
  },
  {
    id: "u-2",
    email: "b@example.com",
    phone: "+971500000000",
    timezone: "Asia/Dubai",
    channels: [{ channel: "EMAIL", reachable: true, consent: true }],
  },
  {
    id: "u-3",
    email: "c@example.com",
    phone: null,
    timezone: "Europe/London",
    channels: [{ channel: "EMAIL", reachable: true, consent: true }],
  },
];

const basePrisma = {
  template: {
    findUnique: async () => ({
      id: "tpl",
      name: "Welcome",
      channel: "EMAIL",
      type: "marketing",
      subject: "Hello",
      body: { html: "<p>Hi</p>" },
    }),
  },
  segment: {
    findUnique: async () => ({ id: "seg", metadata: {} }),
  },
  user: {
    findMany: async () => users,
  },
  campaignSend: {
    count: async () => 0,
  },
} as any;

describe("previewOneTimeCampaign", () => {
  const payload: OneTimeCampaignPayload = {
    name: "Test",
    channel: "EMAIL",
    segment_id: "seg",
    template_id: "tpl",
    schedule: { type: "now", user_timezone: false },
    sto: false,
  };

  it("plans sends for all reachable users", async () => {
    const stats = await previewOneTimeCampaign(basePrisma, payload);
    expect(stats.audience).toBe(3);
    expect(stats.scheduled).toBe(3);
    expect(stats.skipped).toBe(0);
  });

  it("skips users during DND window", async () => {
    const stats = await previewOneTimeCampaign(basePrisma, {
      ...payload,
      schedule: { type: "later", user_timezone: true, at: "2025-01-01T22:00:00Z" },
      dnd: { start: "21:00", end: "08:00" },
    });
    expect(stats.skipped).toBe(3);
    expect(stats.skipReasons.DND_ACTIVE).toBe(3);
  });

  it("respects frequency cap", async () => {
    const prisma = {
      ...basePrisma,
      campaignSend: {
        count: async () => 5,
      },
    } as any;

    const stats = await previewOneTimeCampaign(prisma, {
      ...payload,
      frequency_cap: { scope: "global", day: 1 },
    });
    expect(stats.frequencySkips).toBe(3);
  });
});
