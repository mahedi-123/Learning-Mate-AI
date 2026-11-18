import { route, ok, usageToday } from "@/lib/http";
import { getSession } from "@/lib/auth";
export const dynamic = "force-dynamic";
export const GET = route(async () => {
  const s = await getSession();
  if (!s) return ok({ user: null });
  return ok({ user: { name: s.name, email: s.email, role: s.role }, usage: await usageToday(s.uid) });
});
