import { getStore } from "@netlify/blobs";

// 100% free: map data from OpenStreetMap (Overpass), website audit done by this function, messages from templates.
const CITY = process.env.CITY || "Karachi";
const BBOX = process.env.BBOX || "24.75,66.85,25.10,67.35"; // south,west,north,east
const UR = (process.env.MESSAGE_LANGUAGE || "Roman Urdu").toLowerCase().includes("urdu");
const AGENCY = process.env.AGENCY_NAME || "RAC";
const SENDER = process.env.SENDER_NAME || "Ghazif";
const ENDPOINTS = ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter"];

const CATS = {
  "clothing store": '["shop"="clothes"]',
  "dental clinic": '["amenity"="dentist"]',
  "clinic": '["amenity"~"^(clinic|doctors)$"]',
  "restaurant": '["amenity"="restaurant"]',
  "beauty salon": '["shop"~"^(beauty|hairdresser)$"]',
  "school or academy": '["amenity"~"^(school|college|prep_school)$"]',
  "jewellery shop": '["shop"="jewelry"]',
  "gym": '["leisure"="fitness_centre"]',
  "travel agency": '["shop"="travel_agency"]',
  "real estate agent": '["office"="estate_agent"]',
  "furniture shop": '["shop"="furniture"]',
  "bakery": '["shop"="bakery"]',
  "pharmacy": '["amenity"="pharmacy"]',
  "car showroom": '["shop"="car"]',
};
const allowed = (process.env.CATEGORIES || "").split(",").map((s) => s.trim()).filter((s) => CATS[s]);
const CAT_NAMES = allowed.length ? allowed : Object.keys(CATS);

const shuffle = (a) => a.map((x) => [Math.random(), x]).sort((p, q) => p[0] - q[0]).map((x) => x[1]);
const website = (t) => t.website || t["contact:website"] || t.url || null;
const phone = (t) => t.phone || t["contact:phone"] || t["contact:mobile"] || t.mobile || null;
const email = (t) => t.email || t["contact:email"] || null;
const insta = (t) => t.instagram || t["contact:instagram"] || null;
const fb = (t) => t.facebook || t["contact:facebook"] || null;
const address = (t) => t["addr:full"] || [t["addr:housenumber"], t["addr:street"], t["addr:suburb"] || t["addr:city"]].filter(Boolean).join(", ") || null;
const normUrl = (u) => (/^https?:\/\//i.test(u) ? u : "https://" + u);
const mapsLink = (name) => "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(name + " " + CITY);

async function overpass(filter) {
  const q = `[out:json][timeout:40];nwr${filter}["name"](${BBOX});out center tags 200;`;
  for (const url of ENDPOINTS) {
    try {
      const r = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded", "user-agent": "LeadAgent/1.0" },
        body: "data=" + encodeURIComponent(q),
        signal: AbortSignal.timeout(50000),
      });
      if (r.ok) return (await r.json()).elements || [];
    } catch {}
  }
  throw new Error("Map data server (Overpass) abhi busy hai. Thori dair baad dobara try karein.");
}

