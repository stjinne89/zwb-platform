# Livestreams via YouTube

Vraag van de eigenaar (2026-11-18): Zwift-races streamen via YouTube, en dat
simpel kunnen doen vanuit de app. Het volledige voorstel, met de afwegingen per
apparaat, staat in het Claude-document "Voorstel: Zwift-races live op YouTube
via de ZWB-app" van de eigenaar. Dit bestand houdt de conclusie, de besluiten en
de inrichting bij.

## Conclusie

Het beeld kan niet uit de app komen. Een browser kan Zwift niet opnemen en niet
naar YouTube streamen. Dat doet het apparaat waarop Zwift draait: OBS Studio op
een Windows-pc of Mac, of een screencast-app (bijvoorbeeld Larix Screencaster)
op een iPad of iPhone. De app doet de rest: een uitzending per race aanmaken
met titel, starttijd en beschrijving, en de stream afspelen bij de race. Er
loopt geen video over Netlify of Supabase.

Per kanaal maakt de app één vaste stream aan ("Zwift-races (via de clubapp)").
De streamsleutel daarvan blijft gelijk, ook als een lid opnieuw koppelt; OBS
hoeft dus maar één keer ingesteld. Per race maakt de app een uitzending met
auto-start en auto-stop: YouTube gaat live zodra er beeld binnenkomt en stopt
als het beeld stopt.

## Besluiten van de eigenaar (2026-11-18)

| Vraag | Besluit |
| --- | --- |
| Kanaal | Elk lid streamt op het eigen kanaal en koppelt dat aan de app |
| Apparaten | Windows-pc, Mac, iPad en iPhone; Apple TV en Android niet (er rijdt voor zover bekend geen lid op Android) |
| Zichtbaarheid | Standaard openbaar |
| Pushmelding | Ja, voor wie de melding aan heeft (fase 2) |
| Microfoon | Ja |
| Insluiten | De stream speelt af in de app |
| Wie mag klaarzetten | Een gekoppeld lid, alleen bij races waarvoor het ingeschreven of opgesteld is |
| Helper in fase 3 | Voor Windows en Mac |
| Fases | Alle fases nu |

## Fasering

0. **Proef zonder bouwen** (eigenaar): OBS met de sleutel uit YouTube Studio,
   proefstream op privé. Toetst beeld, upload en framerate van Zwift, ook op een
   iPad met een screencast-app.
1. **Uitzending vanuit de app** (gebouwd 2026-11-18): YouTube koppelen per lid,
   Stream klaarzetten op de race, speler op de racepagina en naast de live
   ZRL-stand, hulp en privacytekst. Google-verificatie aanvragen.
2. **Pushmelding, overlay en terugkijken** (gebouwd 2026-11-18): live-status
   via `videos.list` met de API-sleutel (cron `POST /api/youtube/status`, elke
   2 minuten, alleen rond een race met een geplande stream), melding Liverace
   (één per race), tegel Nu live op het dashboard, een rode stip in de speler,
   en de ZRL-overlay als browserbron voor OBS (`/live/zrl/<id>/overlay`).
   Sinds 0341 per stream (`/live/stream/<id>/overlay`): clublogo, sponsors
   en bij ZRL de stand, die met een schakelaar aan en uit gaat; de oude link
   blijft werken.
3. **Starten vanaf de telefoon** (gebouwd 2026-11-18): de stream-hulp
   (`stream-hulp/`, Windows en Mac) zet OBS via obs-websocket (`StartStream`,
   `StopStream`) aan of uit als het lid op de race op OBS starten of stoppen
   tikt. De opdracht gaat ondertekend over een eigen Supabase Realtime-kanaal;
   de hulp meldt de stand terug op `POST /api/youtube/hulp`. Zie
   `stream-hulp/README.md`. Op een iPad kan het niet: iOS laat alleen de
   gebruiker zelf een schermuitzending starten.
   Sinds 2026-12-07 (0386) kan de hulp OBS ook vanzelf starten op de geplande
   tijd, met een schakelaar per stream (standaard uit). Idee van een lid, dat
   het als OBS-script had gemaakt; zie `PLAN.md`, "Gebouwd — OBS vanzelf
   starten en Engelse thumbnails en overlays".

Wat de kijker ziet (thumbnail, overlay, beschrijving op YouTube) is sinds
2026-12-07 Engels, op vraag uit de community; de app zelf blijft Nederlands.

## Google Cloud inrichten

