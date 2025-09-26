// src/lib/template.ts
/**
 * تمپلیتینگ خیلی ساده: {{user.name}} ، {{user.city}} ، {{journey.name}} و...
 * فقط جای‌گذاری string ها؛ لاجیک ندارد.
 */
export function renderTemplate(tpl: string, ctx: Record<string, any>): string {
  if (!tpl) return "";
  return tpl.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_, path) => {
    const parts = String(path).split(".");
    let cur: any = ctx;
    for (const p of parts) {
      if (cur && typeof cur === "object" && p in cur) cur = cur[p];
      else return "";
    }
    return cur == null ? "" : String(cur);
  });
}
