// src/lib/segmentWhere.ts
import type { Prisma } from "@prisma/client";

export type Rule =
  | {
      field: "timezone" | "email" | "phone" | "locale";
      op: "eq" | "neq" | "icontains";
      value: string;
    }
  | {
      field: "attribute";
      key: string;
      op: "eq" | "neq" | "icontains" | "gte" | "lte";
      value: string | number;
    }
  | {
      field: "tags";
      op: "hasAny" | "hasAll";
      value: string[] | string;
    };

export function buildWhere(rules: Rule[] = []): Prisma.UserWhereInput {
  if (!rules.length) return {};

  const AND: Prisma.UserWhereInput[] = [];

  for (const rule of rules) {
    switch (rule.field) {
      case "timezone":
      case "email":
      case "phone":
      case "locale":
        if (rule.op === "eq") {
          AND.push({
            [rule.field]: {
              equals: String(rule.value),
              mode: "insensitive",
            },
          });
        } else if (rule.op === "neq") {
          AND.push({
            NOT: {
              [rule.field]: {
                equals: String(rule.value),
                mode: "insensitive",
              },
            },
          });
        } else if (rule.op === "icontains") {
          AND.push({
            [rule.field]: {
              contains: String(rule.value),
              mode: "insensitive",
            },
          });
        }
        break;
      case "attribute": {
        const path = [rule.key];
        const filter: any = { path };
        if (rule.op === "eq") filter.equals = rule.value;
        if (rule.op === "neq") filter.not = rule.value;
        if (rule.op === "icontains" && typeof rule.value === "string") {
          filter.string_contains = rule.value;
        }
        if (rule.op === "gte" && typeof rule.value === "number") {
          filter.gte = rule.value;
        }
        if (rule.op === "lte" && typeof rule.value === "number") {
          filter.lte = rule.value;
        }
        AND.push({ attributes: filter as Prisma.JsonFilter });
        break;
      }
      case "tags": {
        const tags = Array.isArray(rule.value)
          ? rule.value
          : String(rule.value)
              .split(",")
              .map((t) => t.trim())
              .filter(Boolean);
        if (!tags.length) break;

        const filter: any = { path: ["tags"] };

        if (rule.op === "hasAny") {
          filter.array_contains = tags;
        } else if (rule.op === "hasAll") {
          filter.array_contains = tags;
        }

        AND.push({ attributes: filter as Prisma.JsonFilter });
        break;
      }
      default:
        break;
    }
  }

  return AND.length ? { AND } : {};
}
