import type { Request, Response, NextFunction } from "express";

export type Role = "viewer" | "editor" | "publisher" | "admin";

const ROLE_ORDER: Role[] = ["viewer", "editor", "publisher", "admin"];

function roleValue(role: string | undefined): number {
  const normalized = (role ?? "").toLowerCase() as Role;
  const idx = ROLE_ORDER.indexOf(normalized);
  return idx === -1 ? ROLE_ORDER.indexOf("viewer") : idx;
}

export function requireRole(minRole: Role) {
  const requiredIdx = ROLE_ORDER.indexOf(minRole);

  return (req: Request, res: Response, next: NextFunction) => {
    const headerRole = req.header("x-user-role");
    const currentIdx = roleValue(headerRole);

    if (currentIdx < requiredIdx) {
      return res.status(403).json({
        error: "forbidden",
        message: `role ${headerRole ?? "unknown"} is not permitted for this action`,
      });
    }

    return next();
  };
}
