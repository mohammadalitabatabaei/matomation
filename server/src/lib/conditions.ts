// src/lib/conditions.ts
export type CustomerLite = {
  city?: string | null;
  gender?: string | null;
  aov?: number | null;
  orderCount?: number | null;
  tagsCsv?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  email?: string | null;
  phone?: string | null;
};

export type Rule = { op: string; field: string; value: any };

function hasTag(c: CustomerLite, tag: string) {
  const csv = c.tagsCsv ?? "";
  return csv.split(",").map(s => s.trim()).filter(Boolean).includes(tag);
}

function getField(c: CustomerLite, field: string) {
  return (c as any)[field];
}

// --- ارزیابی label ساده: field OP value ---
// city==Tehran | city!=Mashhad | orderCount>=3 | aov<100 | tags~vip
function matchLabel(label?: string, c?: CustomerLite): boolean {
  if (!label || !c) return true;
  const m = String(label).match(/^\s*([a-zA-Z0-9_]+)\s*(==|!=|>=|<=|>|<|~)\s*(.+?)\s*$/);
  if (!m) return true; // اگر قابل پارس نبود، اجازه عبور بده
  const [, field, op, rawVal] = m;
  if (field === "tags" && op === "~") {
    return hasTag(c, rawVal);
  }
  const fval = getField(c, field);
  if (fval == null) return false;

  // عدد یا رشته؟
  const num = Number(rawVal);
  const val = Number.isNaN(num) ? rawVal : num;

  switch (op) {
    case "==": return String(fval) === String(val);
    case "!=": return String(fval) !== String(val);
    case ">":  return Number(fval) > Number(val);
    case "<":  return Number(fval) < Number(val);
    case ">=": return Number(fval) >= Number(val);
    case "<=": return Number(fval) <= Number(val);
    default: return true;
  }
}

// --- ارزیابی rules در edge.data.rules (AND ساده) ---
export function matchRules(rules: Rule[] | undefined, c?: CustomerLite): boolean {
  if (!rules || !rules.length || !c) return true;
  return rules.every(r => {
    const v = r.value;
    if (r.field === "tags") {
      if (r.op === "hasAny") {
        return Array.isArray(v) ? v.some((t: string) => hasTag(c, t)) : hasTag(c, String(v));
      }
      if (r.op === "hasAll") {
        return Array.isArray(v) ? v.every((t: string) => hasTag(c, t)) : hasTag(c, String(v));
      }
    }
    const f = getField(c, r.field);
    switch (r.op) {
      case "eq": return String(f) === String(v);
      case "neq": return String(f) !== String(v);
      case "gt": return Number(f) > Number(v);
      case "lt": return Number(f) < Number(v);
      case "gte": return Number(f) >= Number(v);
      case "lte": return Number(f) <= Number(v);
      case "in": return Array.isArray(v) ? v.map(String).includes(String(f)) : String(f) === String(v);
      default: return true;
    }
  });
}

export function matchEdgeCondition(edge: any, c?: CustomerLite): boolean {
  // اول rules
  const rules = edge?.data?.rules as Rule[] | undefined;
  if (rules && rules.length) return matchRules(rules, c);
  // بعد label
  return matchLabel(edge?.label, c);
}
