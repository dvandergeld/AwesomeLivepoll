# AwesomeLivepoll

[English](README.md) · **Nederlands**

Live polling voor events. De presentator maakt vragen in een webbeheeromgeving en toont ze in een presentatiemodus op de laptop of beamer. Het publiek antwoordt met de smartphone via een QR-code, een link of een 6-cijferige code.

Eén app (Node.js + React, één container) met SQLite-opslag in een Docker-volume.

![Presentatiescherm met live resultaten en de telefoon van een deelnemer](docs/screenshots/hero.png)

## Functies

**Slide-types**
- **Welkomstscherm** met QR-code, URL en deelnamecode, een live teller van het aantal deelnemers en optioneel de presentator (foto, naam en functie)
- **Meerkeuze**: grafiek als balken, kolommen, donut of taart. Optioneel meerdere antwoorden en een juist antwoord dat wordt onthuld bij het sluiten van de stemming
- **Word cloud**: 1 tot 5 woorden per deelnemer. Varianten die alleen in hoofdletters verschillen worden samengevoegd
- **Open vraag** met moderatie: de presentator kiest welke antwoorden op het scherm komen en hoe (kaartjes, uitgelicht of lijst). Deelnemers kunnen optioneel of verplicht hun naam invullen. Namen zijn per slide en live vanuit de regie te verbergen
- **Schaal**: stellingen beoordelen, met gemiddelde en verdeling
- **Tussenscherm**: titel/tekst, citaat of groot getal

Elke slide heeft:
- een afbeelding (links, rechts, boven of als achtergrond);
- een timer (automatisch of handmatig starten);
- resultaten *live*, *na de timer* of *handmatig*;
- opties om antwoorden te mogen wijzigen en resultaten op telefoons te tonen;
- notities voor de presentator.

<p align="center"><img src="docs/screenshots/phones.png" alt="Meedoen, stemmen en een open vraag beantwoorden op de telefoon" width="100%"></p>

**Presentatiemodus** (`/present/:id`):
- volledig scherm, met een werkbalk die zichzelf verbergt;
- sneltoetsen (→ ← Home End R L T Q M B F ?);
- QR-overlay, zwart scherm en zwevende emoji-reacties van het publiek;
- een live deelnemersaantal.

**Regiescherm** (`/present/:id/control`), voor een tweede scherm of tablet:
- live preview en de volgende slide;
- notities;
- timer- en stembediening;
- moderatie die het publiek niet ziet.

| Presentatiescherm | Regiescherm |
|---|---|
| ![Word cloud](docs/screenshots/present-wordcloud.png) | ![Regiescherm met moderatie](docs/screenshots/presenter-console.png) |
| ![Open antwoorden](docs/screenshots/present-open.png) | ![Schaalresultaten](docs/screenshots/present-scale.png) |

**Sessies en resultaten**
- Geef je een presentatie vaker, dan start je een nieuwe sessie. Het presentatiescherm stelt dat zelf voor als de vorige sessie meer dan 2 uur oud is.
- De resultaten van eerdere sessies blijven bewaard. De pagina *Results* toont per sessie:
  - de grafieken van elke vraag;
  - alle open antwoorden;
  - het aantal deelnemers en antwoorden, de datum en de duur.
- Exporteer één sessie of alle sessies samen als CSV, met een kolom per sessie en geanonimiseerde deelnemers (P1, P2, …).
- Sessies kun je een naam geven of verwijderen.

