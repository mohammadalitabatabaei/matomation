// server/src/worker.ts
import "dotenv/config";
import { Worker, Queue, QueueEvents, JobsOptions } from "bullmq";
import { prisma } from "./lib/prisma";
import { journeyQueue, defaultJobOpts, connection } from "./lib/redis";
import { sendEmail, sendSMS } from "./lib/channels";

type GraphNode = {
  id: string;
  type: string; // 'trigger' | 'default' | 'delay' | ...
  position?: { x: number; y: number };
  data?: any;
};
type GraphEdge = {
  id: string;
  source: string;
  target: string;
  label?: string; // "yes", "no", "all" ...
};

async function getLatestGraph(journeyId: string) {
  const v = await prisma.journeyVersion.findFirst({
    where: { journeyId },
    orderBy: { createdAt: "desc" },
  });
  if (!v) return { nodes: [] as GraphNode[], edges: [] as GraphEdge[] };
  return {
    nodes: (v.nodes as any as GraphNode[]) ?? [],
    edges: (v.edges as any as GraphEdge[]) ?? [],
  };
}

function nextNodes(fromId: string, edges: GraphEdge[]): GraphEdge[] {
  return edges.filter((e) => e.source === fromId);
}

async function ensureInstance(journeyId: string, customerId: string) {
  // اگر قبلاً وجود داشت، همون را برگردون
  const exists = await prisma.journeyInstance.findFirst({
    where: { journeyId, customerId, status: { in: ["ACTIVE"] } },
  });
  if (exists) return exists;

  return prisma.journeyInstance.create({
    data: { journeyId, customerId, status: "ACTIVE" },
  });
}

async function completeInstance(journeyId: string, customerId: string) {
  await prisma.journeyInstance.updateMany({
    where: { journeyId, customerId, status: "ACTIVE" },
    data: { status: "COMPLETED" },
  });
}

async function recordStep(
  instanceId: string,
  nodeId: string,
  name: string,
  status: "DONE" | "SKIPPED" | "FAILED",
  meta?: any
) {
  await prisma.journeyStep.create({
    data: {
      instanceId,
      nodeId,
      name,
      status,
      meta: meta ?? {},
    },
  });
}

/**
 * اجرای اکشن‌های نود از نوع default با data.kind = 'email' | 'sms'
 * - برای email: نیاز به templateId یا subject/html/text دارد
 * - برای sms: نیاز به text یا template
 */
async function executeActionNode(
  node: GraphNode,
  customer: { email?: string | null; phone?: string | null; firstName?: string | null; lastName?: string | null }
) {
  const kind = node.data?.kind as string | undefined;

  if (kind === "email") {
    // اولویت: templateId -> (subject/html/text) داخل نود
    let subject = node.data?.subject as string | undefined;
    let html = node.data?.html as string | undefined;
    let text = node.data?.text as string | undefined;

    const templateId = node.data?.templateId as string | undefined;
    if (templateId) {
      const t = await prisma.template.findUnique({ where: { id: templateId } });
      if (t && t.type === "EMAIL") {
        subject = subject ?? t.subject ?? undefined;
        html = html ?? t.html ?? undefined;
        text = text ?? t.text ?? undefined;
      }
    }

    // رندر ساده متغیرها (خیلی اولیه)
    const fullName = [customer.firstName, customer.lastName].filter(Boolean).join(" ").trim();
    const vars: Record<string, string> = {
      "{{firstName}}": customer.firstName ?? "",
      "{{lastName}}": customer.lastName ?? "",
      "{{fullName}}": fullName,
    };
    const render = (s?: string) =>
      (s ?? "").replace(/\{\{firstName\}\}|\{\{lastName\}\}|\{\{fullName\}\}/g, (m) => vars[m] ?? "");

    if (customer.email) {
      await sendEmail({
        to: customer.email,
        subject: render(subject ?? "بدون عنوان"),
        html: html ? render(html) : undefined,
        text: text ? render(text) : undefined,
      });
    }
    return;
  }

  if (kind === "sms") {
    // از template یا text خود نود
    let text = node.data?.text as string | undefined;
    const templateId = node.data?.templateId as string | undefined;
    if (!text && templateId) {
      const t = await prisma.template.findUnique({ where: { id: templateId } });
      if (t && t.type === "SMS") text = t.text ?? undefined;
    }
    if (customer.phone && text) {
      await sendSMS({ to: customer.phone, text });
    }
    return;
  }

  // انواع دیگر (delay/branch/...) فعلاً no-op
}

