# LivePoll

Live polling voor events. De presentator maakt vragen in een webbeheeromgeving, toont ze in een presentatiemodus op de laptop of beamer, en het publiek antwoordt met de smartphone via QR-code, link of een 6-cijferige code.

Eén app (Node.js + React, één container) met SQLite-opslag in een Docker-volume.

## Functies

**Slide-types**
- **Welkomstscherm** met QR-code, URL en deelnamecode
- **Meerkeuze**: grafiek als balken, kolommen, donut of taart. Optioneel meerdere antwoorden en een juist antwoord dat wordt onthuld bij het sluiten van de stemming
- **Word cloud**: 1 tot 5 woorden per deelnemer, varianten met hoofdletters worden samengevoegd
- **Open vraag** met moderatie: de presentator kiest welke antwoorden op het scherm komen en hoe (kaartjes, uitgelicht of lijst)
- **Schaal**: stellingen beoordelen, met gemiddelde en verdeling
- **Tussenscherm**: titel/tekst, citaat of groot getal

Per slide: afbeelding (links, rechts, boven of als achtergrond), timer (automatisch of handmatig starten), resultaten *live*, *na de timer* of *handmatig*, antwoord wijzigen toestaan, resultaten op telefoons, en notities voor de presentator.

**Presentatiemodus** (`/present/:id`): volledig scherm, werkbalk die zichzelf verbergt, sneltoetsen (→ ← Home End R L T Q M B F ?), QR-overlay, zwart scherm en zwevende emoji-reacties van het publiek.
**Regiescherm** (`/present/:id/control`): voor een tweede scherm of tablet, met live preview, volgende slide, notities, timer- en stembediening en moderatie die het publiek niet ziet.

**Beheer**: presentaties (dupliceren, CSV-export, resultaten wissen, nieuwe code), eigen thema's (kleuren, verloop, grafiekkleuren, lettertype, achtergrondafbeelding, logo) met live preview, interface in NL/EN, taal per presentatie voor het publiek, en gebruikersbeheer met de rollen *beheerder* en *presentator*.

## Snel starten

```bash
docker run -d --name livepoll -p 3000:3000 -v livepoll-data:/data \
  -e ADMIN_EMAIL=jij@example.com -e ADMIN_PASSWORD='een-lang-wachtwoord' \
  jouw-dockerhub-naam/livepoll:latest
```

Open daarna http://localhost:3000/login. Zonder `ADMIN_EMAIL`/`ADMIN_PASSWORD` toont de app bij de eerste start een **setup-code** in de logs (`docker logs livepoll`). Daarmee maak je via `/setup` het eerste beheerdersaccount aan.

Of met Docker Compose: kopieer `.env.example` naar `.env`, pas het aan en start met `docker compose up -d --build`. Is poort 3000 al bezet, zet dan bijvoorbeeld `HOST_PORT=3010` in `.env`.

### Omgevingsvariabelen

| Variabele | Standaard | Uitleg |
|---|---|---|
| `PORT` | `3000` | Poort in de container |
| `DATA_DIR` | `/data` | Database en uploads (mount dit als volume) |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` | – | Eerste beheerder; wordt alleen gebruikt als er nog geen gebruikers zijn |
| `TRUST_PROXY` | `loopback` | Zet op `1` achter één reverse proxy (Traefik, Nginx, Caddy), zodat rate limiting de echte IP-adressen ziet |
| `COOKIE_SECURE` | `auto` | `true` achter HTTPS (dan wordt ook HSTS gestuurd), `auto` = op basis van het verzoek |
| `SESSION_DAYS` | `14` | Geldigheid van een inlogsessie |
| `MAX_UPLOAD_MB` | `8` | Maximale grootte van een afbeelding |

Bij *Instellingen → Algemeen* kun je een **publieke URL** instellen. Die wordt gebruikt in de QR-code en de deelnamebalk, wat handig is als je presenteert vanaf `localhost` maar het publiek een domeinnaam gebruikt.

> Gebruik in productie HTTPS via een reverse proxy, met WebSocket-ondersteuning ingeschakeld (de app gebruikt Socket.IO op `/socket.io`).

## Docker Hub via GitHub Actions

De workflow `.github/workflows/docker.yml` draait de tests, bouwt een multi-arch image (amd64 + arm64) en pusht naar Docker Hub:

- bij een push naar `main` → tag `latest` en `sha-xxxxxxx`
- bij een git-tag `v1.2.3` → tags `1.2.3` en `1.2`
- bij pull requests wordt alleen gebouwd, er wordt niets gepusht

Stel in de GitHub-repository bij *Settings → Secrets and variables → Actions* het volgende in:
- secret `DOCKERHUB_USERNAME`
- secret `DOCKERHUB_TOKEN` (een access token van Docker Hub, met *Read & Write*)
- optioneel de variabele `DOCKERHUB_REPO`, bijvoorbeeld `gebruikersnaam/livepoll` (standaard `<DOCKERHUB_USERNAME>/livepoll`)

## Beveiliging

- Wachtwoorden met bcrypt (cost 12). Inloggen in constante tijd, zodat niet te achterhalen is welke accounts bestaan
- Sessies via een willekeurige token in een `HttpOnly`, `SameSite=Lax` cookie (`Secure` onder HTTPS). In de database staat alleen een SHA-256-hash van de token. Na een wachtwoordwijziging worden alle sessies beëindigd
- CSRF-bescherming: elke muterende API-call vereist een custom header, en de `Origin` wordt gecontroleerd. Ook Socket.IO-verbindingen moeten van dezelfde origin komen
- Rate limiting op inloggen, de setup en codes invoeren (alleen mislukte pogingen tellen mee, omdat veel deelnemers één wifi-IP delen), plus limieten per socket voor antwoorden en reacties
- Strikte Content-Security-Policy, `frame-ancestors 'none'`, `nosniff` en andere Helmet-headers
- Alle invoer wordt aan de serverkant gevalideerd met zod. Afbeeldingen mogen alleen naar eigen uploads verwijzen
- Bij uploads wordt het bestandstype bepaald aan de hand van de inhoud (PNG/JPG/GIF/WebP, geen SVG). Ze krijgen een willekeurige bestandsnaam en worden geserveerd met een eigen sandbox-CSP
- Deelnemers zijn anoniem: per presentatie krijgen ze een willekeurig token-cookie en er worden geen persoonsgegevens opgeslagen. De server bewaakt één antwoord per deelnemer per vraag
- CSV-export is beschermd tegen formule-injectie, en de container draait als non-root gebruiker

## Ontwikkelen

```bash
npm install
ADMIN_EMAIL=admin@example.com ADMIN_PASSWORD=ontwikkelen123 npm run dev
# app: http://localhost:5173 (Vite, proxy naar de API op :3000)
npm test        # unittests
npm run build   # productiebuild naar dist/
```

Structuur:
```
server/        Express API, Socket.IO (realtime.js), SQLite (db.js), validatie (model.js)
shared/        Thema's en slide-definities, gedeeld door server en client
src/pages/     Join, deelnemer, login, dashboard, editor, instellingen, presenteren, regie
src/components/stage/  Het 1600×900 presentatiecanvas, grafieken, word cloud
```
