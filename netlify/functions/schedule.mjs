// Runs automatically every 3 hours (UTC) on the published site.
export default async () => {
  await fetch(process.env.URL + "/.netlify/functions/find-leads-background", {
    method: "POST",
    headers: { "x-app-password": process.env.APP_PASSWORD || "" },
  });
};

export const config = { schedule: "0 */3 * * *" };
