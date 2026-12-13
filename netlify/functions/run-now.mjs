export default async (req) => {
  if ((process.env.APP_PASSWORD && req.headers.get("x-app-password") !== process.env.APP_PASSWORD))
    return new Response("unauthorized", { status: 401 });
  await fetch(new URL("/.netlify/functions/find-leads-background", req.url), {
    method: "POST",
    headers: { "x-app-password": process.env.APP_PASSWORD || "" },
  });
  return Response.json({ started: true });
};
