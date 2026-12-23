# AuraEats (eats.auralr.com)

A kitchen-only website for Aura, built the same way as Aura Shopping. Restaurants set up a kitchen, list their menu and put a QR code on every table. Guests scan the code, see the menu and order from their phone. The kitchen confirms the order and gives a wait time, and the guest sees a live countdown.

It uses the same API and accounts as the Aura app and auralr.com, so a kitchen sees the same menu and orders everywhere.

## What it does

**For guests**
- **Kitchens (`/`):** every published kitchen, with search. Open kitchens are listed first.
- **Menu (`/k/:kitchen`) and table menu (`/t/:kitchen/:table`):** the page a QR code opens. It shows the table ("You're ordering for Main room · Table 4"), section chips, "Popular here", photos, cooking times, sold-out dishes, choice groups (for example Rice or Fufu), extras, pepper level and a note for the kitchen. The app's existing QR address `/dine/:kitchen/:table` works too.
- **Basket and checkout:** one kitchen at a time, and the table is remembered for 2 hours. Guests choose at a table or pickup, enter a name and phone, and pay with cash (US$ or LRD) or MoMo where the kitchen has it. The server checks the price before the order is placed. Guests pay the kitchen directly.
- **Order page (`/orders/:id`):**
  - While waiting: "Waiting for the kitchen".
  - Once confirmed: a countdown ring and "expects it at 1:30 PM", with a message if the food is late.
  - Then the ready and served states.
  - Push notifications if the guest turns them on.
  - Guests can cancel before the kitchen confirms.
- **My orders (`/orders`).**

**For kitchens (`/kitchen`)**
- **Create a kitchen.** Once its details are complete (phone, address with a map pin, hours), it goes live automatically.
- **Orders:**
  - A live board with New, Cooking and Ready columns. Each ticket shows the table, a sound and title alert for new orders with a reminder every 30 seconds, and a Finished view.
  - **Confirm** asks how long the food will take (5–60 minute presets, or ±1). The default is the slowest dish's cooking time.
  - **Time** changes the wait later. The guest sees it at once and gets a "New wait time" notification.
  - Then **Food is ready**, then **Served to the table** (or **Collected** for pickup). **Decline** asks for a reason.