In het Google Cloud-project waar nu de `YOUTUBE_API_KEY` in zit
(console.cloud.google.com; dat is "zwb omnium"). Stap 1 tot en met 7 zijn op
2026-11-18 gedaan, met status Testing; zie `PLAN.md`.

1. **YouTube Data API v3** staat al aan voor de kanaalsync van Media.
2. **Google Auth Platform → Branding**: appnaam, ondersteuningsadres, logo,
   startpagina en de link naar `/privacy` op het eigen domein; het domein als
   geautoriseerd domein.
3. **Audience**: type External, publicatiestatus Testing. Zet bij
   testgebruikers het Google-adres van elk lid dat in de proef koppelt (hooguit
   100).
4. **Data access**: voeg de scope `https://www.googleapis.com/auth/youtube` toe.
5. **Clients → Create client**: type Webapplicatie. Geautoriseerde
   redirect-URI's: `<NEXT_PUBLIC_SITE_URL>/api/youtube/callback`, en voor lokaal
   `http://localhost:3000/api/youtube/callback`.
6. Zet client-ID en -secret op Netlify als `YOUTUBE_OAUTH_CLIENT_ID` en
   `YOUTUBE_OAUTH_CLIENT_SECRET`. Zonder die twee blijft alles verborgen.
7. Voor fase 2: kies een willekeurig geheim als `YOUTUBE_STATUS_SECRET` op
   Netlify en maak op cron-job.org een job `POST /api/youtube/status` met
   `Authorization: Bearer <geheim>`, elke 2 minuten. Mag beperkt tot de uren
   waarin er geraced wordt. Hij gebruikt de bestaande `YOUTUBE_API_KEY`.

**Zolang de status Testing is, vervalt een koppeling na 7 dagen.** De app ziet
dat (`needs_reconnect`) en vraagt het lid opnieuw te koppelen; de sleutel blijft
gelijk. Blijvend werkt het pas na Googles verificatie: in Audience op
**Publish app**, daarna de verificatie voor een gevoelige scope (uitleg per
scope, een demovideo van het koppelen en klaarzetten, en de privacyverklaring
die het gebruik van de YouTube API Services noemt; die zin staat op
`/privacy#livestream`). Dat kan weken duren.

## Wat niet zeker is

- **Realtime voor de stream-hulp.** De hulp luistert op een openbaar Realtime-
  kanaal met een lange, willekeurige naam; de opdrachten zijn ondertekend, dus
  wie de naam kent, kan niets laten doen. Dat vraagt dat openbare kanalen in
  Supabase (Realtime, Settings) zijn toegestaan; op het ZWB-project staat
  "Allow public access to channels" aan (nagekeken 2026-11-18). De
  broadcast-aanroep (`/realtime/v1/api/broadcast`) is niet tegen Supabase
  getest.

- **Privé-vergrendeling.** Uploads via `videos.insert` vanuit een niet-geaudit
  API-project van na 28 juli 2020 zet YouTube op privé. Of dat ook voor
  `liveBroadcasts.insert` geldt, is niet gevonden. De eerste echte stream wijst
  het uit; anders een audit aanvragen.
- **Insluiten.** Oudere berichten noemen monetisatie als eis voor het insluiten
  van livestreams, nieuwere niet. Geen officiële bron gevonden. Lukt het niet,
  dan staat onder de speler de link Op YouTube.
- **Quota.** Ongeveer 50 eenheden per `insert` en `bind`, 1 per `list`, tegen
  10.000 per dag voor het hele project. De statuscron kost 1 eenheid per run
  met open streams: bij elke 2 minuten rond één raceavond ongeveer 135. Niet nagelezen in Googles
  quotacalculator (de Google-documentatie was vanuit de bouwomgeving niet
  bereikbaar).
- **Netlify.** De statuscron draait een functie per run; zonder open stream is
  dat één databasequery. Op cron-job.org staat hij sinds 2026-11-18 op
  `*/2 18-21 * * 2-4` (di, wo en do, 18:00 tot 22:00), ongeveer 360 runs per
  week in plaats van ruim 700 per dag. Een race buiten die uren krijgt geen
  live-status en geen pushmelding; verruim dan de job.
- **Live-status.** Of `liveBroadcastContent` direct op `live` springt zodra
  auto-start de uitzending start, en of een video met privé-vergrendeling
  inderdaad niet in `videos.list` terugkomt (dan telt hij als `weg`), is niet
  tegen YouTube getest.
- **Starttijd.** De uitzending staat tien minuten voor de start gepland, en
  minstens twee minuten na het klaarzetten. Of YouTube een geplande tijd vlak
  na nu altijd accepteert, is niet getest.
