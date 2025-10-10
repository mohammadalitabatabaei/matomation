import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { logger } from "../logger";

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
) {
  if (err instanceof ZodError) {
    return res.status(400).json({
      error: "validation_error",
      details: err.flatten(),
    });
  }

  logger.error({ err }, "Unhandled error");
  return res.status(500).json({ error: "internal_server_error" });
}
