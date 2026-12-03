import { route, ok, body, fail, needAdmin } from "@/lib/http";
import { q, one } from "@/lib/db";
import { audit, forgetUser, hashPassword } from "@/lib/auth";
export const dynamic = "force-dynamic";

export const GET = route(async () => {
  await needAdmin();
  return ok({ users: await q(`SELECT u.id,u.name,u.email,u.role,u.status,u.created_at,u.last_login,
    coalesce((SELECT n FROM usage x WHERE x.uid=u.id AND x.day=to_char(now(),'YYYY-MM-DD')),0)::int AS used_today,
    (SELECT count(*)::int FROM history h WHERE h.uid=u.id) AS questions FROM users u ORDER BY u.id`) });
});

// body: { id, action: "ban" | "unban" | "make_admin" | "make_user" | "reset_password", password? }
export const PATCH = route(async (req) => {
  const a = await needAdmin(); const b = await body(req); const id = +b.id;
  const u = await one("SELECT id,role FROM users WHERE id=$1", [id]); if (!u) fail(404, "User not found");
  if (id === a.uid && ["ban", "make_user"].includes(b.action)) fail(400, "You cannot do that to your own account.");
  switch (b.action) {
    case "ban": await q("UPDATE users SET status='disabled' WHERE id=$1", [id]); break;
    case "unban": await q("UPDATE users SET status='active' WHERE id=$1", [id]); break;
    case "make_admin": await q("UPDATE users SET role='admin' WHERE id=$1", [id]); break;
    case "make_user": await q("UPDATE users SET role='user' WHERE id=$1", [id]); break;
    case "reset_password": { const p = String(b.password || ""); if (p.length < 8) fail(400, "Password must be at least 8 characters"); await q("UPDATE users SET password_hash=$2 WHERE id=$1", [id, await hashPassword(p)]); break; }
    default: fail(400, "Unknown action");
  }
  forgetUser(id); await audit(a.uid, "admin_" + b.action, `user ${id}`);
  return ok({ ok: true });
});
