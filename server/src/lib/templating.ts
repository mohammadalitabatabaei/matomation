// src/lib/templating.ts
type Dict = Record<string, any>;

function lookup(path: string, ctx: Dict): any {
  return path.split(".").reduce((acc, k) => (acc ? acc[k] : undefined), ctx);
}

export function renderTemplate(input: string, ctx: Dict): string {
  if (!input) return "";
  return input.replace(/\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g, (_, key) => {
    const v = lookup(key, ctx);
    if (v === null || v === undefined) return "";
    return String(v);
  });
}
