# AwesomeLivepoll

**English** · [Nederlands](README.nl.md)

Live polling for events. Presenters build questions in a web dashboard and show them full screen on a laptop or projector. The audience answers on their phones by scanning a QR code, opening a link or entering a 6-digit code.

It is a single app (Node.js + React, one container) with SQLite storage in a Docker volume.

![Presentation screen with live results and a participant's phone](docs/screenshots/hero.png)

## Features

**Slide types**
- **Welcome screen** with QR code, URL and join code, a live participant counter, and optionally the presenter (photo, name and job title)
- **Multiple choice** shown as bars, columns, donut or pie. Allows multiple answers and a correct answer that is revealed when voting closes
- **Word cloud** with 1–5 words per participant. Variants that differ only in capitalisation are merged
- **Open question** with moderation: the presenter decides which answers go on screen and how (cards, spotlight or list). Participants can add their name (optional or required), and names can be hidden per slide or live from the console
- **Scale**: participants rate statements; the screen shows the average and the distribution
- **Content slide**: title/text, quote or big number

Every slide has:
- an image (left, right, top or as background);
- a timer (starts automatically or manually);
- results shown *live*, *after the timer* or *manually*;
- options to allow changing answers and to show results on phones;
- presenter notes.

<p align="center"><img src="docs/screenshots/phones.png" alt="Joining, voting and answering an open question on a phone" width="100%"></p>

**Presentation mode** (`/present/:id`):
- full screen, with a toolbar that hides itself;
- keyboard shortcuts (→ ← Home End R L T Q M B F ?);
- QR overlay, black screen and floating emoji reactions from the audience;
- a live participant count.

**Presenter console** (`/present/:id/control`), for a second screen or tablet:
- live preview and the next slide;
- presenter notes;
- timer and voting controls;
- moderation that the audience never sees.

| Presentation screen | Presenter console |
|---|---|
| ![Word cloud](docs/screenshots/present-wordcloud.png) | ![Presenter console with moderation](docs/screenshots/presenter-console.png) |
| ![Open answers](docs/screenshots/present-open.png) | ![Scale results](docs/screenshots/present-scale.png) |

**Sessions and results**
- If you give a presentation more than once, start a new session. The presentation screen suggests this itself when the previous session is more than 2 hours old.
- Results of earlier sessions are kept. The *Results* page shows per session:
  - charts for every question;
  - all open answers;
  - the number of participants and responses, the date and the duration.
- Export one session or all sessions as CSV, with a session column and anonymised participants (P1, P2, …).
- Sessions can be renamed or deleted.

**Administration**
- **Presentations:** duplicate, export to CSV, clear results, generate a new join code.
- **Themes:** your own themes (colours, gradient, chart colours, font, background image, logo) with a live preview.
- **Language:** the interface is in English (default) or Dutch, chosen per user. Each presentation has its own language for the audience.
- **Users:** user management with *admin* and *presenter* roles, plus a profile photo and job title per presenter.
- **Branding:** a custom app name and logo.
- **Version:** the deployed version is shown under *Settings → General*.
- **Server status:** live CPU, memory and participant figures for admins, plus a built-in load test tool (see [Load testing and server status](#load-testing-and-server-status)).

| Dashboard | Editor |
|---|---|
| ![Dashboard](docs/screenshots/dashboard.png) | ![Editor](docs/screenshots/editor.png) |
| **Results per session** | **Themes** |
| ![Results](docs/screenshots/results.png) | ![Themes](docs/screenshots/themes.png) |

## Quick start

```bash
docker run -d --name awesomelivepoll -p 3000:3000 -v livepoll-data:/data \
  -e PUBLIC_URL=https://poll.example.com \
  -e ADMIN_EMAIL=you@example.com -e ADMIN_PASSWORD='a-long-password' \
  your-dockerhub-name/awesomelivepoll:latest
```

Then open http://localhost:3000/login. Without `ADMIN_EMAIL`/`ADMIN_PASSWORD`, the app prints a one-time **setup code** in the logs on first start (`docker logs awesomelivepoll`). Use it at `/setup` to create the first admin account.

With Docker Compose, copy `.env.example` to `.env`, adjust it and run `docker compose up -d --build`. If port 3000 is already taken, set for example `HOST_PORT=3010` in `.env`.

### Environment variables

| Variable | Default | Description |
|---|---|---|
| `PUBLIC_URL` | – | Public address, e.g. `https://poll.example.com`. Shown in the QR code, on the welcome screen and in the join bar (instead of an IP address). When set, it is locked in the settings |
| `DEFAULT_LANGUAGE` | `en` | Default language (`en` or `nl`) for new users and presentations. Can be changed in the settings |
| `HOST_PORT` | `3000` | Docker Compose only: port on the host |
| `PORT` | `3000` | Port inside the container |
| `DATA_DIR` | `/data` | Database and uploads (mount this as a volume) |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` | – | First admin. Only used when there are no users yet; the password must be changed at first login |
| `TRUST_PROXY` | `loopback` | Set to `1` behind a single reverse proxy (Traefik, Nginx, Caddy) so rate limiting sees real client IPs |
| `COOKIE_SECURE` | `auto` | `true` behind HTTPS (also enables HSTS). `auto` decides per request |
| `SESSION_DAYS` | `14` | How long a login session stays valid |
| `MAX_UPLOAD_MB` | `8` | Maximum image size |

Without `PUBLIC_URL`, you can also set the public URL under *Settings → General*. If neither is set, the app uses the address the presenter opened it on.

> In production, use HTTPS through a reverse proxy with WebSocket support enabled (the app uses Socket.IO on `/socket.io`). Set `TRUST_PROXY=1` and `COOKIE_SECURE=true`.

## Load testing and server status

### Load test tool

The image includes a tool that simulates many participants. They join with the code, answer a multiple-choice question, a word cloud, an open question and a scale, and send emoji reactions, while a presenter moves through the slides. The tool reports response times as well as the server's CPU, memory and event loop delay.

Run it from **another computer** than the server, so the simulated participants do not compete with the server for CPU:

```bash
docker run --rm -it --entrypoint node your-dockerhub-name/awesomelivepoll \
  tools/loadtest.mjs --url https://poll.example.com --email you@example.com --password 'your-password' --participants 200
```

| Option | Default | |
|---|---|---|
| `--participants` | `100` | number of simulated participants |
| `--join-rate` | `10` | participants joining per second |
| `--answer-time` | `8` | participants answer at a random moment within this many seconds |
| `--reactions` | `0.3` | share of participants that also send a reaction on each slide |
| `--transport` | `auto` | `auto` (like browsers), `websocket` or `polling` |
| `--keep` | | keep the temporary test presentation |

Notes:
- The tool creates a temporary presentation called *Load test* and deletes it afterwards.
- Use an administrator account, otherwise the server figures are not shown and the result is not saved. The account must already have its own password, not a temporary one.
- The server accepts at most 2000 new participants per IP address per 10 minutes.
- Run it outside events: it uses your server for real.

**How to read the results:**
- Response times under ~250 ms feel instant; under ~1 s is fine for a live poll.
- The presenter screen collects new answers for at most 300 ms before it updates, so 300–600 ms there is expected.
- A server delay (event loop, p99) above ~100 ms, or CPU close to 100 %, means the server is at its limit.

**Verdict.** Every stored result gets a verdict (*Good*, *Acceptable* or *Problems*). Expand a result to see **why**: each criterion with the measured value and the norm. *How is the verdict decided?* on the page lists all norms:

| Criterion | Good | Acceptable |
|---|---|---|
| All participants could join, no errors | yes | – (otherwise Problems) |
| Disconnects | 0 | up to 1% of participants |
| New slide on all phones after *Next* (p95, server time) | ≤ 250 ms | ≤ 1000 ms |
| Answer on presenter screen (p95, server time; includes up to 300 ms of deliberate bundling) | ≤ 600 ms | ≤ 1500 ms |
| Answer processing (p95, server time) | ≤ 250 ms | ≤ 1000 ms |
| Server delay (event loop p99, peak) | ≤ 50 ms | ≤ 100 ms |
| CPU peak (one core) | ≤ 70% | ≤ 90% |

Before the test, the tool measures the network round trip between the test computer and the server, and the verdict subtracts it. The verdict is therefore about the server, not about where you test from. The time to join is shown but not judged: it includes setting up a (secure) connection.

**Reference results** (version 1.4.0, server and simulated participants on the same 4-core machine, 4 question slides):

| Participants | New slide on all phones (p95) | Answer accepted (p95) | CPU peak (one core) | Memory |
|---:|---:|---:|---:|---:|
| 200 | 18 ms | 3 ms | 63 % | 121 MB |
| 500 | 28 ms | 2 ms | 55 % | 154 MB |
| 1000 | 83 ms | 2 ms | 51 % | 165 MB |

The CPU peak occurs while participants join; during the questions it stays around 10–20 %. In practice, the venue's Wi-Fi and the reverse proxy are more likely to be the limit than the app.

### Server status

<p align="center"><img src="docs/screenshots/server-status.webp" alt="Server status page during a load test with 400 participants: live CPU, memory, delay and participant charts, active presentations and load test results" width="900"></p>

Administrators find **Server status** in the top menu. The page refreshes every 2 seconds and shows:
- **Live figures**, each with a status label (*Calm*, *Busy* or *At its limit*):
  - CPU, as a share of one core;
  - memory, compared with the container's memory limit when one is set;
  - server delay (event loop, p99);
  - participants online and active presentations;
  - version and uptime.
- **Charts of the last 15 minutes** for CPU, memory, delay and participants. Point at a chart (or use the arrow keys) to see exact values, or open *Show as table*. The server collects these figures itself, so the history is there even if the page was closed during the event.
- **Active presentations**, with owner, current slide, participants and whether the presentation screen is open.
- **Load test results**, stored automatically by the load test tool. Each result gets a verdict, and you can expand it for all response times and server figures.

The same figures are available as JSON for monitoring tools at `/api/admin/stats` (administrators only).

## Docker Hub via GitHub Actions

The workflow `.github/workflows/docker.yml` runs the tests, the security test, a load test with 50 participants and `npm audit`, builds a multi-arch image (amd64 + arm64) and pushes it to Docker Hub:

- a push to `main` produces the tags `latest` and `sha-xxxxxxx`;
- a git tag `v1.2.3` produces the tags `1.2.3` and `1.2`. That version number is also shown in the app under *Settings → General*; otherwise the app shows the version from `package.json` plus the commit;
- pull requests are only built, nothing is pushed.

In the GitHub repository, under *Settings → Secrets and variables → Actions*, add:
- the secret `DOCKERHUB_USERNAME`;
- the secret `DOCKERHUB_TOKEN`, a Docker Hub access token with *Read & Write*;
- optionally the variable `DOCKERHUB_REPO`, e.g. `username/awesomelivepoll`. The default is `<DOCKERHUB_USERNAME>/awesomelivepoll`.

On every push to `main`, the description on Docker Hub is updated from [`DOCKERHUB.md`](DOCKERHUB.md). This requires a token with the *Read, Write, Delete* scope; with *Read & Write* the image is still pushed, but the description is not updated.

## Security

- **Passwords** are hashed with bcrypt (cost 12). Login takes the same time for unknown accounts, so it does not reveal which accounts exist.
- **Login sessions**
  - The token sits in an `HttpOnly`, `SameSite=Lax` cookie (`Secure` under HTTPS).
  - The database only stores a SHA-256 hash of the token.
  - Passwords set by an admin (new users, resets) and the password from `ADMIN_PASSWORD` are temporary: the user must choose their own password at first login before they can do anything else.
  - Changing or resetting a password ends all sessions. Open presenter connections are dropped as soon as the session or access is revoked.
- **CSRF protection**
  - Every state-changing API call requires a custom header, and the `Origin` is checked.
  - Socket.IO connections must come from the same origin, which prevents cross-site WebSocket hijacking.
- **Authorisation** is enforced on the server for every endpoint and realtime event. Presenters only see their own presentations, and admin features are admin-only.
- **Rate limiting** applies to:
  - logging in, setup and entering join codes. Only failed attempts count, because many participants often share one Wi-Fi IP;
  - the number of new participants per IP;
  - answers and reactions per participant, including across multiple connections.
- **Headers:** a strict Content-Security-Policy (no inline scripts), `frame-ancestors 'none'`, `nosniff`, a `Referrer-Policy` and a `Permissions-Policy`.
- **Input validation:** all input is validated on the server with zod. Images can only point to the app's own uploads.
- **Uploads**
  - The file type is detected from the content (PNG/JPG/GIF/WebP; SVG is refused).
  - Files get a random name and are served with a sandbox CSP.
  - Unknown paths return 404.
- **Privacy:** participants are anonymous. They get a random per-presentation token cookie, and no personal data is stored unless a question asks for a name. The server enforces one answer per participant per question.
- **Other:** the CSV export is protected against formula injection, and the container runs as a non-root user.

The security test (`npm run test:security`) covers 52 scenarios: authentication, CSRF, IDOR between presenters, uploads, path traversal, XSS, realtime authorisation and brute-force limits. `npm audit` reports no known vulnerabilities.

## Development

```bash
npm install
ADMIN_EMAIL=admin@example.com ADMIN_PASSWORD=development123 npm run dev
# app: http://localhost:5173 (Vite, proxies the API on :3000)
npm test                # unit tests
npm run build           # production build to dist/
npm run test:security   # security test against a temporary server (after the build)
npm run test:load       # load test against a temporary server (add e.g. -- --participants 500)
```

Structure:
```
server/        Express API, Socket.IO (realtime.js), SQLite (db.js), validation (model.js), sessions (sessions.js)
shared/        Themes and slide definitions, shared by server and client
src/pages/     Join, participant, login, dashboard, editor, results, settings, present, console
src/components/stage/  The 1600×900 presentation canvas, charts, word cloud
```
