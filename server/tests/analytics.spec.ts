import { describe, expect, it, vi } from "vitest";
import {
  computeFunnel,
  computeCohorts,
  listStoDecisions,
  getJourneyLiveMetrics,
} from "../src/services/analytics";

const mockPrisma = () => ({
  event: {
    findMany: vi.fn(),
  },
  user: {
    findMany: vi.fn(),
  },
  stoDecision: {
    findMany: vi.fn(),
  },
  journey: {
    findUnique: vi.fn(),
  },
  journeyTrip: {
    groupBy: vi.fn(),
  },
  journeyNodeVisit: {
    findMany: vi.fn(),
  },
} as any);

describe("analytics services", () => {
  it("computes funnel conversions", async () => {
    const prisma = mockPrisma();
    prisma.event.findMany
      .mockResolvedValueOnce([
        { userId: "u1", occurredAt: new Date("2024-01-01T10:00:00Z") },
        { userId: "u2", occurredAt: new Date("2024-01-02T11:00:00Z") },
      ])
      .mockResolvedValueOnce([
        { userId: "u1", occurredAt: new Date("2024-01-01T12:00:00Z") },
      ]);

    const result = await computeFunnel(prisma, {
      stages: [
        { name: "Viewed", event: "view" },
        { name: "Purchased", event: "purchase" },
      ],
    });

    expect(result.totalUsers).toBe(2);
    expect(result.stages[1].count).toBe(1);
    expect(result.stages[1].conversionRate).toBeCloseTo(0.5);
  });

  it("computes cohorts", async () => {
    const prisma = mockPrisma();
    prisma.user.findMany.mockResolvedValue([
      { id: "u1", createdAt: new Date("2024-01-01") },
      { id: "u2", createdAt: new Date("2024-01-08") },
    ]);
    prisma.event.findMany.mockResolvedValue([
      { userId: "u1", occurredAt: new Date("2024-01-03") },
      { userId: "u1", occurredAt: new Date("2024-01-10") },
      { userId: "u2", occurredAt: new Date("2024-01-15") },
    ]);

    const result = await computeCohorts(prisma, {
      metricEvent: "purchase",
      periods: 3,
      interval: "week",
    });

    expect(result.cohorts.length).toBeGreaterThan(0);
    const first = result.cohorts[0];
    expect(first.size).toBeGreaterThan(0);
    expect(first.retention[0]).toBeGreaterThanOrEqual(0);
  });

  it("lists STO decisions with aggregates", async () => {
    const prisma = mockPrisma();
    prisma.stoDecision.findMany.mockResolvedValue([
      {
        id: "1",
        entityType: "campaign_send",
        entityId: "send1",
        userId: "u1",
        baselineAt: new Date(),
        chosenAt: new Date(),
        upliftScore: 0.1,
        reason: "stub",
        metadata: null,
        createdAt: new Date(),
      },
    ]);

    const result = await listStoDecisions(prisma, { entityType: "campaign_send" });
    expect(result.count).toBe(1);
    expect(result.average_uplift).toBeCloseTo(0.1);
  });

  it("returns journey live metrics", async () => {
    const prisma = mockPrisma();
    prisma.journey.findUnique.mockResolvedValue({ id: "j1" });
    prisma.journeyTrip.groupBy
      .mockResolvedValueOnce([
        { status: "RUNNING", _count: 2 },
        { status: "COMPLETED", _count: 1 },
      ])
      .mockResolvedValueOnce([
        { exitReason: "COMPLETED", _count: 1 },
      ]);
    prisma.journeyNodeVisit.findMany.mockResolvedValue([
      {
        nodeId: "n1",
        status: "DONE",
        enteredAt: new Date("2024-01-01T10:00:00Z"),
        exitedAt: new Date("2024-01-01T10:05:00Z"),
        data: {},
      },
    ]);

    const result = await getJourneyLiveMetrics(prisma, "j1");
    expect(result.active_trips).toBe(2);
    expect(result.nodes[0].total).toBe(1);
  });
});
