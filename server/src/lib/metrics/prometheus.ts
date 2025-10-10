import client from "prom-client";
import type { Request, Response, NextFunction } from "express";

const namespace = "pma";

client.collectDefaultMetrics({ prefix: `${namespace}_` });

export const httpRequestDuration = new client.Histogram({
  name: `${namespace}_http_request_duration_seconds`,
  help: "HTTP request duration in seconds",
  labelNames: ["method", "route", "status"],
  buckets: [0.05, 0.1, 0.3, 0.5, 1, 2, 5],
});

export const queueJobDuration = new client.Histogram({
  name: `${namespace}_queue_job_duration_seconds`,
  help: "Queue job processing duration",
  labelNames: ["queue", "job"],
  buckets: [0.1, 0.5, 1, 5, 10, 30, 60],
});

export const guardrailSkips = new client.Counter({
  name: `${namespace}_guardrail_skips_total`,
  help: "Number of messages skipped due to guardrails",
  labelNames: ["type", "reason"],
});

export function metricsMiddleware(req: Request, res: Response, next: NextFunction) {
  const end = httpRequestDuration.startTimer();
  res.on("finish", () => {
    const route = req.route?.path ?? req.path;
    end({ method: req.method, route, status: res.statusCode });
  });
  next();
}

export function exposeMetrics(_req: Request, res: Response) {
  res.setHeader("Content-Type", client.register.contentType);
  client.register.metrics().then((data) => res.send(data));
}

export function observeGuardrail(type: string, reason: string) {
  guardrailSkips.inc({ type, reason });
}

export function observeQueue({ queue, job, start }: { queue: string; job: string; start: number }) {
  const duration = (Date.now() - start) / 1000;
  queueJobDuration.observe({ queue, job }, duration);
}
