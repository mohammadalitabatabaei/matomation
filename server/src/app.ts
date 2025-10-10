import express, { Application } from "express";
import cors from "cors";
import helmet from "helmet";
import pinoHttp from "pino-http";
import { logger } from "./logger";
import { registerRoutes } from "./routes";
import { errorHandler } from "./middleware/error-handler";

export function createApp(): Application {
  const app = express();

  app.disable("x-powered-by");
  app.use(
    cors({
      origin: true,
      credentials: true,
    })
  );
  app.use(helmet());
  app.use(express.json({ limit: "1mb" }));
  app.use(express.urlencoded({ extended: true }));
  app.use(
    pinoHttp({
      logger,
      autoLogging: false,
    })
  );

  registerRoutes(app);
  app.use(errorHandler);

  return app;
}
