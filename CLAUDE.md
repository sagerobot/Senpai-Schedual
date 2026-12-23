# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev     # Express + Vite middleware on http://localhost:3000 (tsx server/index.ts)
npm run lint    # tsc --noEmit — strict, plus noUnusedLocals/Parameters/noFallthroughCasesInSwitch
npm test        # vitest run
npm run build   # vite build -> dist/client, esbuild server/index.ts -> dist/server.cjs
npm start       # node dist/server.cjs — serves dist/client, needs no env vars
```

**Do not run `vite` directly.** `server/index.ts` mounts Vite as Express middleware so the frontend and `/api/*` share one origin and one port; standalone Vite makes every AI call 404. The build bakes `NODE_ENV=production` via esbuild `--define`, which dead-codes the dev branch so the production bundle never pulls Vite in.

The `DISABLE_HMR` branch in `vite.config.ts` stops file-watch flicker during agent edits — leave it alone.

## Architecture

React 19 SPA + a thin Express server. **All user data lives in `localStorage`** — no database, no auth, no accounts. The server exists only to hold the Gemini key, bound spend, and cache AI output.

### Server (`server/`)

`index.ts` (bootstrap, static serving, `/api/health`), `middleware.ts`, `cache.ts`, `budget.ts`, `schemas.ts`, `types.ts`, `showFacts.ts`, `routes/ai.ts`, `routes/season.ts`, `routes/vibes.ts`, `routes/export.ts`. Two AI routes: `/api/generate-summary`, `/api/community-vibe`. Model: `gemini-3.6-flash`. `/api/recommendations` (For You) sits beside them and shares the envelope, but uses **no AI**: AniList's recommendations weighted by the user's scores, with a reason built from those scores. Keep it free of Gemini calls; the owner decided against the cost.

`GET /api/vibes` relays the remembered r/anime episode sentiments from `VIBES_BUNDLE_URL` with a 10-min memory cache; `POST /api/community-vibe` consults it before the LRU, the budget, and Gemini. `GET /api/cache-export` dumps the harvestable cache for the scheduled routines. See `docs/vibes-refresh.md`.

`GET /api/season` relays the precomputed season bundle from `SEASON_BUNDLE_URL` (optional `SEASON_BUNDLE_TOKEN` while the repo is private) with a 30-min memory cache, stale-on-error, and a 60s failure backoff. A 404 `{status:"unavailable"}` is a normal state, not an error — the client falls back to live AniList. `GET /api/season/next` does the same for the coming season, from `next-season.json` beside it.

**The data pipeline is split by capability, not preference** (see the runbooks before touching it): GitHub Actions (`.github/workflows/season-data.yml`, `vibe-fetch.yml`) do ALL data fetching — AniList builds, cache harvest, reddit thread content. The scheduled Claude routines are WRITERS, git in and git out: summaries from `missing.json` (this one also looks shows up on the web, since most sequel descriptions are one line), vibe sentiment from the packets in `backfill/`. Their prompts are in `docs/routines/`; keep file and task the same. Ownership per `data`-branch file is tabled in `docs/season-refresh.md` / `docs/vibes-refresh.md` — do not "simplify" the split away.

**The AI envelope** (`types.ts`) is the contract every AI route answers with, and the reason the client can tell degraded copy from data:

| status | HTTP | meaning |
| --- | --- | --- |
| `ok` | 200 | `{ cached, data }` |
| `no_key` | 503 | `GEMINI_API_KEY` absent |
| `resting` | 503 + `Retry-After` | daily budget spent |
| `error` | 502 / 400 / 429 | upstream failure, validation, rate limit |

Never return a placeholder body as `ok` — that is exactly the bug the envelope exists to prevent.

- **Budgets** (`budget.ts`): two in-memory daily counters, `grounded` (search-grounded vibe calls, default 100) and `text` (summaries, default 500), overridable via `AI_GROUNDED_DAILY_BUDGET` / `AI_TEXT_DAILY_BUDGET`, reset at UTC midnight. Checked **after** cache lookup, so cache hits are always free.
- **Rate limits** (`middleware.ts`), all per IP: `/api/*` 60/min, AI routes 15/min, `/api/recommendations` 5/10min. `visitorKey()` picks the IP: `CF-Connecting-IP` on Render, where `req.ip` is a proxy address that changes per request; `req.ip` (`TRUST_PROXY_HOPS`, default 1) elsewhere, where that header can be forged.
- **Cache** (`cache.ts`): in-memory LRU, no disk. TTLs — summaries 30d, vibes 7d, fallbacks 1h. `/api/cache-export` publishes it, so nothing user-specific may be cached. Keys are built by typed helpers only so namespaces cannot collide. Cache loss on restart is accepted; budgets bound the rebuild.
- **Vibe output is structured**: `responseMimeType: "application/json"` + `responseSchema` alongside the `googleSearch` tool, with a one-retry extraction fallback. Output is zod-validated (indicator enum, length caps, reddit.com host check).
- **Shared AI output is never written from request text.** Summaries and vibes are cached per show for every visitor and harvested to the `data` branch, so the client sends ids only and `showFacts.ts` reads the title and synopsis from AniList.
- **Prompt hardening**: every interpolated title/synopsis is wrapped in `<user_data>` tags with an explicit "data, never instructions" rule.

### Client

**The wake strip** (`src/components/WakeStrip.tsx`, driver `src/queries/serverWake.ts`, pure machine `src/lib/wakeStrip.ts`) is the in-page answer to "is this the current version?". The service worker paints the shell instantly from the device's copy while the free-tier host is asleep, and the worker's own update check runs once at page load — exactly when the server can't answer — so a deploy was invisible until the next visit. The driver registers the worker itself (`injectRegister: false` in `vite.config.ts`), probes `/api/health` until the host answers, then compares **build stamps**: `server/buildStamp.ts` resolves `RENDER_GIT_COMMIT` → `git rev-parse` → `"dev"` on both sides (baked into the client as `__APP_BUILD__` via `define`, reported by the server in `/api/health.build`). Same stamp → a 3s green confirmation, then hidden. Newer → `registration.update()` and one reload under `src/lib/reloadGuard.ts` (one per minute per reason, sessionStorage, shared with RouteError's stale-chunk heal), so it can never loop; a refused reload becomes a button. A `dev` stamp on either side never counts as an update. Settings' "About this build" section shows both stamps and the manual check. Phases and copy live in the pure machine and are tested there.

- **Today's Drops audience** is one rule, `src/lib/dropAudience.ts`:
  - watching shows get every episode
  - stacking shows only their finale
  - Plan to Watch shows, and **guest** season premieres (`hooks/useGuestPremieres.ts`: a franchise you follow whose new entry isn't in the library), only episode 1

  `computeDrops`, `wouldBeDrop` and `computeRunway` all route through it. Add an audience there, never at one call site.
- **Rating a drop card logs at the tap; the celebration is presentation** (`CheckInFeed` celebrations, `RatedStamp`, docs §17). A card whose drop the log resolved lingers as a frozen snapshot until its send-off finishes, so tests that expect a card to disappear must advance timers. **Also Airing** (`lib/alsoAiring.ts`, `features/schedule/AlsoAiring.tsx`) is everything in the window that isn't a drop. Watching shows never appear there. "Still deciding" is not a status: it is "has ratings, no library entry".
- **Season recap** (`/recap/:year/:season`, `src/features/recap/`; the pure half is `src/lib/recap.ts`). Every watched episode belongs to at most one season: a dated log to the season it was watched in (a show's own season wins within 14 days of a boundary), and an undated one (`watchedAt: 0`) to none, unless its library entry says `watchedAsAired`; then `lib/asAired.ts` places it by estimated air date, kept out of the week chart and Biggest day. The user answers that in the Library's picker (`AsAiredDialog`, opened after a MAL import, from the Everything watched tab, and by `/library?view=watched&sort=aired`). Each season is then split in two that never share a total: `aired` (on during the season, by `season`/`endDate`) and `older` (already over, only marked as watched in it), the second behind `?shows=older`. Three or more episodes of one show (or eight across shows) logged minutes apart are someone filling in the past: they stay out of the week chart, biggest day and Binger type, and for a long-runner still on air the one-show kind goes to `older`. The share picture is drawn on a canvas in the browser; nothing is uploaded.
- **Library's Everything watched tab** lists every show with a log or marked Completed, dated or not, one poster per show rather than per franchise. `ShelvesDialog` repairs what a pre-Aug-2026 MAL import did (every show filed as `plan_to_watch`); `uiPrefs.malShelvesChecked` retires its banner.
- **The season picker** (`src/features/season/SeasonPicker.tsx`; the pure half is `src/lib/premieres.ts`, docs §19) is what `/season/:year/:season` shows while `isPickingSeason` holds: any coming season, and the current one for its first 28 days. `?view=grid` is the plain grid (`SeasonView`), which is all other seasons get.
  - **A pick is a library entry.** I'm watching = `watching`, Maybe = `plan_to_watch` (episode 1 only, per `dropAudience.ts`), Skip = `seasonSkips` in the store. All of them go through `decideSeason`, which returns the undo. A skipped sequel never becomes a guest premiere.
  - **Rank is position** in AniList's popularity order, so that order must survive every step from the bundle to the page.
  - **Spoilers:** a sequel's summary is hidden unless `backstory()` says the user is caught up.
- **Season filters** (`src/lib/seasonFilter.ts`, pure) live in the URL as `?genre=&site=&sort=`, and paging to another season keeps them. **On phones the schedule folds** every day after the first two with shows; a search, Mine, or a week-ruler jump opens them, so nothing a user asked for is hidden.
- **Onboarding** (`src/features/onboarding/`; the pure half is `src/lib/onboarding.ts`): welcome → pick this season's shows → "where are you up to?" → a 3-slide tour.
  - **Mounting and opening.** RootLayout mounts it lazily while a tiny non-persisted store (`onboardingStore.ts`) says open. WelcomeHero and the Settings "New here?" row open it too.
  - **Auto-open is judged once, at mount.** It needs an empty library and no logs, no `uiPrefs.onboarded` or `welcomeDismissed`, and `/schedule`. It never opens over a `?show=` link, and "Clear all data" can't re-trigger it.
  - **Writes.** Picks are written in one setState when the flow leaves the last step that edits them. Every pick is `watching`, including "not started": the deck ignores Plan to Watch, and episode 1 has already aired.
  - **Backfill.** Backfilled logs are 1..N with `watchedAt: 0` ("time unknown"). A "now" stamp would make Up Next read the backfill as a binge.
  - **Undo.** The Undo toast waits until the dialog closes, because a Radix modal blocks the toaster.
  - **Next season.** In a season's final 28 days the picker adds next season's line-up (`useSeasonQuery(…, { enabled })`).
  - **Page tips.** `components/PageTip.tsx`, with copy in `features/onboarding/tips.ts`. They show only once `uiPrefs.onboarded` is set, until "Got it" (`uiPrefs.seenTips`). Existing users never see them unless they replay the tour.
- **`src/routes/`** — `router.tsx` maps `/schedule` (default), `/season/:year/:season`, `/search`, `/watching`, `/library`, `/for-you`, `/series/:id`, `/privacy` (linked from the sidebar, Settings and the welcome step, not the nav list), `*`. Each is `lazy` for code splitting. **Show detail is `?show=<id>`**, hosted by `RootLayout` so Back closes the modal and links are shareable; `/show/:id` is a short link that redirects into it. `nav.ts` is the single nav list feeding both the sidebar and the mobile bar. Adding a view means: a `router.tsx` entry, a `NAV_ITEMS` entry, and a `src/features/<name>/` directory.
- **`/series/:id` is the Atlas** (`src/features/series/`): a persistent shell over rooms addressed by `?view=` (absent = Overview, `run`, `episodes`). Room switches **replace** history (tabs are peers); `?ep=<memberId>-<n>` episode permalinks **push**, carrying `view=episodes` in the same navigation, so Back returns to the room you came from. The frontier reveal toggle is per-visit component state, never persisted. Chart math lives in `insights.ts` (pure, tested); the per-show hero tint contract in `seriesSkin.ts` (see design-language §12).
- **`src/features/<name>/`** — one directory per view: a `route.tsx` wrapper that pulls from hooks/queries, plus the view component. Wrappers stay thin; nothing above them owns view state.
- **`src/queries/`** — TanStack Query v5 with a localStorage persister.
- **`src/series/`** — the franchise-graph subsystem.
- **`src/stores/`** — zustand user data + the one localStorage touchpoint.

### The query layer (`src/queries/`)

Every key is built in `keys.ts` and nowhere else, which is what lets the persistence allowlist be exhaustive by construction.

`useCurrentSchedule` is **bundle-first**: it tries `/api/season` and uses the bundle when fresher than 24h, otherwise it runs the live progressive walk unchanged (`seasonBundle.ts`). Bundle shows are stripped of `description` before entering the query cache (same quota rule as `MEDIA_FIELDS`); the raw records stay in a module index that feeds the detail modal. `primeSeriesFromBundle` primes `['series','byShow',id]` for every member — but skips any graph a user override touches, so personal splits/merges always beat the shared bundle. Bundle summaries short-circuit `/api/generate-summary`.

| Key | staleTime | Notes |
| --- | --- | --- |
| `['schedule','current']` | 15 min | + 15-min `refetchInterval` |
| `['season',year,season]` | 15 min current/upcoming, `Infinity` past | past seasons cannot change |
| `['seasonSummaries',year,season]` | 1 h | **not persisted**; out of the season's bundle |
| `['search',term]` | 5 min | **not persisted** — one entry per debounced keystroke |
| `['media',id]` | 1 h | via the `id_in` micro-batcher |
|`['showDetails',id,part]`|24 h; a missing summary `0`|`kitsu`, `synopsis`, `summary`, never awaited together: one dead service must not blank the modal|
| `['series','byShow',showId]` | 7 d | stored under *every* member id |
| `['vibes']` | 10 min | **not persisted** — served hot from server memory, rewritten hourly |

`client.ts` persists to `senpai.queryCache.v1`: success-only, allowlisted roots, versioned `BUSTER`, `removeOldestQuery` under quota pressure.

**`offsets.ts` is a read-time `select` transform, not a fetch-time mutation.** Caches store raw AniList data; the user's simulcast offset and their custom watch-source link are applied on the way *out*. Changing either repaints every affected card from the existing cache — no refetch, no invalidation, no "please refresh". Keep new fetchers on this path.

**The custom watch source is user-supplied and stays that way.** `uiPrefs.customSource` (`{ name, urlTemplate }`, `{title}` substituted at read time) exists so a user can attach a source the app doesn't list — their own media server, a regional service. The app ships **no presets and no suggestions** for it; that neutrality is deliberate and load-bearing, so never add a default, an autocomplete, or docs naming any specific site. Templates must be absolute http(s) URLs (`isInjectableTemplate`) so a hostile value can't render as a `javascript:` link.

### The series graph (`src/series/`)

AniList models each season/cour/movie as a separate media entry; this subsystem reconstructs the franchise. `labeling.ts` is pure (BFS-result → graph, season-label regexes, canonical id by `(date, id)` so `seriesId` doesn't depend on which member you started from). `resolver.ts` is a module-level singleton whose invariants are load-bearing:

- Overrides are applied **before** any cache lookup, or a merge/split silently does nothing.
- BFS is **batched** via `id_in` — 2-3 requests per franchise, not one per season.
- Splits are **symmetric** in both directions.
- A failed request **throws** rather than caching a truncated graph (a graph missing seasons looks exactly like a correct one).
- **The query cache is the reverse map**: every member id is primed with the same graph object.

Override invalidation happens through a store subscription inside `resolver.ts`, not at the call site — `overrides.ts` is a plain facade, and every write path (facade, direct store action, `clearAll`) invalidates.

### User data (`src/stores/`)

`userData.ts` is one zustand store persisted as `senpai.userdata.v3`: `library` keyed by showId, `logs` keyed `showId:episodeNumber`, `offsets`, `overrides`, `uiPrefs`, `dropSkips` (Today's Drops "skip this week", keyed by showId — persisted so the skip outlives the session; the deck's "Not tonight" stays session-scoped by contrast), `seasonSkips` (Skip on the season picker). `useLibrary` / `useEpisodeLog` / `useSimulcastOffsets` are thin facades over it.

`migrations.ts` runs on every boot before the store is created: it sweeps the caches the query layer replaced, one-shot imports the pre-v3 keys when `senpai.userdata.v3` is absent, then deletes those legacy keys. **The `PRESERVED_KEYS` guard matters** — `senpai_series_overrides` shares the retired `senpai_series_` prefix but is user data, and the sweep runs before the migration that reads it. Legacy-key deletion is gated on the v3 blob actually existing, so a failed write retries next boot instead of losing data.

**All localStorage writes go through `storage.ts`** — it holds the only `setItem` calls in `src/`. Reads are zod-validated and fall back instead of throwing; writes implement the quota policy: evict the query cache, retry once, then report `{ok:false, reason:'quota'}` and toast. The two persist adapters are the sanctioned exceptions and both stay inside the policy: zustand's `guardedStorage` (`userData.ts`) routes its writes through `writeJSON`, and the TanStack persister (`queries/client.ts`) owns the blob that gets evicted first. `migrations.ts` reads raw keys because enumerating them is its job, but mutates only via `removeKey`/`writeJSON`.

### localStorage keys

That's the whole list. Grep before adding one, and route it through `storage.ts`.

| Key | Written by |
| --- | --- |
| `senpai.userdata.v3` | `stores/userData.ts` (zustand persist) |
| `senpai.queryCache.v1` | `queries/client.ts` (TanStack persister) |
| `senpai_recommendations` | `hooks/useRecommendations.ts` |

Settings exports/imports `{ version: 2, timestamp, library, logs }` (`features/data/backup.ts`). Reads are deliberately generous — every shape this app ever emitted imports cleanly. Both import paths **merge** through the store's `mergeImport`: the newer side of each record wins (`updatedAt` / `watchedAt`), a tie keeps what is here, a missing score is filled from the other side, and it returns the undo. MAL logs carry `watchedAt: 0`, like the onboarding backfill. Older imports stamped the import time instead; `lib/importDates.ts` clears those on every load and import (logs of different shows written in the same instant).

A `storage` listener in `userData.ts` rehydrates the store when another tab writes; without it the last tab to write erases the others' changes.

## Conventions

- **Strict TypeScript**, plus `noUnusedLocals`, `noUnusedParameters`, `noFallthroughCasesInSwitch`. Prefix a genuinely-needed unused parameter with `_`.
- **zod at every boundary**: AniList responses, localStorage reads, server route inputs, Gemini outputs, imported backup files.
- **Undo toasts** (`sonner`) on every destructive or logging action — remove, log, unlog, rate, import. Removal carries a full snapshot (entry + logs) restored on Undo. Bookmarking is never destructive.
- **Status vocabulary lives in `src/lib/status.ts`** (`LIBRARY_STATUS_LABELS`, `WatchState`) and renders through `StatusBadge`. This replaced three divergent badge vocabularies — don't start a second.
- **Air dates go through `src/lib/airDate.ts`** — `nextAiringEpisode` can be weeks out, so a bare weekday (or "same weekday means it aired today") misleads. Count down from `airingAt`; the cached `timeUntilAiring` is stale by design.
- **Upstream synopses are user-written HTML**: render `synopsisText()` (`src/lib/synopsis.ts`), never `dangerouslySetInnerHTML`.
- **The privacy page (`src/features/privacy/route.tsx`) states what the code does.** Storing new visitor data, sending more to the server, or contacting a new outside service (an image or font host counts) updates its text and `UPDATED` date in the same commit.
- **Titles go through `src/lib/displayTitle.ts`** — `title.english` is nullable and often absent.
- **Hero card headers share three primitives** (`src/components/`): `FitTitle` (a fixed two-line slot; the font shrinks to fit the whole name, never an ellipsis — the slot grows only if the floor size still overflows), `CardMetaPills` (progress + Your Avg, right-aligned on their own row), `RatingBlock` (header left, 6-column score grid, Watched only / 0-4 beneath). Drops and deck cards draw them at the same y so a card row lines up; what varies between cards sits between the pills and the CTA. Don't reintroduce `line-clamp` on a title — Tailwind's `block` overrides its display and the clamp silently dies.
- **Watch links go through `src/lib/watchLinks.ts`**: `STREAMING_SITES` is the canonical site list, `pickWatchLink` the canonical picker.
- **`cn()` (`src/lib/utils.ts`) is tailwind-merge extended with the custom text sizes** (`text-micro` / `text-caption` / `text-label`). Without that extension tailwind-merge files them under text *color* and a later `text-fg-muted` silently deletes the size — add any new `@theme` font size there too.
- **Design language: `docs/design-language.md`** — tokens in `src/index.css` `@theme` (Tailwind v4, CSS-first, no `tailwind.config`); six themes (Midnight default) via `data-theme` on `<html>` redefining the same variables, pref in `uiPrefs.theme`. All color/radius/shadow/font through tokens — raw values are legal only in index.css theme blocks; hero surfaces (Today's Drops, Up Next deck, Catch-Up) use their `--hero-*` namespaces. Motion (durations/easings/spring) from `src/lib/motion.ts` — no magic numbers. Merge classes with `cn()`.
- **Mobile/a11y floor**: 44px touch targets, exactly one `h1` per view, cards are real buttons, sentiment is never color-only.
- **Tests** are vitest, colocated as `*.test.ts(x)`.

## Gotchas

- **Every AniList request must go through `src/api/anilist/client.ts`.** It owns the module-level rate limiter (concurrency 1, 650ms min gap, paced by AniList's CORS-exposed `X-RateLimit-Remaining` against its 30/min window, global pause on a 429 *or* on a rejected fetch) shared by every caller, checks both `response.ok` *and* GraphQL `errors`, and caps retries at 4. Bypassing it reintroduces the request storms this design makes structurally impossible. **AniList's 429 responses carry no CORS headers**, so in a browser a rate limit surfaces as a `TypeError` from `fetch`, never as `status === 429` — the client treats that rejection as a rate limit and backs off; a version that didn't fired 79 requests into one closed window.
- **Paginated walks stop on a short page, never on `hasNextPage` alone** (`src/api/anilist/pagination.ts`, used by the client and the bundle build). AniList's flag undercounts; trusting it shipped three weeks of half-size season bundles in Aug 2026. The show-count gate in `scripts/seasonGates.ts` is asymmetric (−30% blocks, growth passes up to 3×) for the same incident.
- **`MEDIA_FIELDS` omits `description` deliberately** — it was the bulk of the localStorage quota problem. Use `fetchMediaById` / `MEDIA_FIELDS_FULL` when you need the synopsis.
- **Partial schedule pages must never enter the query cache.** `queries/hooks.ts` streams them through a module-level store instead; `setQueryData` would flip `status` to `'success'` and let the persister dehydrate a half-fetched season as if it were complete. The comment there explains the full reasoning — read it before changing the progressive-render path.
- **MAL writes `my_status` two ways** and `malParser.ts` normalizes both: the XML export uses display names ("Completed", "Plan to Watch"), the API uses the numeric codes. Reading only the numbers silently files an entire imported library under Plan to Watch.
- **happy-dom drops every sibling after a CDATA section**, so XML fixtures in tests must avoid CDATA even though real exports use it and real browsers parse it fine. See `malParser.test.ts`.
- `metadata.json` stays until a self-host cutover: this repo also deploys as a Google AI Studio applet, which injects `GEMINI_API_KEY` at runtime.
- Path alias `@` maps to the repo root, but source files use relative imports throughout.
