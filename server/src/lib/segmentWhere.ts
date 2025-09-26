// src/lib/segmentWhere.ts
import type { Prisma } from "@prisma/client";

/**
 * Rule:
 *  - field: "city" | "tags" | "email" | "phone" | "name" | ...
 *  - op:
 *      city/email/phone/name: "eq" | "neq" | "icontains"
 *      tags: "hasAny" | "hasAll"
 *  - value:
 *      برای hasAny/hasAll => string[] ، برای بقیه معمولاً string
 */
export type Rule = {
  field: string;
  op:
    | "eq"
    | "neq"
    | "icontains"
    | "hasAny"
    | "hasAll";
  value: any;
};

/** ساخت where کامل از مجموعه قوانین */
export function buildWhere(rules: Rule[] = []): Prisma.CustomerWhereInput {
  const AND: Prisma.CustomerWhereInput[] = [];

  for (const r of rules) {
    // نرمال‌سازی مقدار
    const val = r?.value;

    // --------- فیلدهای ساده‌ی متنی (city/email/phone/name) ----------
    if (["city", "email", "phone", "name"].includes(r.field)) {
      const field = r.field as "city" | "email" | "phone" | "name";
      if (r.op === "eq") {
        AND.push({ [field]: { equals: String(val), mode: "insensitive" } });
      } else if (r.op === "neq") {
        AND.push({ NOT: { [field]: { equals: String(val), mode: "insensitive" } } });
      } else if (r.op === "icontains") {
        AND.push({ [field]: { contains: String(val), mode: "insensitive" } });
      }
      continue;
    }

    // -------------------------- tags (CSV) --------------------------
    if (r.field === "tags") {
      const tags: string[] = Array.isArray(val)
        ? val.map((t) => String(t).trim()).filter(Boolean)
        : String(val || "")
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean);

      if (tags.length === 0) continue;

      // helper: where برای یک تگ داخل CSV با مرزبندی درست
      // تطبیق‌های ممکن:
      //  1) "vip"
      //  2) "vip,..."
      //  3) "... ,vip"
      //  4) "... ,vip, ..."
      const tagWhere = (t: string): Prisma.CustomerWhereInput => ({
        OR: [
          { tagsCsv: { equals: t, mode: "insensitive" } },
          { tagsCsv: { startsWith: `${t},`, mode: "insensitive" } },
          { tagsCsv: { endsWith: `,${t}`, mode: "insensitive" } },
          { tagsCsv: { contains: `,${t},`, mode: "insensitive" } },
        ],
      });

      if (r.op === "hasAny") {
        // هر کدام از تگ‌ها کافیست
        AND.push({
          OR: tags.map((t) => tagWhere(t)),
        });
      } else if (r.op === "hasAll") {
        // همه‌ی تگ‌ها باید باشند
        AND.push({
          AND: tags.map((t) => tagWhere(t)),
        });
      }

      continue;
    }

    // سایر موارد ناشناخته فعلاً نادیده گرفته می‌شوند
  }

  return AND.length ? { AND } : {};
}
