import { route, ok, needAdmin } from "@/lib/http";
import { q, one } from "@/lib/db";
export const dynamic = "force-dynamic";
export const GET = route(async () => {
  await needAdmin();
  const c = async (sql: string) => (await one(sql))!.n as number;
  const [users, admins, videos, chunks, asks, asks24, exams] = await Promise.all([
    c("SELECT count(*)::int n FROM users"), c("SELECT count(*)::int n FROM users WHERE role='admin'"), c("SELECT count(*)::int n FROM videos"),
    c("SELECT count(*)::int n FROM chunks"), c("SELECT count(*)::int n FROM history"),
    c("SELECT count(*)::int n FROM history WHERE created_at > now() - interval '1 day'"), c("SELECT count(*)::int n FROM exams"),
  ]);
  const daily = await q(`SELECT to_char(d::date,'YYYY-MM-DD') AS day, coalesce(h.n,0)::int AS asks, coalesce(u.n,0)::int AS signups
    FROM generate_series(current_date - 13, current_date, interval '1 day') d
    LEFT JOIN (SELECT created_at::date AS dd, count(*) n FROM history GROUP BY 1) h ON h.dd = d::date
    LEFT JOIN (SELECT created_at::date AS dd, count(*) n FROM users GROUP BY 1) u ON u.dd = d::date ORDER BY d`);
  const verified = await one("SELECT count(*) FILTER (WHERE found)::int AS found, count(*)::int AS total, round(avg(ms))::int AS avg_ms FROM history");
  const top = await q("SELECT v.title, count(*)::int n FROM history h JOIN videos v ON v.id=h.video_id GROUP BY v.title ORDER BY n DESC LIMIT 5");
  return ok({ users, admins, videos, chunks, asks, asks24, exams, daily, found_rate: verified!.total ? Math.round((100 * verified!.found) / verified!.total) : null, avg_ms: verified!.avg_ms, top });
});
