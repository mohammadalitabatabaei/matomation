import { Worker } from "bullmq";
import { SkipReason, Channel } from "@prisma/client";
import { campaignQueue, connection, defaultJobOpts } from "./lib/redis";
import { prisma } from "./lib/prisma";
import { logger } from "./logger";
import { getEmailProvider } from "./providers/email";
import { getSmsProvider } from "./providers/sms";
import { isWithinDnd } from "./services/dnd";
import { checkFrequencyCap } from "./services/frequency-cap";
import { processJourneyJob } from "./services/journey-engine";

let campaignWorker: Worker | null = null;
let journeyWorker: Worker | null = null;

function ensureContact(channel: Channel, user: { email?: string | null; phone?: string | null }) {
  if (channel === "EMAIL") return Boolean(user.email);
  if (channel === "SMS" || channel === "WHATSAPP") return Boolean(user.phone);
  return true;
}

export function startCampaignWorker() {
  if (campaignWorker) return campaignWorker;

  const emailProvider = getEmailProvider();
  const smsProvider = getSmsProvider();

  campaignWorker = new Worker(
    "pma-campaign",
    async (job) => {
      const sendId = job.data?.sendId as string | undefined;
      if (!sendId) {
        logger.warn({ jobId: job.id }, "campaign job missing sendId");
        return;
      }

      const send = await prisma.campaignSend.findUnique({
        where: { id: sendId },
        include: {
          campaign: { include: { template: true } },
          user: { include: { channels: true } },
        },
      });

      if (!send) {
        logger.warn({ sendId }, "campaign send not found");
        return;
      }

      if (send.status !== "SCHEDULED") {
        logger.debug({ sendId, status: send.status }, "ignoring non-scheduled send");
        return;
      }

      const now = new Date();
      if (send.scheduledFor && send.scheduledFor.getTime() - now.getTime() > 1_000) {
        const delay = send.scheduledFor.getTime() - Date.now();
        await campaignQueue.add(
          "dispatch",
          { sendId },
          { ...defaultJobOpts, delay }
        );
        return;
      }

      const user = send.user;
      const campaign = send.campaign;
      const channelPref = user.channels.find((p) => p.channel === send.channel);
      const timezone = user.timezone || "UTC";

      const dndWindows = [
        { start: campaign.dndStart, end: campaign.dndEnd },
        { start: channelPref?.dndStart, end: channelPref?.dndEnd },
      ].filter((w) => w.start || w.end);

      if (dndWindows.length && isWithinDnd(now, timezone, dndWindows)) {
        await prisma.campaignSend.update({
          where: { id: send.id },
          data: { status: "SKIPPED", skipReason: SkipReason.DND_ACTIVE },
        });
        logger.info({ sendId: send.id }, "skipped due to DND");
        return;
      }

      const freqResult = await checkFrequencyCap({
        prisma,
        userId: user.id,
        channel: send.channel,
        when: now,
        timezone,
        config: (campaign.frequencyConfig as any) || null,
      });

      if (!freqResult.ok) {
        await prisma.campaignSend.update({
          where: { id: send.id },
          data: { status: "SKIPPED", skipReason: SkipReason.FREQUENCY_CAP },
        });
        logger.info({ sendId: send.id }, "skipped due to frequency cap");
        return;
      }

      if (!ensureContact(send.channel, user)) {
        await prisma.campaignSend.update({
          where: { id: send.id },
          data: { status: "SKIPPED", skipReason: SkipReason.UNREACHABLE },
        });
        return;
      }

      try {
        switch (send.channel) {
          case "EMAIL":
            await emailProvider.send({
              to: user.email!,
              subject: campaign.template?.subject || campaign.name,
              html: (campaign.template?.body as any)?.html,
              text: (campaign.template?.body as any)?.text,
            });
            break;
          case "SMS":
          case "WHATSAPP":
            await smsProvider.send({ to: user.phone!, text: campaign.name });
            break;
          default:
            logger.info({ sendId: send.id, channel: send.channel }, "simulated delivery for channel");
        }

        await prisma.campaignSend.update({
          where: { id: send.id },
          data: { status: "SENT", sentAt: now },
        });

        const remaining = await prisma.campaignSend.count({
          where: { campaignId: campaign.id, status: "SCHEDULED" },
        });
        if (remaining === 0) {
          await prisma.campaign.update({
            where: { id: campaign.id },
            data: { status: "COMPLETED" },
          });
        }
      } catch (error) {
        logger.error({ error, sendId: send.id }, "campaign delivery failed");
        await prisma.campaignSend.update({
          where: { id: send.id },
          data: { status: "FAILED", skipReason: SkipReason.PROVIDER_ERROR, metadata: { error: String(error) } },
        });
      }
    },
    { connection }
  );

  campaignWorker.on("failed", (job, err) => {
    logger.error({ jobId: job?.id, err }, "campaign worker job failed");
  });

  campaignWorker.on("completed", (job) => {
    logger.debug({ jobId: job.id }, "campaign worker job completed");
  });

  logger.info("campaign worker started");
  return campaignWorker;
}

export async function stopCampaignWorker() {
  if (campaignWorker) {
    await campaignWorker.close();
    campaignWorker = null;
  }
}

export function startJourneyWorker() {
  if (journeyWorker) return journeyWorker;

  journeyWorker = new Worker(
    "pma-journey",
    async (job) => {
      await processJourneyJob(job);
    },
    { connection }
  );

  journeyWorker.on("failed", (job, err) => {
    logger.error({ jobId: job?.id, err }, "journey worker job failed");
  });

  journeyWorker.on("completed", (job) => {
    logger.debug({ jobId: job.id }, "journey worker job completed");
  });

  logger.info("journey worker started");
  return journeyWorker;
}

export async function stopJourneyWorker() {
  if (journeyWorker) {
    await journeyWorker.close();
    journeyWorker = null;
  }
}