async function findSocial(name) {
  const out = {};
  try {
    const r = await fetch("https://html.duckduckgo.com/html/?q=" + encodeURIComponent(name + " " + CITY), {
      headers: { "user-agent": "Mozilla/5.0 (compatible; LeadAgent/1.0)" },
      signal: AbortSignal.timeout(8000),
    });
    const html = await r.text();
    const urls = [...html.matchAll(/uddg=([^&"']+)/g)].map((m) => { try { return decodeURIComponent(m[1]); } catch { return ""; } });
    for (const u of urls) {
      const ig = u.match(/^https?:\/\/(?:www\.)?instagram\.com\/([A-Za-z0-9._]+)\/?$/i);
      if (ig && !out.instagram && !["p", "explore", "reel", "reels"].includes(ig[1])) out.instagram = "https://instagram.com/" + ig[1];
      const f = u.match(/^https?:\/\/(?:www\.|m\.)?facebook\.com\/([A-Za-z0-9._-]+)\/?$/i);
      if (f && !out.facebook && !["pages", "public", "groups", "people", "watch", "login"].includes(f[1])) out.facebook = "https://facebook.com/" + f[1];
    }
  } catch {}
  return out;
}

async function audit(url) {
  const out = { url, reachable: false };
  const t0 = Date.now();
  try {
    const r = await fetch(url, {
      redirect: "follow",
      signal: AbortSignal.timeout(12000),
      headers: { "user-agent": "Mozilla/5.0 (compatible; SiteAudit/1.0)" },
    });
    out.status = r.status;
    out.reachable = r.ok;
    out.loadMs = Date.now() - t0;
    out.https = r.url.startsWith("https://");
    const html = (await r.text()).slice(0, 400000);
    out.hasViewportTag = /<meta[^>]+name=["']viewport/i.test(html);
    out.title = ((html.match(/<title[^>]*>([^<]*)/i) || [])[1] || "").trim() || null;
    out.hasMetaDescription = /<meta[^>]+name=["']description/i.test(html);
    out.h1Count = (html.match(/<h1[\s>]/gi) || []).length;
    const imgs = html.match(/<img\b[^>]*>/gi) || [];
    out.imagesWithoutAlt = imgs.filter((i) => !/\balt=["'][^"']+/i.test(i)).length;
    out.hasForm = /<form\b/i.test(html);
    out.hasTelOrWhatsappLink = /href=["'](tel:|https?:\/\/(wa\.me|api\.whatsapp\.com))/i.test(html);
    out.oldTechSigns = /\.swf|<embed|<marquee|<frameset/i.test(html);
    const yrs = [...html.matchAll(/(?:©|&copy;|copyright)[^0-9]{0,30}((?:19|20)\d\d)/gi)].map((m) => +m[1]);
    out.copyrightYear = yrs.length ? Math.max(...yrs) : null;
    out.emailsOnPage = [...new Set(html.match(/[\w.+-]+@[\w-]+\.[a-z]{2,}/gi) || [])].slice(0, 2);
    out.phonesOnPage = [...new Set((html.match(/href=["']tel:([^"']+)/gi) || []).map((x) => x.replace(/.*tel:/i, "")))].slice(0, 2);
  } catch (e) {
    out.error = String(e.message || e);
  }
  return out;
}

const L = (en, ur) => (UR ? ur : en);

function findProblems(a) {
  const p = [];
  const add = (pts, en, enWhy, ur, urWhy) => p.push({ pts, issue: L(en, ur), whyItHurts: L(enWhy, urWhy) });
  if (!a.reachable)
    add(10, "Website does not open properly" + (a.error ? "" : " (status " + a.status + ")"), "Customers who search for the business hit a dead end and go to a competitor.",
      "Website theek se khulti nahi" + (a.error ? "" : " (status " + a.status + ")"), "Jo customer dhoondta hai wo wapas chala jata hai aur muqable wale ke paas chala jata hai.");
  else {
    if (!a.https) add(3, "Site is not secure (no HTTPS)", "Browsers show a Not secure warning, so visitors lose trust.", "Site secure nahi hai (HTTPS nahi)", "Browser Not secure ka warning dikhata hai, is se customer ka bharosa toot jata hai.");
    if (a.loadMs > 2500) add(a.loadMs > 4000 ? 3 : 2, "Slow to load (" + (a.loadMs / 1000).toFixed(1) + " seconds)", "Most visitors leave if a page takes more than 3 seconds.", "Bohat dair se load hoti hai (" + (a.loadMs / 1000).toFixed(1) + " second)", "Zyada tar log 3 second se zyada intezar nahi karte, wapas chale jate hain.");
    if (!a.hasViewportTag) add(3, "Not set up for mobile phones", "Most customers browse on phones, and the site looks tiny or broken there.", "Mobile phone ke liye set nahi hai", "Zyada tar customers phone par dekhte hain aur site wahan chhoti ya toot-phoot nazar aati hai.");
    if (a.copyrightYear && a.copyrightYear <= new Date().getFullYear() - 3) add(2, "Looks outdated (copyright " + a.copyrightYear + ")", "An old-looking site makes the business look inactive.", "Purani lagti hai (copyright " + a.copyrightYear + ")", "Purani site se lagta hai ke business band ya sust hai.");
    if (a.oldTechSigns) add(3, "Uses very old web technology", "These parts do not work on modern phones and browsers.", "Bohat purani technology istemal hui hai", "Ye hisse naye phones aur browsers par kaam nahi karte.");
    if (!a.hasForm && !a.hasTelOrWhatsappLink) add(2, "No easy way to contact the business", "No contact form or call/WhatsApp button, so interested visitors cannot reach out.", "Rabta karne ka asaan tareeqa nahi", "Na contact form hai na call ya WhatsApp button, dilchaspi rakhne wale rabta nahi kar pate.");
    if (!a.title || !a.hasMetaDescription || a.h1Count === 0) add(1, "Basic Google (SEO) tags are missing", "Without proper title, description and headings the site ranks lower in search.", "Google (SEO) ke basic tags kam hain", "Title, description aur heading theek na hon to Google par site neeche aati hai.");
    if (a.imagesWithoutAlt >= 3) add(1, a.imagesWithoutAlt + " images have no alt text", "Hurts search ranking and accessibility.", a.imagesWithoutAlt + " tasveeron par alt text nahi", "Is se Google ranking kharab hoti hai.");
  }
  p.sort((x, y) => y.pts - x.pts);
  return { score: p.reduce((s, x) => s + x.pts, 0), list: p.slice(0, 6).map(({ issue, whyItHurts }) => ({ issue, whyItHurts })) };
}

const msgNo = (name, cat) => L(
  `Assalam o Alaikum! I'm ${SENDER} from ${AGENCY}. I found ${name} on the map but couldn't find a website of your own. Many customers now search online first, and a simple website with your services, photos and a WhatsApp button can bring you more of them. I build affordable websites for local ${cat}s. May I send you a quick sample?`,
  `Assalam o Alaikum! Main ${SENDER} hoon, ${AGENCY} se. Maine map par ${name} dekha lekin aap ki apni website nahi mili. Aaj kal zyada tar customers pehle online dhoondte hain. Aap ki services, tasaweer aur WhatsApp button wali saada website se naye customers mil sakte hain. Main kam qeemat mein website bana deta hoon. Kya main ek chhota sa sample bhej doon?`);
const msgWith = (name, p) => L(
  `Assalam o Alaikum! I'm ${SENDER} from ${AGENCY}. I was looking at ${name}'s website and noticed a few things that may be costing you customers: ${p.slice(0, 2).map((x) => x.issue.toLowerCase()).join(" and ")}. These are quick to fix. I can share a short list of improvements, free of charge. Would you like that?`,
  `Assalam o Alaikum! Main ${SENDER} hoon, ${AGENCY} se. Maine ${name} ki website dekhi aur kuch cheezein nazar aayin jin se shayad customers kho rahe hain: ${p.slice(0, 2).map((x) => x.issue.toLowerCase()).join(" aur ")}. Inhein theek karna aasan hai. Main sudhaar ki ek chhoti list free mein bhej sakta hoon. Kya aap dekhna chahenge?`);

export default async (req) => {
  if ((process.env.APP_PASSWORD && req.headers.get("x-app-password") !== process.env.APP_PASSWORD)) return new Response("unauthorized", { status: 401 });
  const store = getStore("leads");
  await store.setJSON("status", { running: true, startedAt: new Date().toISOString() });
  try {
    const seen = (await store.get("seen", { type: "json" })) || [];
    let withSite = null, noSite = null;
    const used = [];

    for (const cat of shuffle(CAT_NAMES).slice(0, 4)) {
      if (withSite && noSite) break;
      const els = (await overpass(CATS[cat])).filter((e) => !seen.includes(e.tags.name));
      used.push(cat);

      if (!noSite) {
        const c = shuffle(els.filter((e) => !website(e.tags)))
          .sort((a, b) => (phone(b.tags) ? 2 : 0) + (insta(b.tags) || fb(b.tags) ? 1 : 0) - ((phone(a.tags) ? 2 : 0) + (insta(a.tags) || fb(a.tags) ? 1 : 0)))[0];
        if (c) {
          const t = c.tags;
          const soc = insta(t) || fb(t) ? {} : await findSocial(t.name);
          noSite = {
            name: t.name, category: cat, phone: phone(t), email: email(t), address: address(t),
            instagram: insta(t) || soc.instagram || null, facebook: fb(t) || soc.facebook || null, mapsLink: mapsLink(t.name),
            notes: cat + (address(t) ? " · " + address(t) : "") + (phone(t) || insta(t) || fb(t) || soc.instagram || soc.facebook ? "" : L(" · no contact in map data, search the name on Google Maps", " · map data mein contact nahi, Google Maps par naam search karein")),
            pitchAngle: L(
              `For a ${cat} like ${t.name}, a website means customers who search on Google can find and trust it. Right now it relies on phone or social media only. A simple site with services, photos, location and a WhatsApp button brings new customers and credibility.`,
              `${t.name} jaisay ${cat} ke liye website ka matlab hai ke Google par dhoondne wale customers un tak pohanch sakein aur un par bharosa karein. Abhi sirf phone ya social media par bharosa hai. Services, tasaweer, location aur WhatsApp button wali saada site se naye customers aur bharosa dono barhte hain.`),
            message: msgNo(t.name, cat),
          };
          if (soc.instagram || soc.facebook) noSite.notes += L(" · social links found by web search, verify before messaging", " · social links web search se mile hain, message se pehle check kar lein");
        }
      }

      if (!withSite) {
        const cands = shuffle(els.filter((e) => website(e.tags))).slice(0, 6);
        const audits = await Promise.all(cands.map((e) => audit(normUrl(website(e.tags)))));
        let best = null;
        cands.forEach((e, i) => {
          const pr = findProblems(audits[i]);
          if (pr.list.length && (!best || pr.score > best.pr.score)) best = { e, a: audits[i], pr };
        });
        if (best) {
          const t = best.e.tags, a = best.a;
          withSite = {
            name: t.name, category: cat, url: a.url,
            phone: phone(t) || a.phonesOnPage?.[0] || null, email: email(t) || a.emailsOnPage?.[0] || null,
            address: address(t), instagram: insta(t), facebook: fb(t), mapsLink: mapsLink(t.name),
            audit: a, problems: best.pr.list,
            pitchAngle: L(
              `Open with the biggest issue (${best.pr.list[0].issue.toLowerCase()}) and show how it loses customers. Offer to fix the problems or build a fast, mobile-friendly new site at a low price.`,
              `Sab se bade masle (${best.pr.list[0].issue.toLowerCase()}) se baat shuru karein aur dikhayein ke ye customers kaise kam karta hai. Phir masail theek karne ya kam qeemat mein tez, mobile-friendly nayi website banane ki offer dein.`),
            message: msgWith(t.name, best.pr.list),
          };
        }
      }
    }

    if (!withSite && !noSite) throw new Error("Is dafa koi nayi lead nahi mili. Dobara try karein ya CATEGORIES / BBOX badal kar dekhein.");

    const result = { generatedAt: new Date().toISOString(), categories: used, withSite: withSite || { name: "No new lead found this time", problems: [] }, noSite: noSite || { name: "No new lead found this time" } };
    const history = (await store.get("history", { type: "json" })) || [];
    history.unshift(result);
    await store.setJSON("history", history.slice(0, 30));
    await store.setJSON("latest", result);
    await store.setJSON("seen", [...seen, withSite?.name, noSite?.name].filter(Boolean).slice(-300));
    await store.setJSON("status", { running: false, finishedAt: new Date().toISOString(), error: null });
  } catch (e) {
    await store.setJSON("status", { running: false, finishedAt: new Date().toISOString(), error: String(e.message || e) });
  }
};
