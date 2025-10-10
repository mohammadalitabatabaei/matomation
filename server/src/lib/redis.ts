// src/lib/redis.ts
import IORedis from "ioredis";
import { Queue, JobsOptions } from "bullmq";

const IS_TEST = process.env.NODE_ENV === "test";

/**
 * یک اتصال واحد به Redis برای BullMQ
 * نکته مهم: maxRetriesPerRequest باید null باشد
 */
export const connection = IS_TEST
  ? ({} as unknown as IORedis)
  : new IORedis(process.env.REDIS_URL ?? "redis://127.0.0.1:6379", {
      maxRetriesPerRequest: null,
    });

/** تنظیمات پیش‌فرض جاب‌ها */
export const defaultJobOpts: JobsOptions = {
  removeOnComplete: 100,
  removeOnFail: 100,
};

/** صف اصلی پروژه (همان نامی که ورکر استفاده می‌کند) */
function createQueue(name: string) {
  if (IS_TEST) {
    return {
      add: async () => Promise.resolve(),
    } as unknown as Queue;
  }
  return new Queue(name, { connection });
}

export const journeyQueue = createQueue("pma-journey");
export const campaignQueue = createQueue("pma-campaign");
