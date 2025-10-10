import type { PrismaClient, User, UserChannelPreference } from "@prisma/client";
import { Prisma } from "@prisma/client";

type SegmentMetadata = {
  filters?: {
    city?: string;
    tag?: string;
  };
};

export type SegmentMember = User & { channels: UserChannelPreference[] };

export async function resolveSegmentMembers(opts: {
  prisma: PrismaClient | Prisma.TransactionClient;
  segmentId: string;
  limit?: number;
}): Promise<SegmentMember[]> {
  const { prisma, segmentId, limit = 5000 } = opts;
  const segment = await prisma.segment.findUnique({ where: { id: segmentId } });
  if (!segment) return [];

  const metadata = (segment.metadata as SegmentMetadata | null) ?? undefined;
  const filters = metadata?.filters ?? {};

  const where: any = {};

  if (filters.city) {
    where.attributes = {
      path: ["city"],
      equals: filters.city,
    };
  }

  if (filters.tag) {
    where.AND = [
      ...(Array.isArray(where.AND) ? where.AND : []),
      {
        attributes: {
          path: ["tags"],
          array_contains: [filters.tag],
        },
      },
    ];
  }

  return prisma.user.findMany({
    where,
    take: limit,
    include: {
      channels: true,
    },
  });
}
