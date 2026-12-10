# AwesomeLivepoll

Live polling for events. Presenters build questions in a web dashboard and show them full screen on a laptop or projector. The audience answers on their phones by scanning a QR code, opening a link or entering a 6-digit code.

It is a single container (Node.js + React) with SQLite storage in a volume. No external database or services are needed.

![Presentation screen with live results and a participant's phone](https://raw.githubusercontent.com/dvandergeld/AwesomeLivepoll/main/docs/screenshots/hero.png)

## Features

- **Slide types:**
  - a welcome screen with a QR code and a live participant counter;
  - multiple choice (bars, columns, donut or pie);
  - a word cloud;
  - open questions with moderation;
  - scales;
  - content slides.
- **Presentation mode:**
  - keyboard shortcuts;
  - timers;
  - showing results live, after the timer or manually;
  - floating emoji reactions.
- **Presenter console** for a second screen or tablet: preview, notes and moderation.
- **Sessions:** give a presentation more than once and keep the results of every session. Export them as CSV.
- **Themes and branding:** custom colours, fonts, logo and app name.
- **Server status** for admins: live CPU, memory and participant figures with 15-minute charts, plus a built-in load test tool.
- **Users:** admin and presenter roles. Temporary passwords must be changed at first login.
- **Languages:** English and Dutch, for both the interface and the audience.

![Joining, voting and answering on a phone](https://raw.githubusercontent.com/dvandergeld/AwesomeLivepoll/main/docs/screenshots/phones.png)

| Presentation screen | Presenter console |
|---|---|
| ![Word cloud](https://raw.githubusercontent.com/dvandergeld/AwesomeLivepoll/main/docs/screenshots/present-wordcloud.png) | ![Presenter console](https://raw.githubusercontent.com/dvandergeld/AwesomeLivepoll/main/docs/screenshots/presenter-console.png) |
| **Dashboard** | **Results per session** |
| ![Dashboard](https://raw.githubusercontent.com/dvandergeld/AwesomeLivepoll/main/docs/screenshots/dashboard.png) | ![Results](https://raw.githubusercontent.com/dvandergeld/AwesomeLivepoll/main/docs/screenshots/results.png) |

## Quick start

```bash
docker run -d --name awesomelivepoll -p 3000:3000 -v livepoll-data:/data \
  -e PUBLIC_URL=https://poll.example.com \
  -e ADMIN_EMAIL=you@example.com -e ADMIN_PASSWORD='a-temporary-password' \
  {{IMAGE}}:latest
```

Open `http://localhost:3000/login` and log in. You will be asked to choose your own password right away.

Without `ADMIN_EMAIL` and `ADMIN_PASSWORD`, the app prints a one-time setup code in the logs (`docker logs awesomelivepoll`). Use it at `/setup` to create the first admin account.

### Docker Compose

```yaml
services:
  livepoll:
    image: {{IMAGE}}:1.3
    restart: unless-stopped
    ports:
      - "3000:3000"
    volumes:
      - livepoll-data:/data
    environment:
      PUBLIC_URL: https://poll.example.com
      # Behind a reverse proxy with HTTPS:
      # TRUST_PROXY: "1"
      # COOKIE_SECURE: "true"
volumes:
  livepoll-data:
```

To update, run `docker compose pull && docker compose up -d`.

## Load test

The image includes a tool that simulates many participants who join, answer every question type and react, while a presenter moves through the slides. Run it from another computer than the server:

```bash
docker run --rm -it --entrypoint node {{IMAGE}}:latest \
  tools/loadtest.mjs --url https://poll.example.com --email you@example.com --password '…' --participants 200
```

Results appear under **Server status** in the app. As a reference, with 1000 participants a new slide reached every phone within 83 ms (p95), with a CPU peak of half a core and 165 MB of memory.

![Server status page during a load test](https://raw.githubusercontent.com/dvandergeld/AwesomeLivepoll/main/docs/screenshots/server-status.webp)

## Tags

| Tag | Contents |
|---|---|
| `latest` | the latest build of the main branch |
| `1.3`, `1.3.0` | releases; `1.3` also receives bug-fix releases (1.3.x) |
| `sha-xxxxxxx` | a specific commit |

Images are built for `linux/amd64` and `linux/arm64`, so they also run on a Raspberry Pi 4/5 and on Apple Silicon.

## Environment variables

| Variable | Default | Description |
|---|---|---|
| `PUBLIC_URL` | – | Public address, shown in the QR code and the join bar |
| `DEFAULT_LANGUAGE` | `en` | `en` or `nl` for new users and presentations |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` | – | First admin. Only used when there are no users yet; the password must be changed at first login |
| `TRUST_PROXY` | `loopback` | Set to `1` behind a single reverse proxy (Traefik, Nginx, Caddy) |
| `COOKIE_SECURE` | `auto` | Set to `true` behind HTTPS (also enables HSTS) |
| `SESSION_DAYS` | `14` | How long a login session stays valid |
| `MAX_UPLOAD_MB` | `8` | Maximum image size |
| `PORT` | `3000` | Port inside the container |
| `DATA_DIR` | `/data` | Database and uploads. Mount this as a volume |

In production, run the app behind HTTPS with WebSocket support enabled (Socket.IO on `/socket.io`).

## Security

- Passwords are hashed with bcrypt and login sessions are kept in HttpOnly cookies.
- The app uses CSRF protection and a strict Content-Security-Policy.
- Permissions are checked on the server for every request and live event.
- Logins, join codes, answers and new participants are rate-limited.
- The container runs as a non-root user.
- Every build runs an automated security test (52 scenarios), a load test and `npm audit`.

## Source and documentation

The source code and full documentation (in English and Dutch) are on GitHub: https://github.com/dvandergeld/AwesomeLivepoll
