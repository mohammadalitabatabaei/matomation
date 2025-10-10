import type { Application, Request, Response } from "express";
import { Router } from "express";
import healthRouter from "./v1/health";
import segmentsRouter from "./v1/segments";
import templatesRouter from "./v1/templates";
import campaignsRouter from "./v1/campaigns";
import journeysRouter from "./v1/journeys";
import analyticsRouter from "./v1/analytics";
import webhooksRouter from "./v1/webhooks";

export function registerRoutes(app: Application) {
  const router = Router();

  router.use("/health", healthRouter);
  router.use("/segments", segmentsRouter);
  router.use("/templates", templatesRouter);
  router.use("/campaigns", campaignsRouter);
  router.use("/journeys", journeysRouter);
  router.use("/analytics", analyticsRouter);
  router.use("/webhooks", webhooksRouter);

  router.use("*", (_req: Request, res: Response) => {
    res.status(404).json({ error: "not_found" });
  });

  app.use("/api/v1", router);
}
