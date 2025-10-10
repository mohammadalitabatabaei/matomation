import { createServer } from "http";
import { createApp } from "./app";
import { env } from "./env";
import { logger } from "./logger";
import { startCampaignWorker, stopCampaignWorker, startJourneyWorker, stopJourneyWorker } from "./worker";

async function bootstrap() {
  const app = createApp();
  const httpServer = createServer(app);

  startCampaignWorker();
  startJourneyWorker();

  httpServer.listen(env.PORT, () => {
    logger.info({ port: env.PORT }, "API listening");
  });

  const shutdown = async () => {
    logger.info("Shutting down");
    await Promise.allSettled([stopCampaignWorker(), stopJourneyWorker()]);
    httpServer.close(() => process.exit(0));
  };

  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

bootstrap().catch((error) => {
  logger.error({ error }, "Server boot failed");
  process.exit(1);
});
