# Toktok El Mahalla — Research Phase 0

**Date:** 2026-12-17 · **Branch:** main · **Local HEAD:** `2e078f4`
**Scope:** research only — no game code changed, nothing pushed.
**Context read first:** `NOTES.md`, `map-research.md`, `landmarks-research.md`, `map-pins.md`.

Three questions, three answers in short:

1. **OSM POIs:** the Overpass fetch failed on **all 6 mirrors** (again). No POI counts could be produced — the counts are **unknown, not zero**. Fallback: a list of named places already known from earlier research (listings + Ahmed's pins), clearly labelled as *not* OSM data.
2. **Alternative map sources:** none of Mapbox / HERE / TomTom can legally supply POIs or roads to be baked into this static game. The only legal, useful path is still OSM — fetched a different way (Geofabrik Egypt extract, filtered locally). Mapillary is useful only as a visual reference for modelling.
3. **Login + cloud progress:** **Firebase (Spark, free) is the recommendation**, over Supabase. Deciding factor: Supabase free projects **pause after 1 week idle** and its built-in auth email only reaches team members; Firebase never pauses, needs no card, and Google sign-in is one click. Exact setup steps for Ahmed are in §3.

---

## 1. (a) OSM POI coverage — Overpass failed on every mirror

### 1.1 The query (never ran successfully)

Corridor bbox **lat 30.945–30.985, lon 31.140–31.180** (same as `map-research.md`):

```
[out:json][timeout:60];
(
  node["amenity"~"^(restaurant|cafe|fast_food|pharmacy|bank|fuel|hospital)$"](30.945,31.140,30.985,31.180);
  way["amenity"~"^(restaurant|cafe|fast_food|pharmacy|bank|fuel|hospital)$"](30.945,31.140,30.985,31.180);
  node["shop"](30.945,31.140,30.985,31.180);
  way["shop"](30.945,31.140,30.985,31.180);
);
out center tags;
```

### 1.2 Failure log (all attempts from this sandbox, 2026-12-17)

| # | Endpoint | Result |
|---|---|---|
| 1 | `overpass-api.de/api/interpreter` (POST) | **HTTP 406 Not Acceptable** (nginx), 16 s, 156-byte HTML error page |
| 2 | `overpass-api.de/api/interpreter` (GET, `--data-urlencode`) | **HTTP 406** again, 1 s — same error, not a POST problem |
| 3 | `overpass.kumi.systems/api/interpreter` | HTTP 200 but body is an error page: `runtime error: open64: 2 No such file or directory /opt/osm/db//osm3s_osm_base` |
| 4 | `overpass.private.coffee/api/interpreter` | HTTP 200, **same DB error** as kumi (`/opt/osm/db//osm3s_osm_base`) — the two mirrors share the same broken backend |
| 5 | `overpass.private.coffee` (retry) | HTTP 200, same DB error again |
| 6 | `overpass.nchc.org.tw/api/interpreter` | **timeout after 60 s**, 0 bytes received |
| 7 | `overpass.openstreetmap.ru/api/interpreter` | **timeout after 60 s**, 0 bytes received |
| 8 | `overpass.openstreetmap.fr/api/interpreter` | **HTTP 403** — "This service is only available to white-listed usages" |

**No raw JSON was produced, so `tools/overpass-pois.json` was NOT created.** (Creating it with invented or empty data would be worse than not creating it.)

This matches the pattern already logged in `NOTES.md` (2026-12-16): `overpass-api.de` 406, kumi + private.coffee sharing one broken DB backend, nchc/ru empty, .fr 403. `private.coffee` succeeded roughly once in ~15 tries before (the 13 buildings in `tools/overpass-buildings-core.json`) — it is not succeeding now.

### 1.3 POI counts table — NOT AVAILABLE

| Category | Named | Unnamed | Total |
|---|---|---|---|
| restaurant | ? | ? | ? |
| cafe | ? | ? | ? |
| fast_food | ? | ? | ? |
| pharmacy | ? | ? | ? |
| bank | ? | ? | ? |
| fuel | ? | ? | ? |
| hospital | ? | ? | ? |
| shop=* (all) | ? | ? | ? |

**The counts are unknown.** Do not read "no data" as "no POIs in El Mahalla" — the fetch failed before any data was returned. For scale, the earlier highway-only extracts in this repo (`tools/overpass-corridor.json`: 3,388 ways, 2,183 named; `tools/overpass-wide.json`: 4,532 ways, 2,574 named) prove OSM coverage of the *streets* is dense; POI coverage is a separate question that still needs a successful fetch.

### 1.4 Fallback: named places already known (NOT OSM POI data)

These come from earlier research files (`landmarks-research.md`, `map-pins.md`, Ahmed's own pins) — web listings, Meta Places and Ahmed, **not** from OSM. They are real places the game already knows about, listed here so the POI question isn't left completely empty. **Do not treat this as an OSM count or as complete.**

| Place | Category (approx.) | Coords | Source / confidence |
|---|---|---|---|
| مول الشيشيني (Shishiny Mall) | mall / shop | 30.977857, 31.168528 | mall site + listings; one conflicting geocoder noted in research |
| محطة القطار (Train Station) | transport | ~30.969, 31.169 | approximate |
| الموقف الجديد (New Station) | bus_station | 30.956668, 31.147079 | Meta Places — **confirmed** |
| مسجد الشامي | mosque | 30.9828125, 31.1806875 | Ahmed (plus code X5MJ+47) — confirmed |
| مسجد المتولي | mosque | 30.97306, 31.16261 | research |
| ستاد غزل المحلة | stadium | 30.960556, 31.172778 | Ahmed — confirmed |
| برج الساعة (Clock Tower) | landmark | ~30.961, 31.172 | approximate |
| ميدان طلعت حرب | square | 30.9705, 31.1705 | research |
| ميدان الشون | square | 30.9647, 31.1628 | research |
| محطة منشية البكري | transport | ~30.9507, 31.1527 | approximate |
| نادي بلدية المحلة | club | 30.98113, 31.17225 | research |
| KFC (شارع شكري القوتلي) | fast_food | no coords | listing mention in `map-pins.md` |
| البنك الأهلي (شارع شكري القوتلي) | bank | no coords | listing mention in `map-pins.md` |
| كريستال عصفور (القوتلي) | shop | no coords | listing mention |
| مدرسة التجارة بنات (القوتلي) | school | no coords | listing mention |
| مستشفى أبو العزم (القوتلي) | hospital | no coords | listing mention |
| الكنيسة الإنجيلية (القوتلي) | church | no coords | listing mention |
| مستشفى الصدر / مستشفى الحميات / مركز الكبد | hospital | near New Station, no coords | research |
| مسجد الموقف الجديد | mosque | at New Station, no coords | research |
| ألبان مشعل | shop (dairy) | 30.9772, 31.17158 | Meta Places — **weak source, unverified** (see open item in NOTES.md) |
| مطعم الاسناوي | restaurant | 30.975578, 31.173449 | Ahmed — **verified** |
| سوبر ماركت فتح الله | supermarket | 30.958246, 31.168156 | Ahmed — **verified** |

Note the pattern: the places we *know by name* cluster on Moheb / Qawatli and at the big landmarks. Whether OSM itself has dozens of unnamed `shop=*` nodes along those streets is exactly what the failed fetch was supposed to answer.

### 1.5 Wikidata fallback — also empty

- SPARQL `wikibase:around` query, 3 km radius around corridor centre (31.16, 30.965): **0 results** (HTTP 200, empty). Wikidata only holds notable entities; it has essentially nothing at street-POI level in El Mahalla.
- A bbox-filtered SPARQL query (lat/lon FILTER) **timed out after 60 s** with no response.
- Verdict: Wikidata adds nothing for POIs here. It is not a fallback source.

### 1.6 How to actually get the POI data (recommended next step)

Overpass from this sandbox is exhausted — retrying the same 6 mirrors is not a plan. Two options that don't depend on them:

1. **Best: Geofabrik Egypt extract, filtered locally.** Download the Egypt `.osm.pbf` extract (Geofabrik, `download.geofabrik.de/africa/egypt.html` — OSM data, ODbL, same licence as Overpass), then filter it on a machine with normal internet using `osmium tags-filter` for `amenity=…` / `shop=*` inside the corridor bbox, and convert to JSON. No Overpass server involved at all. Needs a machine outside this sandbox (Ahmed's laptop works: install `osmium-tool`, one command, file is on the order of a hundred MB).
2. **Second-best: keep retrying `overpass.private.coffee`** from a machine with open internet — it has succeeded before (~1 in 15). Unreliable; don't build a schedule on it.

Either way, the existing builder pattern already exists in the repo (`tools/build_footprints.py` consumes `tools/overpass-tile/tile-*.json`); a POI builder would follow the same shape and land in `tools/overpass-pois.json` when a fetch finally succeeds.

---

## 2. (b) Alternative map sources for a static game

The game is static (GitHub Pages, no server) and ships its map data as files in the repo. That single fact decides most of this section: **any source whose terms forbid storing/copying its data into the repo is unusable for the game's map, no matter how good its coverage is.** A live API call from the player's browser is a different thing — possible in theory, but it would need a secret key shipped in public JS, per-request billing, and an internet dependency for a game that currently works offline. Not recommended either.

### 2.1 Comparison table

| Source | What it offers | Licence / terms | Can it legally supply POIs/roads for THIS game? |
|---|---|---|---|
| **OpenStreetMap (+ Overpass / Geofabrik)** | Roads (already used), POIs (`amenity`, `shop`), building footprints, names. The only source the game uses today. | **ODbL** — free to copy, adapt and ship, with attribution ("© OpenStreetMap contributors") which the game already shows. | **YES — the only fully legal source for baked-in data.** Problem is access (Overpass mirrors down), not licence. Fix via Geofabrik extract (§1.6). |
| **Mapbox** | Vector tiles (roads + a `poi_label` layer), Geocoding/Search APIs (POI search), Directions. Free tier: 50,000 web map loads/mo, 100,000 temporary geocoding req/mo. | Proprietary. Terms **forbid caching or bulk-downloading tiles** and storing results; **permanent geocoding has no free tier ($5.00/1,000)** and is a separate paid product. Attribution + logo required. | **NO for baked-in data.** Its POIs live in tiles/API responses you may display but not extract and ship. A live Mapbox map inside the game would also cost map loads and need a token in public JS. Adds nothing over OSM for a static game. |
| **HERE** | Vector/raster tiles, Geocoding & Search API ("Discover/Browse": 120M places), routing. Free tier: ~30,000 transactions/mo per service (tiles, geocode, routing); Discover/Search only 5,000/mo. Credit card required for Base Plan. | Proprietary. **Results may not be cached/stored for more than 30 days**; caching to serve multiple end-users from one request is prohibited; no extracting business listings; attribution required. | **NO for baked-in data.** The 30-day cache cap alone kills shipping POIs as repo files. Live search at runtime would burn the 5,000/mo Discover quota fast and needs a key in public JS. |
| **TomTom** | Map tiles (200K free/mo), Geocoding/Routing (20K free/mo each), Places Search (10K Suggest + 5K Details free/mo). No credit card on free tier; requests stop (429) when the allowance is used up. | Proprietary. Data may be kept **only in clients, and no longer than the max age in the result's cache-control headers, never to serve multiple users** (ToS §11.4). Map data may not be copied or disclosed outside the licence. | **NO for baked-in data.** Same storage ban as the others. Usable only as a *one-off research lookup* (ask the API what exists near a point, then verify it by another means) — not as a data pipeline into the game. |
| **Mapillary** | Street-level photos (3B+ images), with capture time, compass angle and contributor; API needs a token; bbox searches limited to <0.01° square since Jan 2026. | Images **CC BY-SA 4.0** (some CC BY-NC-SA) — reusable with attribution + Mapillary logo/link-back. Explicit permission to derive data for OSM. Faces/plates are blurred; unblurring is forbidden. | **YES, but only as reference, not as map data.** It has no roads and no POI database — it is photos. Useful for: checking a shop sign / building shape / street name plate before modelling it, and (if coverage exists in El Mahalla — **unverified**) as a source for deriving corrections *into OSM itself*. It cannot populate the game directly. |
| **Wikidata / Wikipedia** | Names + sometimes coordinates of notable entities. CC0 (data) / CC BY-SA (text). | Free to reuse. | **Technically yes, practically no.** The SPARQL test (§1.5) returned 0 items in the corridor. It holds stadiums and mosques, not restaurants, pharmacies or shops. |
| **Google Maps** | Roads, Places (names, ratings, photos, hours), geocoding. Best coverage of the list, including in Egypt. | **NOT ALLOWED — plainly.** Google Maps Platform ToS §3.2.3: *"Customer will not export, extract, or otherwise scrape Google Maps Content for use outside the Services"* — explicitly including bulk-downloading places information, geocodes and roads data, and copying/saving business names and addresses; *"Customer will not cache Google Maps Content"* except for the narrow exceptions (Place IDs may be stored; lat/lon may be cached max 30 days). | **NO. Do not use it.** Not for POIs, not for roads, not for "just the coordinates". The game's standing rule (OSM only, no Google Maps data) is also a legal requirement, not a preference. The coordinates Ahmed himself sends from Google Maps links are his own pins, which is different from extracting Google's data — keep that distinction. |

*Pricing/terms figures checked 2026-12-17 against vendor pricing pages and secondary sources that cite them (Mapbox pricing checked Dec 2026; HERE Base Plan; TomTom pricing page; Mapillary terms via OSM Wiki; Google ToS §3.2.3). Prices change — re-check before spending money. Nothing here is legal advice; the ToS quotes are the vendors' own words.*

### 2.2 Verdict

**No alternative source is worth using for the game's map data. Stick with OSM.**

- The game's actual problem is not "OSM lacks POIs" — it's "we can't *reach* Overpass from this sandbox to find out what OSM has". The fix is a different fetch method (Geofabrik extract, §1.6), not a different data vendor.
- Mapbox / HERE / TomTom all have good POI search APIs, but all three forbid exactly what the game needs: extracting POIs once and shipping them as static files. Using them live at runtime would add a key, a bill, and a network dependency to a game that works offline — for data that OSM likely already has.
- **What each source would actually add over OSM, if the legal barrier didn't exist:** Mapbox — nothing (its POIs are largely OSM-derived anyway); HERE — possibly a few more chain businesses (KFC etc.) with names/hours; TomTom — similar, plus its own POI set; Mapillary — photos to verify what a place looks like (the one genuinely useful addition, as reference only); Wikidata — nothing.
- **Recommended actions:** (1) get the POI extract via Geofabrik on a machine with open internet; (2) before modelling anything, check Mapillary coverage of Moheb/Qawatli in a browser — if streets there are photographed, use the photos to verify shop signs and building shapes (that is what Mapillary is for in this project, and it was already the plan in `map-research.md`); (3) the highest-value POI source remains Ahmed himself — he knows which shops are on his streets, and names he confirms beat any database. The standing rule stands: **add missing names to OSM itself** (iD editor) so the next export carries them — that keeps everything ODbL-clean and helps every future fetch.

---

## 3. (c) Login + cloud progress — Supabase vs Firebase

**Requirement (from N6 / task):** a static GitHub Pages game needs Google sign-in + email/password sign-in, and one progress record per player: display name, wallet (in-game money), garage (owned vehicles/colours), shifts completed. The local profile (`tuktuk3.player.v1` in localStorage, built in task 5b) stays as the offline fallback; the cloud copy is what syncs between devices.

### 3.1 Comparison table (free tiers, checked Dec 2026)

| | **Supabase (Free, $0)** | **Firebase (Spark, $0)** |
|---|---|---|
| **Price / card** | $0, no card | $0, **no card** |
| **Database** | Postgres, 500 MB per project, 2 active projects | Cloud Firestore (NoSQL docs), 1 GiB stored |
| **Reads/writes** | Unlimited API requests; 5 GB egress/mo (+5 GB cached) | **50,000 reads/day, 20,000 writes/day, 20,000 deletes/day**; 10 GiB egress/mo. Over quota = that product stops until month end |
| **Auth — Google sign-in** | Supported, but **you must create the OAuth client yourself** in Google Cloud Console and paste client ID + secret into Supabase | Supported, **one toggle in the Firebase console** — Firebase auto-provisions the OAuth client |
| **Auth — email/password** | Supported. BUT built-in auth email **only sends to members of your Supabase team, ~2 emails/hour** — real users get no confirmation/reset emails unless you configure custom SMTP | Supported. Firebase sends verification/reset emails itself (daily sending limits apply, but workable at this scale) |
| **Auth users** | 50,000 monthly active users | 50,000 monthly active users |
| **Data model fit** | Excellent: one `players` table, SQL, row-level security (RLS) so each user can only touch their own row | Good: one document per player in a `players` collection (`doc id = uid`), security rules do the same job |
| **JS SDK on a static page** | `@supabase/supabase-js` via CDN, needs project URL + anon key | Firebase JS SDK via CDN, needs `firebaseConfig` (apiKey etc.) |
| **Idle behaviour** | **Free projects PAUSE after 1 week of inactivity** — the database stops answering until someone resumes it from the dashboard. No backups on Free. | **Never pauses.** No backups concept for Firestore on Spark (data persists); quotas are the only limit |
| **Missing on free tier** | No backups, 1-day log retention, no branching | **No Cloud Functions, no Cloud Storage** (since Feb 2026), phone sign-in needs Blaze; Identity Platform upgrade caps Spark at 3,000 daily active users |
| **When it costs money** | Pro from $25/mo (no pausing, backups, 100K MAU) | Blaze = same free quotas, then pay-as-you-go (Firestore $0.03/100K reads, $0.09/100K writes; Auth $0.0055/MAU over 50K) — needs a billing account |

### 3.2 Recommendation: **Firebase (Spark)**

Reasons, in order:

1. **It never pauses.** A hobby game can sit untouched for weeks. On Supabase Free that means login silently breaks until Ahmed opens the dashboard and resumes the project — the exact kind of invisible failure this project has already suffered with (cf. the "nothing changed" evening). Firebase Spark has no pausing; it just works whenever a player opens the game.
2. **Google sign-in is genuinely one click.** Supabase's Google provider requires a manual trip through Google Cloud Console (create OAuth client, authorised redirect URI, copy ID + secret). Firebase does that provisioning for you. For a setup Ahmed does himself, fewer steps = fewer ways to get stuck.
3. **Email/password works out of the box.** Supabase's built-in email only reaches team members — real players would never receive a confirmation email unless Ahmed also configures custom SMTP (e.g. Gmail SMTP). Firebase sends the emails.
4. **The quotas fit this game with huge headroom.** A player loads their profile once per session and saves a few times per shift. Even 1,000 players a day doing 10 operations each is 10,000 ops/day — a fifth of the Spark read quota, half the write quota. The game will not hit these limits.
5. **The data model is a natural fit.** One document per player, keyed by UID, holding exactly the fields the local profile already has. No SQL, no RLS policies to write, no migrations.

Caveats, stated honestly:

- Spark has **no Cloud Functions and no Cloud Storage** — irrelevant here (no server logic, no uploads needed).
- If the game ever grows past ~50K Firestore reads/day, the fix is Blaze (pay-as-you-go, card required) — a good problem to have, and the free quotas stay included.
- The Firebase web `apiKey` in the page is **public by design** — security comes from Firestore rules, not from hiding the key. The rules in §3.3 are not optional.
- Google sign-in in a popup needs the game's domain authorised (§3.3 step 5), or sign-in will fail with `auth/unauthorized-domain`.

**Supabase is the runner-up, not a bad choice:** if Ahmed prefers SQL and is willing to (a) resume the project after idle weeks and (b) set up custom SMTP for real-user emails, its Postgres + RLS model is arguably cleaner. Exact Supabase setup steps + SQL are in Appendix A so the option stays open. But for this game, Firebase is the recommendation.

### 3.3 Exact setup steps — Ahmed does these himself (Firebase)

Do these in order. Nothing here needs a card or any payment. Estimated time: ~20 minutes.

**Step 1 — Create the Firebase project**
1. Go to https://console.firebase.google.com/ and sign in with your Google account.
2. Click **Add project** (or "Create a project").
3. Project name: `toktuk-mahalla` (any name works; this one keeps it recognisable). Click Continue.
4. Google Analytics: **leave it OFF** (toggle off) — the game doesn't need it, and it avoids extra prompts. Click **Create project**, wait for it to finish, click Continue.

**Step 2 — Enable sign-in methods**
1. In the left menu: **Build → Authentication** → click **Get started**.
2. Tab **Sign-in method**:
   - Click **Google** → toggle **Enable** → pick your email as the "Project support email" → **Save**.
   - Click **Email/Password** → toggle **Enable** (leave "Email link" off) → **Save**.
3. Still in Authentication, open the **Settings** tab → **Authorized domains** → click **Add domain** → add exactly:
   - `ahmedwaleedsamy.github.io`
   (Without this, Google sign-in from the live game fails with `auth/unauthorized-domain`. `localhost` is already authorised, so local testing works.)

**Step 3 — Create the Firestore database**
1. Left menu: **Build → Firestore Database** → click **Create database**.
2. **Start in production mode** (not test mode) → Next.
3. Location: pick **`eur3 (europe-west)`** — closest region to Egypt. ⚠️ Location can never be changed later; don't pick the default `nam5` (US) by accident.
4. Click **Enable**. Wait ~1 minute.

**Step 4 — Create the collection and the security rules**
1. In Firestore Database, click **Start collection** → Collection ID: `players` → Next.
2. Add the first document (this is just a placeholder so the collection exists; it can be deleted later):
   - Document ID: click **Auto-ID**.
   - Add fields: `displayName` (string) = `test`, `wallet` (number) = `0`, `shiftsCompleted` (number) = `0`, `garage` (map) = `{}` — or just add one field and save; the game will create real fields per player later.
   - Click **Save**.
3. Go to the **Rules** tab and replace the whole ruleset with exactly this, then click **Publish**:

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    // One document per player, document ID == the player's Firebase Auth UID.
    // A signed-in player can read/write ONLY their own document.
    match /players/{userId} {
      allow read, write: if request.auth != null && request.auth.uid == userId;
    }
    // Nothing else in the database is readable or writable.
    match /{document=**} {
      allow read, write: if false;
    }
  }
}
```

**Step 5 — Get the web config (this is what Laila needs for the wiring)**
1. Left menu: **Project settings** (gear icon, bottom left) → tab **General**.
2. Scroll to **Your apps** → click the **`</>` (Web)** icon → App nickname: `toktuk-web` → **Register app**. (Do NOT tick "Also set up Firebase Hosting".)
3. Firebase shows a `firebaseConfig` object. **Copy it and send it to Laila** (chat message is fine — these values are public identifiers, not secrets; the security is in the rules from step 4). It looks like this (values will differ):

```js
const firebaseConfig = {
  apiKey: "AIza…",
  authDomain: "toktuk-mahalla.firebaseapp.com",
  projectId: "toktuk-mahalla",
  storageBucket: "toktuk-mahalla.firebasestorage.app",
  messagingSenderId: "123456789012",
  appId: "1:123456789012:web:abcdef…"
};
```

**Step 6 — Sanity check (2 minutes, do it before handing over)**
1. In Authentication → **Users** tab: create a test user yourself (Add user → email + password) to confirm email/password sign-in works, or just leave it — the game will create users on first sign-in.
2. Tell Laila: project created, Google + email/password enabled, `ahmedwaleedsamy.github.io` authorised, Firestore in `eur3`, `players` collection + rules published, and paste the `firebaseConfig`.

**What the game code will do later (not Ahmed's job now):** load the Firebase SDK from CDN, initialise with the config above, sign in with Google (popup) or email/password, then read/write `players/<uid>` with fields `displayName`, `wallet`, `shiftsCompleted`, `garage` (owned vehicles/colours), `activeVehicle`, `activeColor`, `updatedAt`. The local profile (`tuktuk3.player.v1`) stays as the offline copy and syncs to/from the cloud doc when signed in.

**Things Ahmed must NOT do:** do not create a *service account* key and do not paste any private key anywhere — the game needs no server credentials. Do not enable phone sign-in (needs Blaze + per-SMS billing). Do not share the Google Cloud Console OAuth client secret with anyone (Firebase manages it; Ahmed never needs to see it).

### 3.4 Player profile — data shape (for the later wiring step)

Firestore document `players/<uid>`:

| Field | Type | Notes |
|---|---|---|
| `displayName` | string | Player name (default "أسطى", editable — same as local profile) |
| `wallet` | number | In-game money (ج), sum of completed shifts |
| `shiftsCompleted` | number | Count of finished shifts |
| `garage` | map | Owned items, e.g. `{ colors: ["yellow","green"], vehicles: ["tuktuk","tuktuk-fast","taxi"] }` |
| `activeVehicle` | string | `"tuktuk"` / `"tuktuk-fast"` / `"taxi"` |
| `activeColor` | string | `"yellow"` / `"green"` / `"blue"` / `"red"` |
| `updatedAt` | timestamp | Server timestamp on every save |

---

## Appendix A — Supabase setup (runner-up, if Ahmed prefers SQL)

**Step 1 — Create the project:** https://supabase.com/dashboard → **New project** → name `toktuk-mahalla`, set a database password (save it somewhere safe), region **EU West** (closest to Egypt) → Create. Wait ~2 minutes.

**Step 2 — Enable providers:** left menu **Authentication → Providers** → enable **Google** and **Email**. ⚠️ Google requires a manual OAuth client: in https://console.cloud.google.com/apis/credentials create an **OAuth client ID (Web application)**, authorised redirect URI `https://<your-project-ref>.supabase.co/auth/v1/callback`, then paste the Client ID + Client Secret into Supabase. Email works, but confirmation emails only reach team members unless you set custom SMTP under **Authentication → Settings → SMTP Settings** (e.g. Gmail SMTP).

**Step 3 — Redirect URL:** **Authentication → URL Configuration → Redirect URLs** → add `https://ahmedwaleedsamy.github.io/tuktuk-mahalla/` (and `http://localhost:8321/` for local testing).

**Step 4 — Create the table** (SQL Editor → New query → Run):

```sql
-- Player progress: one row per player, keyed by their Supabase Auth user id.
create table public.players (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default 'أسطى',
  wallet integer not null default 0 check (wallet >= 0),
  shifts_completed integer not null default 0 check (shifts_completed >= 0),
  garage jsonb not null default '{"colors": ["yellow"], "vehicles": ["tuktuk"]}'::jsonb,
  active_vehicle text not null default 'tuktuk',
  active_color text not null default 'yellow',
  updated_at timestamptz not null default now()
);

-- Row-level security: a player can only read/write their own row.
alter table public.players enable row level security;

create policy "players: own row only"
  on public.players
  for all
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Keep updated_at fresh on every write.
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

create trigger players_touch_updated_at
  before update on public.players
  for each row execute function public.touch_updated_at();
```

**Step 5 — Get the keys:** **Project Settings → API** → copy the **Project URL** and the **`anon` `public` key** and send them to Laila. (The `anon` key is public by design; RLS is the security. Never share the `service_role` key.)

**Known Supabase gotchas (why it's second):** free projects **pause after 1 week of inactivity** — the game login breaks until Ahmed resumes it in the dashboard; and real-user auth emails need custom SMTP. Pro ($25/mo) removes the pausing.

---

## Honest limitations of this report

- **POI counts: unknown.** Every Overpass mirror failed; no counts were produced and none were invented. The named-places list in §1.4 is from earlier research files and Ahmed's pins, not from OSM.
- **Wikidata:** the around-service query returned 0 rows; the bbox query timed out. Either could in principle be re-run, but neither is a promising POI source for this area.
- **Pricing/terms figures** (Mapbox, HERE, TomTom, Supabase, Firebase) were checked against vendor pages and Dec-2026 secondary sources on 2026-12-17. They change — re-check on the vendor's own pricing page before committing or spending.
- **Geofabrik extract (§1.6)** is recommended from knowledge of the service, not tested from this sandbox in this round.
- **No game code was changed and nothing was pushed.** The only file written is this one.

## Files

- This report: `research-phase0.md` (this file)
- Overpass query used (not run successfully): saved at `/tmp/poi-query.txt` (ephemeral; the query text is in §1.1 above)
- `tools/overpass-pois.json`: **not created** — no fetch succeeded