**Beheer**
- **Presentaties:** dupliceren, CSV-export, resultaten wissen, een nieuwe code aanmaken.
- **Thema's:** eigen thema's (kleuren, verloop, grafiekkleuren, lettertype, achtergrondafbeelding, logo) met live preview.
- **Taal:** de interface is per gebruiker Engels (standaard) of Nederlands. Elke presentatie heeft een eigen taal voor het publiek.
- **Gebruikers:** gebruikersbeheer met de rollen *beheerder* en *presentator*, plus een profielfoto en functie per presentator.
- **Huisstijl:** een eigen appnaam en logo.
- **Versie:** de gedeployde versie staat onder *Settings → General*.
- **Serverstatus:** live cijfers over CPU, geheugen en deelnemers voor beheerders, plus een ingebouwde loadtest-tool (zie [Loadtest en serverstatus](#loadtest-en-serverstatus)).

| Dashboard | Editor |
|---|---|
| ![Dashboard](docs/screenshots/dashboard.png) | ![Editor](docs/screenshots/editor.png) |
| **Resultaten per sessie** | **Thema's** |
| ![Resultaten](docs/screenshots/results.png) | ![Thema's](docs/screenshots/themes.png) |

## Snel starten

```bash
docker run -d --name awesomelivepoll -p 3000:3000 -v livepoll-data:/data \
  -e PUBLIC_URL=https://poll.example.com \
  -e ADMIN_EMAIL=jij@example.com -e ADMIN_PASSWORD='een-lang-wachtwoord' \
  jouw-dockerhub-naam/awesomelivepoll:latest
```

Open daarna http://localhost:3000/login. Zonder `ADMIN_EMAIL`/`ADMIN_PASSWORD` toont de app bij de eerste start een eenmalige **setup-code** in de logs (`docker logs awesomelivepoll`). Daarmee maak je via `/setup` het eerste beheerdersaccount aan.

Met Docker Compose: kopieer `.env.example` naar `.env`, pas het aan en start met `docker compose up -d --build`. Is poort 3000 al bezet, zet dan bijvoorbeeld `HOST_PORT=3010` in `.env`.

### Omgevingsvariabelen

| Variabele | Standaard | Uitleg |
|---|---|---|
| `PUBLIC_URL` | – | Publiek adres, bv. `https://poll.example.com`. Wordt getoond in de QR-code, op het welkomstscherm en in de deelnamebalk (in plaats van een IP-adres). Is deze gezet, dan is de instelling in de app vergrendeld |
| `DEFAULT_LANGUAGE` | `en` | Standaardtaal (`en` of `nl`) voor nieuwe gebruikers en presentaties. Aan te passen in de instellingen |
| `HOST_PORT` | `3000` | Alleen Docker Compose: poort op de host |
| `PORT` | `3000` | Poort in de container |
| `DATA_DIR` | `/data` | Database en uploads (mount dit als volume) |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` | – | Eerste beheerder. Wordt alleen gebruikt als er nog geen gebruikers zijn; het wachtwoord moet bij de eerste login gewijzigd worden |
| `TRUST_PROXY` | `loopback` | Zet op `1` achter één reverse proxy (Traefik, Nginx, Caddy), zodat rate limiting de echte IP-adressen ziet |
| `COOKIE_SECURE` | `auto` | `true` achter HTTPS (dan wordt ook HSTS gestuurd). `auto` bepaalt het per verzoek |
| `SESSION_DAYS` | `14` | Geldigheid van een inlogsessie |
| `MAX_UPLOAD_MB` | `8` | Maximale grootte van een afbeelding |

Zonder `PUBLIC_URL` kun je de publieke URL ook bij *Settings → General* instellen. Is geen van beide gezet, dan gebruikt de app het adres waarmee de presentator de app opent.

> Gebruik in productie HTTPS via een reverse proxy, met WebSocket-ondersteuning ingeschakeld (de app gebruikt Socket.IO op `/socket.io`). Zet daarbij `TRUST_PROXY=1` en `COOKIE_SECURE=true`.

## Loadtest en serverstatus

### Loadtest-tool

Het image bevat een tool die veel deelnemers simuleert. Ze doen mee met de code, beantwoorden een meerkeuzevraag, een word cloud, een open vraag en een schaal, en sturen emoji-reacties, terwijl een presentator door de slides gaat. De tool meldt de responstijden en ook de CPU, het geheugen en de event-loopvertraging van de server.

Draai de tool vanaf **een andere computer** dan de server, zodat de gesimuleerde deelnemers de server geen CPU afsnoepen:

```bash
docker run --rm -it --entrypoint node jouw-dockerhub-naam/awesomelivepoll \
  tools/loadtest.mjs --url https://poll.example.com --email jij@example.com --password 'je-wachtwoord' --participants 200
```

| Optie | Standaard | |
|---|---|---|
| `--participants` | `100` | aantal gesimuleerde deelnemers |
| `--join-rate` | `10` | deelnemers die per seconde binnenkomen |
| `--answer-time` | `8` | deelnemers antwoorden op een willekeurig moment binnen zoveel seconden |
| `--reactions` | `0.3` | deel van de deelnemers dat per slide ook een reactie stuurt |
| `--transport` | `auto` | `auto` (zoals browsers), `websocket` of `polling` |
| `--keep` | | de tijdelijke testpresentatie bewaren |

Let op:
- De tool maakt een tijdelijke presentatie *Load test* aan en verwijdert die daarna weer.
- Gebruik een beheerdersaccount, anders zie je geen servercijfers en wordt het resultaat niet opgeslagen. Het account moet al een eigen wachtwoord hebben, geen tijdelijk wachtwoord.
- De server accepteert maximaal 2000 nieuwe deelnemers per IP-adres per 10 minuten.
- Draai de test buiten events om: hij belast je server echt.

**Zo lees je de resultaten:**
- Responstijden onder ~250 ms voelen direct aan; onder ~1 s is prima voor een live poll.
- Het presentatiescherm verzamelt nieuwe antwoorden maximaal 300 ms voordat het bijwerkt, dus 300–600 ms is daar normaal.
- Een serververtraging (event loop, p99) boven ~100 ms of een CPU rond 100 % betekent dat de server aan zijn grens zit.

**Oordeel.** Elk opgeslagen resultaat krijgt een oordeel (*Goed*, *Acceptabel* of *Problemen*). Klap een resultaat open om te zien **waarom**: elk criterium met de gemeten waarde en de norm. Onder *Hoe wordt het oordeel bepaald?* op de pagina staan alle normen:

| Criterium | Goed | Acceptabel |
|---|---|---|
| Alle deelnemers konden meedoen, geen fouten | ja | – (anders Problemen) |
| Verbroken verbindingen | 0 | tot 1% van de deelnemers |
| Nieuwe slide op alle telefoons na *Volgende* (p95, servertijd) | ≤ 250 ms | ≤ 1000 ms |
| Antwoord op presentatiescherm (p95, servertijd; bevat tot 300 ms bewust bundelen) | ≤ 600 ms | ≤ 1500 ms |
| Antwoord verwerken (p95, servertijd) | ≤ 250 ms | ≤ 1000 ms |
| Serververtraging (event loop p99, piek) | ≤ 50 ms | ≤ 100 ms |
| CPU-piek (één core) | ≤ 70% | ≤ 90% |

De tool meet vóór de test de netwerk-rondreis tussen de testcomputer en de server, en het oordeel trekt die af. Het oordeel gaat dus over de server, niet over de plek vanwaar je test. De meedoentijd wordt getoond maar niet beoordeeld: die bevat het opzetten van een (beveiligde) verbinding.

**Referentieresultaten** (versie 1.4.0, server en gesimuleerde deelnemers op dezelfde machine met 4 cores, 4 vraagslides):

| Deelnemers | Nieuwe slide op alle telefoons (p95) | Antwoord ontvangen (p95) | CPU-piek (één core) | Geheugen |
|---:|---:|---:|---:|---:|
| 200 | 18 ms | 3 ms | 63 % | 121 MB |
| 500 | 28 ms | 2 ms | 55 % | 154 MB |
| 1000 | 83 ms | 2 ms | 51 % | 165 MB |

De CPU-piek valt tijdens het binnenkomen van deelnemers; tijdens de vragen blijft het rond 10–20 %. In de praktijk zijn de wifi op locatie en de reverse proxy eerder de beperkende factor dan de app.

### Serverstatus

<p align="center"><img src="docs/screenshots/server-status.webp" alt="Pagina Serverstatus tijdens een loadtest met 400 deelnemers: live grafieken van CPU, geheugen, vertraging en deelnemers, actieve presentaties en loadtestresultaten" width="900"></p>

Beheerders vinden **Serverstatus** in het hoofdmenu. De pagina ververst elke 2 seconden en toont:
- **Live cijfers**, elk met een statuslabel (*Rustig*, *Druk* of *Aan de grens*):
  - CPU, als deel van één core;
  - geheugen, vergeleken met de geheugenlimiet van de container als die is ingesteld;
  - serververtraging (event loop, p99);
  - deelnemers online en actieve presentaties;
  - versie en uptime.
- **Grafieken van de laatste 15 minuten** voor CPU, geheugen, vertraging en deelnemers. Wijs een grafiek aan (of gebruik de pijltjestoetsen) voor exacte waarden, of open *Toon als tabel*. De server verzamelt deze cijfers zelf, dus de geschiedenis is er ook als de pagina tijdens het event dicht was.
- **Actieve presentaties**, met eigenaar, huidige slide, deelnemers en of het presentatiescherm open is.
- **Loadtestresultaten**, die de loadtest-tool automatisch opslaat. Elk resultaat krijgt een oordeel en is uit te klappen voor alle responstijden en servercijfers.

Dezelfde cijfers zijn als JSON beschikbaar voor monitoringtools via `/api/admin/stats` (alleen beheerders).

## Docker Hub via GitHub Actions

De workflow `.github/workflows/docker.yml` draait de tests, de beveiligingstest, een loadtest met 50 deelnemers en `npm audit`, bouwt een multi-arch image (amd64 + arm64) en pusht naar Docker Hub:

- een push naar `main` levert de tags `latest` en `sha-xxxxxxx` op;
- een git-tag `v1.2.3` levert de tags `1.2.3` en `1.2` op. Dat versienummer staat dan ook in de app onder *Settings → General*; anders toont de app de versie uit `package.json` plus de commit;
- bij pull requests wordt alleen gebouwd, er wordt niets gepusht.

Stel in de GitHub-repository bij *Settings → Secrets and variables → Actions* het volgende in:
- het secret `DOCKERHUB_USERNAME`;
- het secret `DOCKERHUB_TOKEN`, een access token van Docker Hub met *Read & Write*;
- optioneel de variabele `DOCKERHUB_REPO`, bijvoorbeeld `gebruikersnaam/awesomelivepoll`. De standaard is `<DOCKERHUB_USERNAME>/awesomelivepoll`.

Bij elke push naar `main` wordt de beschrijving op Docker Hub bijgewerkt vanuit [`DOCKERHUB.md`](DOCKERHUB.md). Daarvoor is een token met de scope *Read, Write, Delete* nodig; met *Read & Write* wordt het image wel gepusht, maar de beschrijving niet bijgewerkt.

## Beveiliging

- **Wachtwoorden** worden gehasht met bcrypt (cost 12). Inloggen duurt even lang voor onbekende accounts, zodat niet te achterhalen is welke accounts bestaan.
- **Inlogsessies**
  - De token staat in een `HttpOnly`, `SameSite=Lax` cookie (`Secure` onder HTTPS).
  - In de database staat alleen een SHA-256-hash van de token.
  - Wachtwoorden die een beheerder instelt (nieuwe gebruikers, resets) en het wachtwoord uit `ADMIN_PASSWORD` zijn tijdelijk: de gebruiker moet bij de eerste login een eigen wachtwoord kiezen voordat de app verder bruikbaar is.
  - Een wachtwoordwijziging of -reset beëindigt alle sessies. Open presentatorverbindingen worden verbroken zodra de sessie of toegang vervalt.
- **CSRF-bescherming**
  - Elke muterende API-call vereist een custom header, en de `Origin` wordt gecontroleerd.
  - Socket.IO-verbindingen moeten van dezelfde origin komen; dat voorkomt cross-site WebSocket hijacking.
- **Autorisatie** wordt voor elk endpoint en elk realtime-event op de server afgedwongen. Presentatoren zien alleen hun eigen presentaties, en beheerfuncties zijn alleen voor beheerders.
- **Rate limiting** geldt voor:
  - inloggen, de setup en het invoeren van codes. Alleen mislukte pogingen tellen mee, omdat veel deelnemers vaak één wifi-IP delen;
  - het aantal nieuwe deelnemers per IP-adres;
  - antwoorden en reacties per deelnemer, ook over meerdere verbindingen.
- **Headers:** een strikte Content-Security-Policy (geen inline scripts), `frame-ancestors 'none'`, `nosniff`, een `Referrer-Policy` en een `Permissions-Policy`.
- **Invoervalidatie:** alle invoer wordt aan de serverkant gevalideerd met zod. Afbeeldingen mogen alleen naar eigen uploads verwijzen.
- **Uploads**
  - Het bestandstype wordt bepaald aan de hand van de inhoud (PNG/JPG/GIF/WebP; SVG wordt geweigerd).
  - Bestanden krijgen een willekeurige naam en worden geserveerd met een sandbox-CSP.
  - Onbekende paden geven een 404.
- **Privacy:** deelnemers zijn anoniem. Ze krijgen per presentatie een willekeurig token-cookie, en er worden geen persoonsgegevens opgeslagen tenzij een vraag om een naam vraagt. De server bewaakt één antwoord per deelnemer per vraag.
- **Overig:** de CSV-export is beschermd tegen formule-injectie, en de container draait als non-root gebruiker.

De beveiligingstest (`npm run test:security`) controleert 52 scenario's: authenticatie, CSRF, IDOR tussen presentatoren, uploads, path traversal, XSS, realtime-autorisatie en brute-force-limieten. `npm audit` meldt geen bekende kwetsbaarheden.

## Ontwikkelen

```bash
npm install
ADMIN_EMAIL=admin@example.com ADMIN_PASSWORD=ontwikkelen123 npm run dev
# app: http://localhost:5173 (Vite, proxy naar de API op :3000)
npm test                # unittests
npm run build           # productiebuild naar dist/
npm run test:security   # beveiligingstest tegen een tijdelijke server (na de build)
npm run test:load       # loadtest tegen een tijdelijke server (voeg bijv. -- --participants 500 toe)
```

Structuur:
```
server/        Express API, Socket.IO (realtime.js), SQLite (db.js), validatie (model.js), sessies (sessions.js)
shared/        Thema's en slide-definities, gedeeld door server en client
src/pages/     Join, deelnemer, login, dashboard, editor, resultaten, instellingen, presenteren, regie
src/components/stage/  Het 1600×900 presentatiecanvas, grafieken, word cloud
```
