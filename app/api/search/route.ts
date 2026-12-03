import { route, ok, needUser } from "@/lib/http";
import { searchYoutube } from "@/lib/ai/youtube";
export const dynamic = "force-dynamic";
export const GET = route(async (req) => {
  await needUser();
  const qs = new URL(req.url).searchParams.get("q") || "";
  return ok({ results: qs.trim() ? await searchYoutube(qs.trim().slice(0, 120)) : [] });
});
