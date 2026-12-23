# Senpai Schedule

A website that shows when this season's anime airs in your own timezone, keeps track of the episodes you've watched, and tells you what to watch next.

**Use it now: [senpai-schedual.onrender.com](https://senpai-schedual.onrender.com)**. There is no account to make and nothing to install. It runs on a free host that sleeps when nobody is using it, so the first load can take a while.

![The "Up next for you" deck: shows with episodes waiting, each with score buttons and a Continue button](docs/images/schedule.webp)

| Catch-up queue | Library |
| --- | --- |
| ![Catch-up queue with countdowns to the next episodes](docs/images/catch-up-queue.webp) | ![Library grouped by series, with per-season status and score](docs/images/library.webp) |

## Who it's for

I made this for people who follow several shows a season and lose track of which episode is out, which one they're on, and what time a Japanese broadcast lands where they live. If you already keep a list on MyAnimeList, you can bring it with you.

## What it does

- **Schedule:** the coming week by day, in local time, with countdowns. Episodes of your shows stay at the top for two days after they air.
- **Watching:** how far behind you are on each show, and which one to pick up tonight.
- **Season and Search:** browse any season, past or announced, filter it by genre or streaming service, and search by title or genre.
- **Season recap:** your top shows, hours watched, best episode and hot takes for any season you've logged, plus a picture to share. It's made on your device.
- **Series pages:** seasons and films of a franchise in one place, with your episode ratings charted.
- **Library:** everything you've watched, planned, shelved or dropped, grouped by series. "Stacking" is for shows you're saving to binge; you get told when they're ready. "Everything watched" is one list of every show you've seen.
- **Add to calendar:** open a show and download its remaining episodes as an `.ics` file for your calendar app. AniList only announces the next air time, so later episodes are weekly estimates.
- Themes, a per-show delay for services that release late, and it can be installed as an app from browsers that support that.

## Getting started

1. Open the site and pick the shows you're watching. It asks which episode you're up to.
2. Tap a score when you finish an episode. That logs it.
3. To bring a MyAnimeList history, export your anime list there as XML, then import the `.xml` or `.xml.gz` from the Library page. You're then asked which shows you watched as they aired; only those count in season recaps, since the list has no episode dates.

## Your data

Everything you track lives in your browser's local storage. There is no copy on the server. For You does send your show ids and top scores to the server to find recommendations. The [privacy page](https://senpai-schedual.onrender.com/privacy) lists everything that gets sent, and to whom.

- Each browser has its own library. To move it, use **Data & Settings → Export**, then **Import** on the other device.
- Importing merges. Where both sides have the same show or episode, the more recently changed one is kept, and you can undo the import.
- Backups hold your library and episode logs, not your themes, delays or series edits.
- Clearing site data deletes your library, so export first.

## Limits

- Air times come from AniList. Breaks and delays show up when AniList knows about them.
- There is no sync between devices, only export and import.
- AI summaries and the r/anime "community pulse" need a Gemini API key on the server. Everything else works without one.
- AI text can be wrong. The community pulse is a machine summary of public r/anime threads.
- Watch links are the ones AniList lists, and may not be available in your country.

## Run it yourself

You need [Node.js](https://nodejs.org) 20 or newer.

```bash
git clone https://github.com/sagerobot/Senpai-Schedual.git
cd Senpai-Schedual
npm install
npm run dev
```

Then open http://localhost:3000. Use `npm run dev`, not `vite`: the Express server serves the page and `/api` together.

For the AI features, copy `.env.example` to `.env` and put your key in `GEMINI_API_KEY`.

```bash
npm run lint    # type check
npm test
npm run build   # client to dist/client, server to dist/server.cjs
npm start       # serve the build
```

### Settings

All optional. [`.env.example`](.env.example) describes the rest.

| Variable | Default | Meaning |
| --- | --- | --- |
| `GEMINI_API_KEY` | none | Turns on the AI features. It stays on the server |
| `AI_GROUNDED_DAILY_BUDGET` | `100` | Community pulse lookups per day. These use Google Search and are the ones that can cost real money |
| `AI_TEXT_DAILY_BUDGET` | `500` | Summary calls per day |
| `PORT` | `3000` | Port to listen on |
| `TRUST_PROXY_HOPS` | `1` | How many proxies sit in front, so rate limits apply per visitor. Not needed on Render |

AI answers are cached and shared between visitors, each visitor is rate limited, and the AI rests for the day once a budget is spent. The counters live in memory, so a restart resets them. The budgets cap calls, not dollars; set a billing alert on your Google Cloud project too.

### Deploying

**Render:** choose **New + → Blueprint** and connect your copy of this repo. [`render.yaml`](render.yaml) sets up a free Docker service that redeploys on every push to `main`. Enter `GEMINI_API_KEY` when asked, or leave it blank.

**Any other Docker host:**

```bash
docker build -t senpai-schedule .
docker run -p 8080:8080 -e GEMINI_API_KEY=your-key senpai-schedule
```

`GET /api/health` is the health check. The repo also still deploys as a Google AI Studio applet (`metadata.json`).

## Credits

Schedule and show data come from [AniList](https://anilist.co). Extra scores and synopses come from MyAnimeList (through Jikan) and Kitsu. This is an unofficial fan project and isn't affiliated with any of them.

Notes for contributors and coding agents are in [`CLAUDE.md`](CLAUDE.md).

## License: MIT

See [LICENSE](LICENSE).