- **Menu:** add and edit dishes (photos, price, cooking time, section, description, extras, choice groups, pepper levels, popular, chef's special), with a quick sold-out switch.
- **Tables & QR:**
  - Add tables in bulk (area, name, numbers, seats), then rename, turn off or remove them.
  - Each table gets a QR card to download or print.
  - **Print all codes** (`/kitchen/:id/qr`) makes a printable sheet.
  - There is also a menu code with no table, for the door or for flyers.
- **Details:** cover photo, logo, name, cuisine, tagline, phone, address, hours, days, and the open/closed switch.
- **Team:** invite staff with a link (`/join`).

## Backend routes it uses

The kitchen routes the backend already had (the dashboard, profile, menu, media uploads, `/v1/dining`, order quotes, orders and transitions, the restaurant catalogue and team invitations), plus three additions in `aura-mobile/backend`:

- `GET /v1/kitchens/:id/menu`: the public menu of a published kitchen (published dishes and active tables only). Used by the menu page when there is no table.
- `POST /v1/orders/:id/transition` with `prepMinutes` (1–180, only when moving to `preparing`): the wait the kitchen chose. It sets `kitchenReadyAt`.
- `POST /v1/orders/:id/wait-time` with `{ minutes, expectedVersion }`: changes the wait while the order is cooking. Only the kitchen's staff can call it. The guest gets a "New wait time" push.

Deploy these backend changes before the website.

## Run locally

```
npm install
npm run dev
```

The site runs on http://localhost:5183. Copy `.env.example` to `.env.local` and fill in the Firebase values. `VITE_COMMAND_API_BASE_URL` points at the API.

### Sandbox (no real data)

To try everything without touching the shared Firestore, run the in-memory sandbox API from `aura-mobile`. It is the real API handler with an in-memory store and test sign-in:

```
node backend/scripts/sandbox-server.mjs
```

```
npm run dev:sandbox
```

This uses `.env.sandbox`: the API is http://localhost:8788 and sign-in asks for a name instead of Google. Use different names (for example "Kitchen" and "Diner") to play both sides. Sandbox sign-in only works in `vite` dev mode and is never in a build. Data is gone when the sandbox stops.

## Go live

1. **Vercel:** create a project from this folder (framework Vite, build `npm run build`, output `dist`). `vercel.json` already has the SPA rewrites and headers.
2. **Environment:** set the values from `.env.example` in Vercel. Use the production API URL and the same Firebase web config as auralr.com.
3. **Domain:** add `eats.auralr.com` in Vercel and point the DNS record at it.
4. **API origins:** `API_ALLOWED_ORIGINS` on the backend must allow `https://eats.auralr.com`. `https://*.auralr.com` already covers it. Redeploy the backend if you change it.
5. **Firebase Auth:** add `eats.auralr.com` under Authentication → Settings → Authorized domains, or Google sign-in will fail. Also turn on **Anonymous** under Authentication → Sign-in method, so diners can order without signing in. Without it, checkout asks them to sign in.
6. **Storage CORS:** `aura-mobile/storage-cors.json` now lists `https://eats.auralr.com`. Apply it with `gsutil cors set storage-cors.json gs://<bucket>` so photo uploads work.
7. **Social image:** `public/og-image.png` is still the shopping image. Replace it with an AuraEats one (1200×630).
8. **Push notifications:** the backend needs `PUSH_ENABLED=true` and its background worker running (the same setup the Aura app's alerts use). `VITE_FIREBASE_VAPID_KEY` must be the Web Push key from Firebase → Project settings → Cloud Messaging.

## kitchens.auralr.com

The same build also runs as a kitchen-only site. On an address starting with `kitchens.` it:

- opens on the business workspace (straight into the kitchen when the person runs only one);
- shows only kitchen pages: the workspace, all kitchens, joining a team, profile; no diner landing page, scanner or basket;
- sends diner addresses (`/k/…`, `/t/…`, `/dine/…`, `/orders…`) to the diner site, and prints every table QR code with the diner address (`eats.`), never `kitchens.`;
- installs as its own app, "AuraEats Kitchens" (`public/manifest-kitchens.webmanifest`).

The diner site's "For kitchens" links go to `kitchens.`. To set it up:

1. In the same Vercel project, add the domain `kitchens.auralr.com` (same environment values; nothing new to set).
2. Firebase → Authentication → Settings → Authorized domains: add `kitchens.auralr.com`.
3. Apply `storage-cors.json` from aura-mobile again (it now lists `kitchens.auralr.com`) so photo uploads work there.
4. The backend already accepts `https://*.auralr.com`; nothing to change.

Optional: `VITE_DINER_SITE_URL` and `VITE_KITCHENS_SITE_URL` override the two addresses (by default `kitchens.` ⇄ `eats.` on the current domain). Locally, add `?site=kitchens` to any address to try the kitchen-only site (`?site=eats` to go back).

## Install and notifications

- The site installs as an app (`public/manifest.webmanifest`, `public/sw.js`). Chrome and Edge offer an install button. On iPhone, the banner explains Share → Add to Home Screen. Once installed, the site still opens without a connection.
- **Guests** turn notifications on from their order page or their profile. They hear when the kitchen confirms (with the wait), changes the wait, and when the food is ready.
- **Kitchen staff** turn on **order alerts** at the top of the Orders tab, on every phone or computer they use. A new order then arrives even with the page closed. The alert stays on screen and buzzes, and tapping it opens that kitchen's order board.
- iPhones only support web notifications for a site added to the Home Screen (iOS 16.4 and later). The site tells iPhone users this.
- Each browser shows notifications only for the account that turned them on there. Signing out stops them.

## Checks

```
npx tsc --noEmit
```

```
npm run build
```
