import { getStore } from "@netlify/blobs";

export default async (req) => {
  if ((process.env.APP_PASSWORD && req.headers.get("x-app-password") !== process.env.APP_PASSWORD))
    return new Response("unauthorized", { status: 401 });
  const s = getStore("leads");
  const [latest, history, status] = await Promise.all([
    s.get("latest", { type: "json" }),
    s.get("history", { type: "json" }),
    s.get("status", { type: "json" }),
  ]);
  return Response.json({ latest, history: history || [], status });
};
