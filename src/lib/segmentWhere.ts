// src/lib/segmentWhere.ts
export type Rule = { field: string; op: string; value: string };

export function buildWhere(rules: Rule[]) {
  const where: any = {};
  for (const r of rules) {
    const v = r.value;
    if (r.field === "orderCount") {
      const n = Number(v || 0);
      if (r.op === "gte") where.orderCount = { gte: n };
      else if (r.op === "gt") where.orderCount = { gt: n };
      else if (r.op === "lte") where.orderCount = { lte: n };
      else if (r.op === "lt") where.orderCount = { lt: n };
      else if (r.op === "eq") where.orderCount = n;
      else if (r.op === "neq") where.orderCount = { not: n };
    } else if (r.field === "aov") {
      const f = Number(v || 0);
      if (r.op === "gte") where.aov = { gte: f };
      else if (r.op === "gt") where.aov = { gt: f };
      else if (r.op === "lte") where.aov = { lte: f };
      else if (r.op === "lt") where.aov = { lt: f };
      else if (r.op === "eq") where.aov = f;
      else if (r.op === "neq") where.aov = { not: f };
    } else if (r.field === "gender") {
      if (r.op === "eq") where.gender = v;
      else if (r.op === "neq") where.gender = { not: v };
    } else if (r.field === "city") {
      if (r.op === "eq") where.city = v;
      else if (r.op === "contains") where.city = { contains: v };
    } else if (r.field === "tags") {
      // چون tagsCsv داریم:
      where.tagsCsv = { contains: v };
    }
  }
  return where;
}
