# AwesomeLivepoll

Live polling voor events. De presentator maakt vragen in een webbeheeromgeving, toont ze in een presentatiemodus op de laptop of beamer, en het publiek antwoordt met de smartphone via QR-code, link of een 6-cijferige code.

Eén app (Node.js + React, één container) met SQLite-opslag in een Docker-volume.

## Functies

**Slide-types**
- **Welkomstscherm** met QR-code, URL en deelnamecode, en optioneel de presentator (foto, naam en functie)
- **Meerkeuze**: grafiek als balken, kolommen, donut of taart. Optioneel meerdere antwoorden en een juist antwoord dat wordt onthuld bij het sluiten van de stemming
- **Word cloud**: 1 tot 5 woorden per deelnemer, varianten met hoofdletters worden samengevoegd
- **Open vraag** met moderatie: de presentator kiest welke antwoorden op het scherm komen en hoe (kaartjes, uitgelicht of lijst). Deelnemers kunnen optioneel of verplicht hun naam invullen; namen zijn per slide en live vanuit de regie te verbergen
- **Schaal**: stellingen beoordelen, met gemiddelde en verdeling
- **Tussenscherm**: titel/tekst, citaat of groot getal

Per slide: afbeelding (links, rechts, boven of als achtergrond), timer (automatisch of handmatig starten), resultaten *live*, *na de timer* of *handmatig*, antwoord wijzigen toestaan, resultaten op telefoons, en notities voor de presentator.

**Sessies en resultaten**: geef je een presentatie vaker, dan start je een nieuwe sessie (het presentatiescherm stelt dat zelf voor als de vorige sessie meer dan 2 uur oud is). De resultaten van eerdere sessies blijven bewaard en zijn te bekijken op de pagina *Results*, met grafieken, alle open antwoorden en per sessie het aantal deelnemers, antwoorden, datum en duur. Exporteer één sessie of alle sessies samen als CSV (met een kolom per sessie en geanonimiseerde deelnemers P1, P2, …). Sessies kun je een naam geven of verwijderen.

**Aantal deelnemers**: live teller op het welkomstscherm, in de onderbalk van elke slide en in het regiescherm (deelnemers in deze sessie en nu online). Per presentatie uit te zetten.

**Presentatiemodus** (`/present/:id`): volledig scherm, werkbalk die zichzelf verbergt, sneltoetsen (→ ← Home End R L T Q M B F ?), QR-overlay, zwart scherm en zwevende emoji-reacties van het publiek.
**Regiescherm** (`/present/:id/control`): voor een tweede scherm of tablet, met live preview, volgende slide, notities, timer- en stembediening en moderatie die het publiek niet ziet.

**Beheer**: presentaties (dupliceren, CSV-export, resultaten wissen, nieuwe code), eigen thema's (kleuren, verloop, grafiekkleuren, lettertype, achtergrondafbeelding, logo) met live preview, interface in het Engels (standaard) of Nederlands per gebruiker, taal per presentatie voor het publiek, gebruikersbeheer met de rollen *beheerder* en *presentator*, profielfoto en functie per presentator, eigen appnaam en logo, en de versie van de app onder *Settings → General*.

## Snel starten

```bash
docker run -d --name awesomelivepoll -p 3000:3000 -v livepoll-data:/data \
  -e PUBLIC_URL=https://poll.example.com \
  -e ADMIN_EMAIL=jij@example.com -e ADMIN_PASSWORD='een-lang-wachtwoord' \
  jouw-dockerhub-naam/awesomelivepoll:latest
```

Open daarna http://localhost:3000/login. Zonder `ADMIN_EMAIL`/`ADMIN_PASSWORD` toont de app bij de eerste start een **setup-code** in de logs (`docker logs awesomelivepoll`). Daarmee maak je via `/setup` het eerste beheerdersaccount aan.

Of met Docker Compose: kopieer `.env.example` naar `.env`, pas het aan en start met `docker compose up -d --build`. Is poort 3000 al bezet, zet dan bijvoorbeeld `HOST_PORT=3010` in `.env`.

### Omgevingsvariabelen

| Variabele | Standaard | Uitleg |
|---|---|---|
| `PUBLIC_URL` | – | Publiek adres, bv. `https://poll.example.com`. Wordt getoond in de QR-code, op het welkomstscherm en in de deelnamebalk (in plaats van een IP-adres) en is dan niet meer aan te passen in de instellingen |
| `DEFAULT_LANGUAGE` | `en` | Standaardtaal (`en` of `nl`) voor nieuwe gebruikers en presentaties; aan te passen in de instellingen |
| `HOST_PORT` | `3000` | Alleen Docker Compose: poort op de host |
| `PORT` | `3000` | Poort in de container |
| `DATA_DIR` | `/data` | Database en uploads (mount dit als volume) |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` | – | Eerste beheerder; wordt alleen gebruikt als er nog geen gebruikers zijn |
| `TRUST_PROXY` | `loopback` | Zet op `1` achter één reverse proxy (Traefik, Nginx, Caddy), zodat rate limiting de echte IP-adressen ziet |
| `COOKIE_SECURE` | `auto` | `true` achter HTTPS (dan wordt ook HSTS gestuurd), `auto` = op basis van het verzoek |
| `SESSION_DAYS` | `14` | Geldigheid van een inlogsessie |
| `MAX_UPLOAD_MB` | `8` | Maximale grootte van een afbeelding |

Zonder `PUBLIC_URL` kun je de publieke URL ook bij *Settings → General* instellen. Is beide niet gezet, dan gebruikt de app het adres waarmee de presentator de app opent.

> Gebruik in productie HTTPS via een reverse proxy, met WebSocket-ondersteuning ingeschakeld (de app gebruikt Socket.IO op `/socket.io`).

## Docker Hub via GitHub Actions

De workflow `.github/workflows/docker.yml` draait de tests, bouwt een multi-arch image (amd64 + arm64) en pusht naar Docker Hub:

- bij een push naar `main` → tag `latest` en `sha-xxxxxxx`
- bij een git-tag `v1.2.3` → tags `1.2.3` en `1.2`; dat versienummer staat dan ook in de app onder *Settings → General* (anders de versie uit `package.json` plus de commit)
- bij pull requests wordt alleen gebouwd, er wordt niets gepusht

Stel in de GitHub-repository bij *Settings → Secrets and variables → Actions* het volgende in:
- secret `DOCKERHUB_USERNAME`
- secret `DOCKERHUB_TOKEN` (een access token van Docker Hub, met *Read & Write*)
- optioneel de variabele `DOCKERHUB_REPO`, bijvoorbeeld `gebruikersnaam/awesomelivepoll` (standaard `<DOCKERHUB_USERNAME>/awesomelivepoll`)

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
