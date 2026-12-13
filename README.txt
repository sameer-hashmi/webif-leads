LEAD AGENT (FREE VERSION) - SETUP

No API key and no payment needed. Map data comes from OpenStreetMap, the website check is done by the function itself, messages are written from templates.

1. Put this whole folder in a new GitHub repository (upload files on github.com).
2. On netlify.com: Add new site -> Import from GitHub -> pick the repo -> Deploy.
3. Nothing is required. OPTIONAL: Site settings -> Environment variables, add
   APP_PASSWORD = any password you choose (only if you want to protect your page)
   Other optional settings: CITY, BBOX, MESSAGE_LANGUAGE (Roman Urdu or English), AGENCY_NAME, SENDER_NAME, CATEGORIES
4. (Only if you added a variable) Deploys -> Trigger deploy -> Deploy site.
5. Open your Netlify URL in Chrome (enter the password only if you set one), click "Find leads now".
   After that it runs by itself every 3 hours (only on the published production site).