async function runGraphOnce(journeyId: string, customerId: string) {
  // این تابع: trigger -> first edge -> default action -> complete
  const { nodes, edges } = await getLatestGraph(journeyId);
  if (!nodes.length) return;

  // اینستنس را فعال/ایجاد کن
  const inst = await ensureInstance(journeyId, customerId);

  // پیدا کردن trigger
  const trigger = nodes.find((n) => n.type === "trigger");
  if (!trigger) return;

  // بعدی‌های ترایگر
  const outs = nextNodes(trigger.id, edges);
  if (!outs.length) {
    await recordStep(inst.id, trigger.id, "trigger", "DONE");
    await completeInstance(journeyId, customerId);
    return;
  }

  // فعلاً تنها اولین شاخه را می‌رویم (label=all)
  const edge = outs[0];
  const next = nodes.find((n) => n.id === edge.target);
  await recordStep(inst.id, trigger.id, "trigger", "DONE", { via: edge.label ?? "all" });

  // اطلاعات مشتری
  const c = await prisma.customer.findUnique({
    where: { id: customerId },
    select: { email: true, phone: true, firstName: true, lastName: true },
  });

  if (!c) {
    await recordStep(inst.id, edge.target, "missing customer", "FAILED");
    await completeInstance(journeyId, customerId);
    return;
  }

  if (next) {
    if (next.type === "default") {
      await executeActionNode(next, c);
      await recordStep(inst.id, next.id, "action", "DONE", { kind: next.data?.kind });
    } else {
      // delay/branch/...
      await recordStep(inst.id, next.id, "node", "SKIPPED", { type: next.type });
    }
  }

  // در این نسخه ساده، بعد از اجرای اولین اکشن، تمام می‌کنیم
  await completeInstance(journeyId, customerId);
}

// --- Worker job handlers ---

// 1) وقتی مشتری وارد جرنی می‌شود
const workerEnter = new Worker(
  "journey",
  async (job) => {
    if (job.name === "journey:enter") {
      const { journeyId, customerId } = job.data as { journeyId: string; customerId: string };
      // متریک entered/active را آپدیت می‌کنیم (best-effort)
      await prisma.journeyRunMetric.upsert({
        where: { journeyId },
        create: { journeyId, entered: 1, active: 1, exited: 0 },
        update: { entered: { increment: 1 }, active: { increment: 1 } },
      });
      // اجرای گراف
      await runGraphOnce(journeyId, customerId);
      // بعد از پایان، active-- و exited++
      await prisma.journeyRunMetric.update({
        where: { journeyId },
        data: { active: { decrement: 1 }, exited: { increment: 1 } },
      });
    }

    if (job.name === "journey:start") {
      const { journeyId } = job.data as { journeyId: string };
      // برای job schedule شده‌ی start (اگر گذاشته باشیم)
      // اینجا فعلاً no-op چون endpoint /start همین کار را می‌کند
    }
  },
  { connection }
);

// اگر دوست داشتی، رویدادهای صف را لاگ کن
const events = new QueueEvents("journey", { connection });
events.on("completed", ({ jobId }) => console.log("[queue] completed", jobId));
events.on("failed", ({ jobId, failedReason }) =>
  console.log("[queue] failed", jobId, failedReason)
);

// خود صف را export نمی‌کنیم چون از lib/redis می‌آید.
console.log("Worker up.");
