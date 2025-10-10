import { Router } from "express";
import { prisma } from "../../lib/prisma";
import { env } from "../../env";

const router = Router();

router.get("/", async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({
      ok: true,
      service: "pma-api",
      db: "up",
      env: env.NODE_ENV,
      time: new Date().toISOString(),
    });
  } catch (error) {
    res.status(500).json({
      ok: false,
      service: "pma-api",
      db: "down",
      error: (error as Error).message,
    });
  }
});

export default router;
