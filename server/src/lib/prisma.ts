import { PrismaClient } from "@prisma/client";
import { env } from "../env";
import { logger } from "../logger";

// Ensure dotenv is loaded
void env;

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
};

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log:
      env.NODE_ENV === "development"
        ? ["query", "info", "warn", "error"]
        : ["warn", "error"],
  });

if (env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
  logger.info("Prisma client initialised");
}
