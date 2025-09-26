// src/lib/redis.ts
import IORedis from "ioredis";
import { Queue, JobsOptions } from "bullmq";

/**
 * یک اتصال واحد به Redis برای BullMQ
 * نکته مهم: maxRetriesPerRequest باید null باشد
 */
export const connection = new IORedis(process.env.REDIS_URL ?? "redis://127.0.0.1:6379", {
  maxRetriesPerRequest: null,
});

/** تنظیمات پیش‌فرض جاب‌ها */
export const defaultJobOpts: JobsOptions = {
  removeOnComplete: 100,
  removeOnFail: 100,
};

/** صف اصلی پروژه (همان نامی که ورکر استفاده می‌کند) */
export const journeyQueue = new Queue("pma-jobs", { connection });
