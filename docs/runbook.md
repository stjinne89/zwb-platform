# ZWB Platform — Ops Runbook

Onderhoudsgids voor het draaiende platform: welke geautomatiseerde jobs er
lopen, welke credentials verlopen, en wat te doen als een integratie stilvalt.
Bedoeld zodat het platform niet afhankelijk is van tribal knowledge van één
persoon.

> Zie ook: `AGENTS.md` (werkwijze), `PLAN.md` (status/roadmap),
> `docs/security-review.md` (securityreview).

---

## 1. Hosting & deploy

- **Host**: Netlify (auto-deploy bij elke push naar `main`, build `npm run build`).
- **DB/Auth/Storage**: Supabase (Postgres + RLS).
- **Netlify-credits zijn beperkt** → lokaal werken is default; push/deploy alleen
  op expliciet verzoek (zie `AGENTS.md`).
- **Env-variabelen** staan in Netlify (Site settings → Environment), met
  placeholders in `.env.local.example`. Nooit echte secrets in de repo.

---

## 2. Cron-inventaris

**Alles draait op cron-job.org** (sinds 2026-09-08). Elke job is een POST naar
een beveiligde API-route met header `Authorization: Bearer <SECRET>`, tijdzone
**Europe/Amsterdam**.

De geplande functies in `netlify/functions/` zijn op 2026-10-01 verwijderd: ze
bleken toch af te gaan en draaiden daardoor dubbel met cron-job.org (sectie 8).
Voeg er geen nieuwe toe; zet een nieuwe job op cron-job.org.

| Job | Type | Schema | Endpoint | Secret-env |
|---|---|---|---|---|
| Live-data opruimen | cron-job.org | elke 15 min | `POST /api/live/cleanup` | `LIVE_CLEANUP_SECRET` |
| Integratie-health-check | cron-job.org | elk uur | `POST /api/health/integrations` | `HEALTHCHECK_SECRET` |
| Strava-reconcile | cron-job.org | **elk uur**, met `?limit=3` | `POST /api/strava/sync?limit=3` | `STRAVA_SYNC_SECRET` |
| ↳ ritten komen sinds de webhooks realtime binnen; deze run kijkt alleen het venster van 30 dagen na op hernoemingen en op Strava verwijderde ritten | | | | |
| ↳ **elk uur is niet hetzelfde als vaak syncen.** `STRAVA_RECONCILE_MIN_AGE_HOURS` (20) slaat elk lid over dat binnen 20 uur al aan de beurt was, dus iedereen wordt hooguit 1x per dag opgehaald. De frequentie bepaalt alleen hoeveel leden er per dag doorheen komen | | | | |
| ↳ `?limit=3` omdat de route per lid Strava-calls doet; 20 leden in één verzoek loopt tegen de timeout van de cron-dienst (en tegen die van Netlify). Verhoog `limit` pas als de duur in de job-historie ruim onder je timeout blijft | | | | |
| ↳ het zware nawerk (col-detector, ZWBlokken, milestones, segmenten) staat hier **uit**: dat hoort sinds de webhooks bij het webhook-pad, per binnengekomen rit. Met `?full=1` zet je het aan voor een eenmalige inhaalslag — reken dan op minuten en veel Strava-calls, dus alleen handmatig | | | | |
| ↳ zet ook de ZWBeter Worden-samenvatting in de Strava-beschrijving van net gereden ritten (zie sectie 3) | | | | |
| Strava-webhookverwerking | cron-job.org | elke 5 min | `POST /api/strava/webhook/process` | `STRAVA_SYNC_SECRET` |
| ↳ de segment-inhaalslag en de ZWB KOM-stap draaiden hier tot 2026-10-01 mee. Ze zijn met de segmentverkenner verwijderd (migratie 0212); `?segmentBackfill=0` en `?segmentKoms=0` in de job-URL doen niets meer. Zie [prestatie-onderzoek](prestatie-onderzoek-2026-09-30.md) | | | | |
| ↳ is de wachtrij leeg, dan haalt dezelfde run hooguit drie pagina's (elk 100 activiteiten; sinds 2026-09-15 avond, daarvoor één) oude Strava-historie op, zolang er per pagina nog 3,5 s over is, van vóór de vijfjaarsgrens, per lid tot Strava niets ouder heeft (migratie 0164, cursor `strava_connections.history_before`, klaar = `history_complete_at`). Zelfde budgetgrens (50% kwartier, 60% dag). Voortgang als `historyBackfill` in het antwoord (`stopped: "page"` = er is gewerkt, `"done"` = iedereen compleet, `"no_migration"` = 0164 ontbreekt). De segmentdetails van die oude ritten volgen via de segmentstap. Opnieuw voor iedereen: `update strava_connections set history_before = null, history_complete_at = null`. Uitzetten zonder deploy: `?historyBackfill=0` | | | | |
| Strava-koppelingen opruimen | cron-job.org | dagelijks 05:40 | `POST /api/strava/lifecycle` | `STRAVA_SYNC_SECRET` |
| Event-reminders (24u/2u) | cron-job.org | elke 15 min | `POST /api/events/reminders` | `EVENT_REMINDER_SECRET` |
| ↳ stuurt ook de SRC-herinneringen (migratie 0203): om 20:00 Nederlandse tijd op de avond voordat de inschrijving bij MyWhoosh sluit, aan wie deze maand meedoet en niet "niet" zei; en tien minuten voor het weigh-in-venster, aan wie ja of misschien zei en in een categorie met weigh-in rijdt. Eén keer per lid, via `event_reminder_sends`. Een fout daar staat als `src.error` in het antwoord en houdt de gewone herinneringen niet tegen | | | | |
| Event-scan (Zwift/MyWhoosh), vier jobs | cron-job.org | dagelijks 04:20, 04:25, 04:30, 04:35 | `POST /api/events/scan?step=follow`, `?step=scan`, `?step=feed`, `?step=omnium` | `EVENT_SCAN_SECRET` |
| ↳ Leden volgen, publieke ZWB-events scannen, de member-feed (events waar ZWB'ers op ingeschreven staan) en de startlijsten van omnium-edities van de komende week. Los, omdat alles samen op 2026-10-21 langer duurde dan de 30 s die cron-job.org wacht; de feedstap stopt zelf na 20 s en meldt hoeveel events hij oversloeg. Zonder `step` loopt alles in één keer. De job ontbrak tussen ~2026-09-26 en 2026-10-21 op cron-job.org; de sleutel is op 2026-10-21 vervangen (de oude was in Netlify niet meer in te zien) | | | | |
| Zwift-eventspiegel (op cron-job.org: **Zwift Events matcher**) | cron-job.org | **elk uur** | `POST /api/zwift/events/sync` | `ZWIFT_EVENT_SYNC_SECRET` |
| ↳ spiegelt de Zwift-kalender naar `zwift_events`; dat voedt de eventvoorstellen bij een geplande training. Staat los van de event-scan hierboven: die kiest ZWB-relevante events uit om te publiceren, deze bewaart álles kort en publiceert niets. Elk uur omdat de publieke endpoint per venster maximaal 200 rijen geeft en één run binnen `ZWIFT_EVENT_SYNC_BUDGET_MS` (7 s) maar een deel van de horizon haalt; wat niet past doet de volgende run. Afgelopen events worden elke run opgeruimd (een dag marge) | | | | |
| ↳ Dezelfde run koppelt ZRL-teamraces van de komende week zonder Zwift-event aan het event van hun divisie (`zrlLinks` in het antwoord; sinds 2026-10-10, divisie uit `/beheer/zrl/teams`) | | | | |
| ↳ Dezelfde run zet aankomende events van de ZWB-club op Zwift (zoals de terugkerende Monday Ride) op de kalender, met de velden van een Zwift-link en de ingeschreven leden (`clubEvents` in het antwoord; sinds 2026-10-20). Maker is wie het laatst een concept publiceerde. Al gepubliceerde, genegeerde en van de kalender verwijderde events publiceert hij niet opnieuw; `removed` telt die laatste. Van al gepubliceerde komende events haalt hij wel het parcours opnieuw bij Zwift op en werkt route, wereld, ronden, afstand en hoogtemeters bij als Zwift veranderde (`clubEvents.parcours`; sinds 2026-11-30, migratie 0379) | | | | |
| ↳ Dezelfde run zet ZRL-teamevents van de komende drie dagen op de route van hun eigen subgroep (`zrlRoutes` in het antwoord; sinds 2026-10-06, A/B rijden soms een andere route dan C/D) | | | | |
| ↳ Dezelfde run haalt de racepasses van de komende acht dagen van de racekalender op zwbcycling.nl (`zrlRacepasses` in het antwoord; migratie 0353). Hooguit 6 s; een fout breekt de sync niet en staat op `/beheer/zrl` | | | | |
| ↳ **Gemeten 2026-09-21:** Zwift negeert `eventStartsAfter`/`eventStartsBefore`, dus `ZWIFT_EVENT_HORIZON_DAYS` doet niets en het antwoord meldt `windowsIgnored: true`. De kale upcoming-lijst geeft 200 events over **~11 uur** (≈18 per uur) — genoeg voor de training van vandaag en vanavond, niet voor morgen. De sync merkt dit zelf op het tweede venster en stopt daar, dus het kost 2 calls per run. Hercontroleer met **Test eventvenster** als Zwift iets wijzigt | | | | |
| ZRL-uitslag bevriezen | cron-job.org | elke 15 min | `POST /api/zrl/freeze` | `ZRL_FREEZE_SECRET` |
| ↳ schrijft de plaats van ons team weg voor de raceweekpagina (tabel `zrl_team_results`, migratie 0188), vanaf 90 minuten na de start en tot een dag erna, alleen als Zwift de uitslag en álle segmenten zonder fout gaf en elke passage minstens 90% van de finishers heeft. Eén teamevent per keer, binnen 18 s; de rest volgt de volgende run. Het antwoord noemt per event `bevroren` of de reden waarom niet. Een uitslag die een ploegleider eerder met "Uitslag vastzetten" zette, rekent deze job na de 90 minuten nog één keer na | | | | |
| ↳ sinds 2026-11-09 ook de andere Zwift-races uit de kalender (type `zwift` en `ladder`, geen groepsrit) zonder bewaarde uitslag: die bewaart hij één keer in `zrl_race_snapshots` (`freezeCalendarRace`), zodat de race in "Jouw races" staat bij wie meereed. Status per event: `bewaard`, `nog niet compleet` of `fout`. FRR-tijdsloten niet | | | | |
| WTRL-import | eigen pc van de teambeheerder | met de hand, `npm run wtrl` | `POST /api/zrl/wtrl-import` | `WTRL_IMPORT_SECRET` |
| ↳ het script haalt met de eigen WTRL-sessie (`WTRL_SID` in `.env.local`) My Teams, de teamgegevens en de uitslagen van de ronde op en stuurt ze door; het platform roept WTRL zelf niet aan. Vervangt de My Teams-plak, zet de racepass uit WTRL (de clubsite vult aan) en deelt tegenstanders in de live stand in (migratie 0361). Bij "sessie verlopen": inloggen op wtrl.racing en de nieuwe `wtrl_sid` in `.env.local` zetten | | | | |
| FRR-tours bijhouden | cron-job.org | elke 3 uur | `POST /api/frr/sync` | `FRR_SYNC_SECRET` |
| ↳ voor tours op /beheer/frr-kalender, van twee dagen voor tot twee dagen na de tour (migratie 0195): leest de tijdsloten opnieuw uit de Zwift-tag, haalt de inschrijvers op van slots die binnen 36 uur starten (Zwift-serviceaccount nodig) en zet ingeschreven leden op "ja". Vanaf twee uur na het eerste slot haalt hij hooguit eens per drie uur het klassement van flammerougeracing.com op. Zonder GC-code op de tour meldt `gc_error` welke codes in de tabel staan | | | | |
| SRC-kalender bijhouden | cron-job.org | elk uur | `POST /api/src/sync` | `SRC_SYNC_SECRET` |
| ↳ zet de Sunday Race Club van MyWhoosh in de kalender (migratie 0200): per zondag een hoofdevent met de heren- en damesrace eronder, uit de openbare feed `event.mywhoosh.com/whoosh/events`. Die loopt maar een week vooruit, dus elke run vult de nieuwe zondag aan en werkt starttijden, deadline en weigh-in bij; er wordt nooit iets verwijderd. Weigert zolang niemand op `/beheer/src` één keer Nu verversen heeft gedaan (die beheerder is de maker van de events). Fout staat in `src_sync_state.sync_error` en op de beheerpagina. Zet ook alle zondagen van deze en volgende maand klaar (migratie 0201) | | | | |
| ↳ haalt daarna de uitslagen op (migratie 0202): per race vanaf twee uur na de start, tot MyWhoosh hem officieel noemt, hooguit eens per drie uur en twee weken lang. Zoekt de race in `…/public/src-events-list` (twee per pagina, hooguit 15 pagina's) en haalt `getEventResults`. Budget 18 s per run; wat niet past, telt als `pending` en komt de volgende run. Fout per race in `src_races.results_error`; Nu verversen op `/beheer/src` haalt meteen op, ook binnen de drie uur | | | | |
| Ritten via intervals.icu | cron-job.org | **elk uur** | `POST /api/intervals/rides/sync?limit=5` | `INTERVALS_RIDES_SYNC_SECRET` |
| ↳ voor leden met een intervals.icu-koppeling en **zonder** actieve Strava-koppeling (migratie 0198, `lib/intervals/ride-sync.ts`). Per run hooguit `limit` leden, wie het langst niet aan de beurt was eerst; een nieuw lid begint pas als de run nog geen 8 s bezig is. De eerste run per lid haalt een jaar op, daarna 30 dagen. Alleen nieuwe of gewijzigde ritten worden geschreven en krijgen nawerk (badges, cols, ZWBlokken, naleving); per lid hooguit 5 GPS-sporen per run. Het antwoord telt `stored`, `removed`, `duplicates` en `errors`; de fout per lid staat in `intervals_connections.last_ride_sync_error`. Health-bron `intervals_rides` wordt rood na 3 uur zonder run | | | | |
| ↳ sinds 2026-11-23 (`lib/teams/power-refresh.ts`) ververst dezelfde run met de tijd die over is de powerprofielen van **alle** gekoppelde leden: hooguit 4 per run, een nieuw profiel alleen in de eerste 15 s. Aan de beurt: nooit opgehaald, een fietsrit na het ophalen, een fout na 3 uur, en verder iedereen na 20 uur. Het antwoord telt dat onder `powerProfiles` (`due`, `synced`, `failed`) | | | | |
| ZWBriljant | cron-job.org | **elk uur** | `POST /api/briljant/weekly?limit=3` | `BRILJANT_WEEKLY_SECRET` |
| ↳ per lid met een rij in `zwbriljant_preferences` (migratie 0265, `lib/briljant/server.ts`; die rij komt er bij het eerste openen van `/zwbeter-worden/briljant`): ververst powerprofiel (ouder dan 6 dagen) en ZRS, maakt bij het eerste gebruik een terugblik van twaalf maanden uit intervals.icu en legt de snapshot van deze week vast. Wie deze week al een snapshot heeft, slaat de run over; een nieuw lid begint pas als de run nog geen 15 s bezig is. Het antwoord telt `due`, `processed` en `errors` | | | | |
| ↳ met de tijd die na het verversen over is (tot 24 s) zoekt dezelfde run de ZRS van vroeger op voor de terugblik; zie de rij hieronder. Het antwoord telt dat als `zrsMonths` | | | | |
| ZWBriljant: ZRS van vroeger | cron-job.org | **elk uur, op het halve uur** | `POST /api/briljant/zrs-history` | `BRILJANT_WEEKLY_SECRET` |
| ↳ sinds 2026-10-23 (migratie 0271, `lib/briljant/zrs-history.ts`): leest per lid de activiteitenlijst van Zwift (per 20, nieuw naar oud) en bewaart de races in `zwift_race_scores`, met een cursor in `zwift_race_score_sync`, zodat elke run verder gaat waar de vorige stopte. Per terugblikmaand zoekt hij tot vier races op (detail plus uitslag, `scoreHistory`) en zet het niveau van die ZRS in de terugblik; zonder score blijft de actuele ZRS staan (`provenance.racen = "geen"`). Eerst leden met een maand zonder beslissing, dan wie het langst niet aan de beurt was. Budget 22 s. Het antwoord telt `riders` en `months`; `stopped: true` betekent een 429/5xx bij Zwift of een ontbrekende tabel, de volgende run gaat verder. Op het halve uur zodat hij niet samenvalt met de run van `/api/briljant/weekly` | | | | |
| ↳ sinds 2026-11-09 (migratie 0317, `lib/racen/zwift-races.ts`) eerst, tot 12 s, de races per lid voor ZWBeter racen: per lid met een Zwift-ID (wie het langst wacht eerst, hooguit eens per 3 uur) nieuwe activiteiten bovenaan, de lijst tot 120 dagen terug, en per race daarin het Zwift-event uit het activiteitdetail (`zwift_event_id`, `event_name`). Zelfde cursor als de ZRS-historie, daarom in deze run en niet in een eigen cron. Het antwoord telt dat onder `races` (`riders`, `events`, `stopped`); gaf Zwift daar een 429, dan slaat de run de ZRS over | | | | |
| App-updates | cron-job.org | **elk uur**, op minuut 10 | `POST /api/app-updates/weekly` | `APP_UPDATES_SECRET` |
| ↳ maakt de wekelijkse app-update vanzelf uit PLAN.md (migratie 0294, `lib/app-updates/auto.ts`). Doet pas iets vanaf donderdag 14:00 tot en met zondag, en alleen als die week nog geen update heeft. Eerste aanroep start een Claude-opdracht (`ai_jobs`, soort `app_updates`), een volgende zet de update neer met publish_at donderdag 17:00. Het antwoord noemt de stap (`te_vroeg`, `bestaat`, `geen_rondes`, `gestart`, `bezig`, `geplaatst`, `niets_voor_leden`, `mislukt`); na drie mislukte opdrachten in een week stopt hij. Een update die het bestuur zelf aanpaste op `/beheer/app-updates` blijft staan | | | | |
| Training-adaptaties (drafts) | cron-job.org | **elk uur** (sinds 2026-09-13) | `POST /api/training/adaptations/daily` | `TRAINING_ADAPTATION_SECRET` |
| ↳ herziet ook het schema van leden met een openstaand verzoek in `training_replan_requests` | | | | |
| ↳ de AI-generaties draaien **in de achtergrond**: een run zet er hooguit `TRAINING_ADAPTATION_MAX_STARTS` (3) uit en haalt in een volgende run op wat klaar is. De frequentie is de **doorloopsnelheid**, niet hoe vaak een lid aan de beurt komt — een schema krijgt hooguit één voorstel per dag (dagcheck op `training_ai_generations`), met een noodrem van `TRAINING_ADAPTATION_MAX_PER_DAY` (25) dagvoorstellen over alle leden samen | | | | |
| ↳ de run heeft een wall-clock budget van 8 s, waarvan het ophalen hoogstens 60% mag kosten. Die reservering is er zodat een rij wachtende generaties niet elke run het hele budget opeet en er niets nieuws meer gestart wordt | | | | |
| ↳ één afronding (poll bij OpenAI + schema opbouwen) kost al seconden, dus reken op 1 à 2 per run. Elke 15 min geeft ~96 runs per dag; heb je meer actieve schema's dan daar doorheen komen, verlaag dan niets maar kijk eerst of de achterstand écht oploopt | | | | |
| ↳ maakt daarnaast AI-generaties af die zijn blijven hangen doordat niemand ze ophaalde (max. 10 per run); zonder deze stap bleef een kwart van alle generaties onafgemaakt | | | | |
| Team-resultaten sync | cron-job.org | naar wens | `POST /api/team-results/sync` | `TEAM_RESULTS_SYNC_SECRET` |
| ↳ ook de Club Ladder: wedstrijden als event, met de ladder-sessie (`lib/club-ladder/session.ts`) de aanmeldingen van beide ploegen en hun laatste acht gereden wedstrijden (voor de matchup). Zonder geldige sessie blijft dat deel leeg | | | | |
| ZwiftRacing: 90-dagenvermogen, vELO1 en verwachtingen | cron-job.org | elke 30 minuten | `POST /api/zwiftracing/sync` | `BRILJANT_WEEKLY_SECRET` (gedeeld met de ZWBriljant-jobs) |
| ↳ leest per renner de rennerpagina en de vermogenspagina van zwiftracing.app (`lib/zwiftracing/rider-sync.ts`; per duur de hoogste, `noCurve` telt wie geen bruikbare curve had) voor de aanmeldingen, de eigen ploeg en de recente renners van de tegenstander van ladderwedstrijden in de komende 8 dagen (na 20 uur opnieuw), daarna de renners die de afgelopen twee dagen in een racebriefje stonden (`zrs_fetched_at`, hooguit 400), daarna de renners in `zwift_legacy_velo` die een week niet zijn bijgewerkt. Zet `zwift_rider_metrics.power_wkg` en `phenotype`, en `zwift_legacy_velo`. Vóór de rennerpagina's haalt elke run hooguit twee uitslagpagina's (`/events/<id>`) van bewaarde races op (`zwiftracing/race-expectations.ts`, 0326): per race één keer, een nog niet definitieve uitslag na zes uur opnieuw, na drie dagen niet meer; `expectations` in het antwoord telt ze. Zonder 0326 slaat de run dat stil over. Eén pagina per seconde, hooguit 20 s per run; `remaining` zegt hoeveel er nog wachten. `stopped` met een status, "pagina niet herkend" of "eventpagina niet herkend" betekent dat zwiftracing.app ons weert of van opbouw veranderde: dan `rider-page.ts` of `tsr-data.ts`/`event-page.ts` nakijken. Vervangt de geplande Chrome-taak `ladder-vermogen-zwiftracing` op de pc van de eigenaar, die sinds 2026-11-11 uit staat | | | | |
| ↳ sinds 2026-11-25 (migratie 0372, `lib/club-ladder/zmap-sync.ts`) eerst, hooguit 5 s, de zMAP van de Club Ladder: per renner in de Ladderpuzzel de profielpagina `/profile/<Zwift-ID>` met de ladder-sessie uit beheer, wie langer dan 20 uur geleden is opgehaald, de oudste eerst. Zet `ladder_rider_zmap` (Spread Value en live). Het antwoord telt dat onder `ladderZmap` (`due`, `fetched`, `withZmap`, `remaining`); `stopped` met "profielpagina niet herkend" betekent dat de ladder van opbouw veranderde: dan `lib/club-ladder/profile-zmap.ts` nakijken. Zonder geldige sessie staat de sessiefout in `stopped` en loopt de ZwiftRacing-run gewoon door | | | | |
| Livestreams: live-status | cron-job.org | elke 2 minuten (mag alleen 's avonds en in het weekend, als er dan geraced wordt) | `POST /api/youtube/status` | `YOUTUBE_STATUS_SECRET` |
| ↳ sinds 2026-11-18 (migratie 0339, `lib/youtube-live/status-run.ts`): kijkt voor streams bij races van een half uur voor tot vier uur na de geplande start met één `videos.list` (API-sleutel `YOUTUBE_API_KEY`, 1 eenheid per 50 video's) of ze live zijn, en zet `event_streams.status` op `live`, `afgelopen` of `weg` (YouTube kent de video niet of hij is privé). Gaat de eerste stream van een race live, dan één pushbericht Liverace (`on_race_stream_live`). Zonder open stream: één databasequery en klaar. Het antwoord telt `open`, `checked`, `changed` en `notified` | | | | |
| Instagram ophalen | cron-job.org | elk uur | `POST /api/instagram/sync` | `INSTAGRAM_SYNC_SECRET` |
| ↳ haalt de laatste 12 posts en de live stories van @zwb_cycling naar `media_items` (`lib/instagram-sync.ts`). Ook openbare posts waarin de club op de foto is getagd (`source = 'instagram_tag'`, titel = `@naam`); daarvoor moet de token het recht `instagram_business_manage_comments` hebben, anders staat de weigering in `tagError`. Een getagde post die op `/media` is verwijderd, blijft als `instagram_tag_hidden` staan zodat hij niet terugkomt. Stories bestaan bij Instagram 24 uur; de run verwijdert wat ouder is of niet meer live staat, en ververst de verlopende afbeeldingslinks van de posts. Het antwoord telt `stories` en `storiesRemoved`; `storyError` is de melding van Meta als alleen de stories mislukten. Weigert tot iemand op `/media` één keer Instagram ophalen heeft gedaan (die beheerder wordt de maker van de items). Verlopen token: sectie 3 | | | | |
| Achievements finalize | cron-job.org | naar wens | `POST /api/achievements/finalize` | `ACHIEVEMENTS_SYNC_SECRET` |
| ↳ legt de weekbadges vast en herrekent daarbij de laatste 8 afgesloten weken; een eerdere winnaar van zo'n week die het niet meer is, verliest de badge. `?weeks=all` herrekent de hele historie (eenmalig na 2026-10-18, zie `docs/dubbele-ritten-2026-10-18.md`) | | | | |
| Meetcheck | cron-job.org | dagelijks 06:10 | `POST /api/meetcheck/daily` | `MEETCHECK_SECRET` |
| ↳ sinds 2026-12-02 (migratie 0381, `lib/meetcheck/`): rekent voor elk goedgekeurd lid (zonder test- en demoprofielen) uit Strava-ritten met meter van zes maanden, de FTP-historie en de ZRL-uitslagen (`meetcheck_race_rows`) of een meting opvalt, werkt `meetcheck_signals` bij, zet bij een nieuw signaal één pop-up (`integration_notices`, soort `meetcheck`) en verwijdert signalen die 60 dagen niet meer opvielen. Eén run voor alle leden; het antwoord telt alleen aantallen (`members`, `found`, `inserted`, `updated`, `notices`, `removed`, `byKind`). Nog in te richten: de variabele in Netlify zetten, opnieuw deployen en de job aanmaken | | | | |
| ZWBlokken-backfill | Handmatig | eenmalig na uitrol | `POST /api/zwblokken/backfill` | `STRAVA_SYNC_SECRET` |
| ↳ regio's op bestaande blokken (na migratie 0112 én na elke nieuwe `regions.json`, laatst 2026-09-15): `?regions=1` | | | | |
| ↳ Zwift-blokken uit bestaande VirtualRide-ritten (na migratie 0165, en opnieuw na 0166 voor de wereld per rit; puur database): `?zwift=1&limit=1&maxActivities=1000`, herhalen tot `remaining` false is. Nieuwe Zwift-ritten volgen daarna vanzelf via de webhook-nasync en de historie-inhaalslag | | | | |

**Als een cron faalt**: alle routes zijn idempotent en mogen veilig opnieuw
worden aangeroepen. Test handmatig met:

```sh
curl -X POST https://<site>/api/<route> -H "Authorization: Bearer <SECRET>"
```

(De meeste routes hebben `GET = POST` als alias zodat je ze ook in de browser
kunt testen.)

---

## 2a. Wekelijkse databasecheck

`npm run db:health` (vanuit de hoofdcheckout, met een ingelogde en gekoppelde
Supabase CLI) leest de productiedatabase uit en vergelijkt met de vorige run:
grootte tegen de Free-limiet, groei per tabel, databasetijd per rol, de zwaarste en
traagste queries, volledige scans op grote tabellen, de performance-advisors,
werkvoorraden en selects die tegen de 1000-rijengrens aanlopen. Momentopnames en
rapporten staan in `.tmp/db-health/` (niet in git). Leest alleen.

Een geplande Claude-taak (zwb-wekelijkse-databasecheck) draait dit elke dinsdag om
10:00 op deze pc en meldt de ACTIE- en LET
OP-punten. Egress en quota op de Supabase-usagepagina en de job-historie op
cron-job.org ziet het script niet; die kijkt de taak na als Chrome beschikbaar is.
Achtergrond: [prestatie-onderzoek](prestatie-onderzoek-2026-09-30.md).

Bewaartermijn trainingsdata (`0304`): `/api/live/cleanup` verwijdert vervangen
workouts na 30 dagen; het antwoord meldt `prunedSupersededWorkouts`, of
`pruneError` als het mislukt. De eenmalige opruiming en `vacuum full` op
`training_ai_generations` en `training_workouts` zijn op 2026-11-03 gedaan.
Zie [database-bewaartermijn](database-bewaartermijn.md).

---

## 3. Credentials die verlopen (belangrijkste onderhoudspunt)

Deze breken **stil** — de feature levert dan gewoon niets meer op zonder
zichtbare fout. De integratie-health-check (sectie 5) is bedoeld om dit op te
vangen, maar weet hier hoe je ze ververst:

| Credential | Gebruikt voor | Vervalt? | Vernieuwen |
|---|---|---|---|
| Club Ladder-sessie (`club_ladder_session`, 0357) | Club Ladder achter login (`ladder.cycleracing.club`): aanmeldingen, captains, kerkhof, teamhistorie | 24 uur na het laatste bezoek, of bij uitloggen op de ladder. De healthcheck (elk uur) bezoekt `/dashboard` met de cookie en verlengt hem zo; verloopt hij toch, dan meldt hij `ladder` als fout | Inloggen op de ladder (alleen Google of Discord), `connect.sid` kopiëren via DevTools → Application → Cookies en plakken op `/beheer/koppelingen`. Geen deploy. `LADDER_COOKIE` in de env werkt nog als terugval |
| `WTRL_COOKIE` | ZRL/WTRL-data; alleen gebruikt als `WTRL_SYNC_ENABLED=true` (staat uit sinds 2026-09-21, WTRL-voorwaarden) | Ja, sessiecookie | Inloggen bij WTRL, sessiecookie kopiëren |
| `ZWIFT_USERNAME` / `ZWIFT_PASSWORD` | Zwift-club-serviceaccount (event-feed + entrants) | Wachtwoord/lockout | Eigen ZWB-serviceaccount; bij lockout wachtwoord resetten. Verifieer met "Test clubkoppeling" op `/beheer/event-scan` |
| `STRAVA_CLIENT_SECRET` | Strava OAuth | Nee (tenzij geroteerd) | Strava API-dashboard |
| `OPENAI_API_KEY` | Trainings-AI zolang `AI_PROVIDER` niet op `anthropic` staat | Bij rotatie/quota | OpenAI-dashboard |
| `ANTHROPIC_API_KEY` | Trainings-AI als `AI_PROVIDER=anthropic` (zie "Overstap naar Claude" onderaan) | Bij rotatie, of als het maandtegoed op is | Claude Console (platform.claude.com), API Keys en Usage |
| `INSTAGRAM_ACCESS_TOKEN` | Instagram-sync (`/media` en de cron) | Ja, long-lived token (~60 dgn) | Token uit de Meta-app, "API setup with Instagram login" (begint met `IGAA`; een `EAA`-token is van Facebook en werkt niet). Verlengen: `graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=…` |
| `YOUTUBE_API_KEY` | `/media` YouTube-sync | Quota/rotatie | Google Cloud Console |
| `YOUTUBE_OAUTH_CLIENT_ID` / `YOUTUBE_OAUTH_CLIENT_SECRET` | Livestreams: leden koppelen hun YouTube-kanaal (`/api/youtube/*`) | Secret bij rotatie; koppelingen van leden vervallen na 7 dagen zolang het toestemmingsscherm op "Testing" staat | Google Cloud Console, zie [livestream-youtube](livestream-youtube.md) |

Overige secrets (`SUPABASE_SERVICE_ROLE_KEY`, `TOKEN_ENCRYPTION_KEY`, VAPID-keys,
cron-secrets) zijn statisch en hoeven alleen bij een bewuste rotatie aangepast.

### Strava-scope: alle leden moeten één keer opnieuw koppelen

De gevraagde OAuth-scope bevat sinds de ZWBeter Worden-samenvatting ook
`activity:write` (`src/lib/strava/client.ts`). Tokens die vóór die wijziging zijn
afgegeven missen dat recht; die leden worden voor het schrijven **stil
overgeslagen** en houden verder alles (sync, badges, cols, segmenten). Ze moeten
één keer opnieuw koppelen via `/profiel` → **Opnieuw koppelen**.

Wie dat nog niet deed, zie je op `/beheer/strava`: de teller "Moet opnieuw
koppelen" en een badge per lid.

Twee environment-variabelen horen bij deze functie:

- `STRAVA_ZWB_SUMMARY_SINCE` — ISO-datum. Ritten die eerder zijn gestart krijgen
  nooit een samenvatting. **Leeg = functie uit.** Zet dit op de dag van
  livegang; het is de zekering die voorkomt dat een `fullBackfill`-run of een
  nieuw gekoppeld lid jaren historie herschrijft.
- `STRAVA_SYNC_ZWB_SUMMARY_MAX_WRITES` — writes per profiel per run (default 1).
  Elke write kost 2 Strava-calls, en Strava's rate limit geldt per applicatie.

---

## 4. Externe integraties & fragiliteit

Veel features leunen op niet-officiële of scraped bronnen die zonder
waarschuwing kunnen wijzigen:

| Feature | Bron | Type | Breekt bij |
|---|---|---|---|
| ZRL-standings | WTRL | scraper + cookie | cookie verlopen / HTML-wijziging |
| Club-ladder | ladder.cycleracing.club | scraper + sessie uit beheer | sessie verlopen / HTML-wijziging |
| Event-scan Zwift | Zwift publieke + member-feed API | onofficiële API | endpoint/structuur-wijziging |
| Zwift-eventvoorstellen | Zwift publieke events-API | onofficiële API | endpoint/structuur-wijziging, of Zwift die het datumvenster niet meer honoreert |
| Buitenrondjes | BRouter (brouter.de) | publieke API, geen sleutel | brouter.de uit de lucht of traag; wijk uit met `BROUTER_BASE_URL` of `OUTDOOR_ROUTER=graphhopper` |
| Event-scan MyWhoosh | mywhoosh.com HTML + detail-API | scraper | HTML/markup-wijziging |
| Uitslag-scraper | ChronoRace / RaceResult / generieke HTML | scraper/JSON-API | site-wijziging |
| ZwiftPower-uitslag | zwiftpower.com | alleen link (geen scrape) | n.v.t. (link blijft werken) |
| TTT-planner | Export van zwiftgopher.com/TTT (JSON, link of tekst), geen API-key. Een geplakte link haalt de server op bij `zwiftgopher.com/TTT/?save=…&json=true` | geplakte export | ZwiftGopher die de vorm van de export wijzigt; dan meldt de import een fout |
| TTT-bot (Discord) | eigen proces in `bot/` op de pc met Zwift en Sauce; **draait niet op Netlify**. Haalt het plan op via `/api/ttt/plan/<token>` | Discord-bot + Sauce-websocket + Piper | pc uit, Discord-token ingetrokken, deellink ingetrokken, of Sauce die zijn API wijzigt. Het token staat alleen in `bot/.env` op die pc. Zie [ttt-discord-bot](ttt-discord-bot.md) |
| Training-AI | OpenAI, of Anthropic (Claude) als `AI_PROVIDER=anthropic` | API + key; bij Claude via de achtergrondfunctie `ai-job-background` en tabel `ai_jobs` | quota/model-wijziging; bij Claude ook een achtergrondfunctie die niet draait (opdrachten blijven op `queued`) |
| Strava | officiële OAuth API | API | rate-limit / app-cap |
| Live volgen Garmin | livetrack.garmin.com, endpoints van de eigen webpagina | onofficieel, CSRF-token uit `<meta>` + cookie | Garmin die de CSRF-aanpak wijzigt of ons blokkeert (health-check `garmin_livetrack`); renners staan dan als "live, met link" op de kaart |
| Live volgen Wahoo | wahooligan.com live-pagina (vaste link van het lid) | onofficieel: status uit data-attributen, spoor uit `window.livetrack_fit` (FIT) | markup-wijziging; een rit wordt dan niet meer opgemerkt of heeft geen posities. Er is geen health-check: controleer met een eigen link |
| LiveTrack-mail | Resend Receiving + webhook `email.received` | API + key | MX-record weg, webhook uit, of `RESEND_INBOUND_WEBHOOK_SECRET` gewijzigd |

**Strava app-cap**: de eerste aanvraag voor een hogere atletenlimiet is
**afgewezen**. Strava stelde twee voorwaarden: webhooks in plaats van polling, en
actief beheer van stale en gedeauthoriseerde atleten. Beide zijn nu gebouwd (zie
sectie 6). Het herindieningsdossier staat in
`docs/strava-api-resubmission.md`; dat moet nog worden ingediend, ná een periode
meten op productie.

---

## 5. Integratie-health-check

`POST /api/health/integrations` (bearer `HEALTHCHECK_SECRET`) draait lichte
probes per bron en schrijft het resultaat naar de tabel `integration_health`
(laatste status + tijd per bron). Bij een **transitie van ok → faalt** stuurt de
route een push naar admins via trigger `on_admin_broadcast`.

- **Schema**: elk uur, via cron-job.org (zie sectie 2).
- **Statusoverzicht**: zichtbaar voor beheerders op `/beheer` (groen/rood + tijd
  van laatste check).
- **Handmatig draaien**:
  ```sh
  curl -X POST https://<site>/api/health/integrations -H "Authorization: Bearer <HEALTHCHECK_SECRET>"
  ```
- **Let op**: de push-alert leunt op admin-opt-in voor `on_admin_broadcast`. Het
  `integration_health`-dashboard is de betrouwbare bron; de push is de
  attentie-laag. Zorg dat minstens één beheerder die opt-in aan heeft.

`wtrl` meet alleen of de site bereikbaar is. `ladder` bezoekt sinds 2026-11-24
de ladder met de sessie uit beheer: dat houdt hem geldig, en "sessie verlopen"
betekent een nieuwe cookie plakken op `/beheer/koppelingen`. Of de resultatensync
zelf lukt, staat in `wtrl_sync` en `ladder_sync`: die lezen `last_error` van de
actieve `team_result_sources`. Een 401 daar is vrijwel altijd een verlopen cookie.
De WTRL-sync staat uit sinds 2026-09-21 (HTTP 429 en de WTRL-voorwaarden), dus
`wtrl_sync` meldt "geen actieve bronnen". Een overgeslagen bron telt nu nog als
groen: groen betekent dus niet dat er resultaten binnenkomen.

`garmin_livetrack` vraagt elk uur een niet-bestaande LiveTrack-sessie op met het
CSRF-token van Garmins pagina. Een 404 is goed (de route werkt), een 403 betekent
dat Garmin de aanpak weigert. Zonder `LIVE_INBOUND_DOMAIN` wordt de check
overgeslagen.

Een rode status betekent meestal: zie sectie 3 (credential verlopen) of sectie 4
(bron gewijzigd).

### Live volgen via Garmin/Wahoo instellen (eenmalig)

1. Resend → Emails → Receiving: een ontvangstdomein kiezen. Het
   `<id>.resend.app`-adres werkt zonder DNS; een eigen subdomein vraagt één
   MX-record.
2. Resend → Webhooks → Add: URL `https://<site>/api/live/inbound-mail`, event
   `email.received`. Het signing secret (`whsec_...`) gaat naar Netlify als
   `RESEND_INBOUND_WEBHOOK_SECRET`.
3. Netlify: `LIVE_INBOUND_DOMAIN` op het ontvangstdomein zetten en controleren
   dat `RESEND_API_KEY` er staat (die haalt de mail op). Pas dan verschijnt het
   paneel op `/live`.
4. Migraties `0191_live_garmin_wahoo.sql` en `0192_live_wahoo_link.sql`
   toepassen vóór de deploy. Zonder `0191` weigert de database een sessie met
   bron `garmin` of `wahoo`, zonder `0192` kan niemand een Wahoo-link koppelen.

Wahoo gaat niet via de mail: het lid koppelt zijn vaste Live Track-link op
`/live`. Die link wordt alleen bekeken als iemand een live-pagina opent
(hooguit elke 3 minuten per link).

Geen extra cron nodig: `/api/live/cleanup` (elke 15 min) werkt de open
Garmin/Wahoo-sessies bij, en elke pagina die live-renners toont doet dat ook,
hooguit één keer per 30 s per sessie.

### Telegram-bot voor berichten op de fietscomputer (eenmalig)

Een Wahoo ELEMNT toont geen pushmeldingen van ZWB, wel Telegram. Zonder bot
werken de berichten alleen als pushmelding (Garmin en telefoon).

1. Migratie `0253_ride_messages.sql` toepassen vóór de deploy. Zonder die
   migratie mislukt het opslaan van de meldingsvoorkeuren op `/profiel`
   (de kolom `on_ride_message` ontbreekt); de eventchat blijft wel werken.
2. Telegram → `@BotFather` → `/newbot`. Naam bv. "ZWB", gebruikersnaam
   bv. `ZwbCyclingBot`. Het token gaat naar Netlify als `TELEGRAM_BOT_TOKEN`,
   de gebruikersnaam (zonder @) als `TELEGRAM_BOT_USERNAME`.
3. Een geheim kiezen (`openssl rand -hex 24`) en in Netlify zetten als
   `TELEGRAM_WEBHOOK_SECRET`.
4. Na de deploy de webhook zetten (één keer, vanaf je eigen pc):

   ```bash
   curl -s "https://api.telegram.org/bot<TOKEN>/setWebhook" \
     -d url=https://zwb-platform.netlify.app/api/telegram/webhook \
     -d secret_token=<GEHEIM> \
     -d allowed_updates='["message"]'
   ```

   Controleren met `getWebhookInfo`: `last_error_message` moet leeg zijn.
   Gebruik het Netlify-adres: `www.zwbcycling.nl` is een andere site, en
   Telegram volgt geen doorverwijzingen. Gezet op 2026-10-19 voor
   `@ZWBCyclingBot`.

Pas als `TELEGRAM_BOT_TOKEN` en `TELEGRAM_BOT_USERNAME` er staan, verschijnt
het koppelpaneel op Samen fietsen. Een lid dat de bot blokkeert, wordt bij het
volgende bericht vanzelf ontkoppeld.

---

## 6. Veelvoorkomende storingen

- **"Niets wordt meer opgeslagen" / `cannot execute … in a read-only transaction`**
  → Supabase heeft de database op alleen-lezen gezet omdat de disk op 95% staat
  (gebeurd op 2026-10-01). Kijk op Settings → Infrastructure: de disk telt
  database + WAL + system. De database gaat vanzelf weer open onder 95%, maar in
  alleen-lezen krimpt de WAL niet (Postgres slaat zijn checkpoints over, en
  `checkpoint` mag de rol niet). Er moet dus echte ruimte vrijkomen. In de
  SQL-editor, in één run: `begin read write; <drop index … / truncate …>; commit;`.
  De Supabase CLI werkt op dat moment niet (hij moet een inlogrol aanmaken).
  Voorkomen: `npm run db:health` meldt het diskgebruik; doe grote schrijfacties
  gespreid, want de WAL is hier de krappe factor. Zie
  [prestatie-onderzoek](prestatie-onderzoek-2026-09-30.md), "Incident".
- **"Uitslag/standings leeg"** → cookie verlopen (sectie 3) of bron-HTML
  gewijzigd (sectie 4). Check health-check-status.
- **"Event-scan vindt niets"** → Zwift-serviceaccount-login mislukt; test via
  "Test clubkoppeling" op `/beheer/event-scan`.
- **"Cron krijgt 307 / redirect naar /login"** → de route staat niet in
  `PUBLIC_PATHS` in `src/lib/supabase/middleware.ts`. Een cron heeft geen cookie,
  dus de middleware stuurt hem naar de loginpagina; cron-job.org volgt dat niet
  en meldt geen fout, dus de job draait stil nooit. Zet het pad erbij — de
  beveiliging zit in `checkCronSecret()`, niet in de middleware.
  `tests/unit/middleware-public-paths.test.ts` vangt dit voortaan af.
- **"Geen rondjes voor buiten"** → heeft het lid een vertrekpunt op `/profiel`,
  en staan FTP én gewicht op het profiel? Zonder die drie doet ZWB bewust geen
  voorstel. Komt er daarna een foutmelding bij de knop, dan komt die rechtstreeks
  van de routeplanner: brouter.de is een gratis dienst zonder garanties. Zet
  `BROUTER_BASE_URL` op een eigen instance of schakel over met
  `OUTDOOR_ROUTER=graphhopper` plus `GRAPHHOPPER_API_KEY`. Er is geen cron: de
  rondjes worden alleen gemaakt als een lid erom vraagt.
- **"Geen Zwift-voorstellen bij een training"** → in volgorde: staat er iets in
  `zwift_events` (anders draait de uurcron niet of geeft hij 403 op een
  ontbrekend `ZWIFT_EVENT_SYNC_SECRET`); meldt de sync bij `events` ruim honderd
  rijen (een handvol betekent dat het filter in `mapZwiftEventToRow` te veel
  weggooit, zoals op 2026-10-01); reikt de spiegel tot de dag van die
  training (druk op **Test eventvenster**, en zie `windowsIgnored` in het
  antwoord van de sync); heeft het lid FTP én gewicht op zijn profiel staan.
  Staat alles goed en komt er nog niets, dan paste er niets boven de ondergrens
  van 55% — dat is bedoeld gedrag, geen storing.
- **"Geen push-notificaties"** → VAPID-keys ontbreken of subscription verlopen
  (wordt automatisch geprunet bij 404/410).
- **"Live-kaart loopt vol/oud"** → controleer op cron-job.org of de job
  "ZWB live-cleanup" nog slaagt (History).
- **Cron draait niet** → controleer in cron-job.org of het secret en de URL nog
  kloppen; test handmatig met curl (sectie 2).
- **"ZWBlokken-kaart is leeg of loopt achter"** → de backfill is per aanroep
  begrensd op `limit` profielen × `maxActivities` ritten. Roep hem herhaald aan
  tot het antwoord `"remaining": false` geeft; daarna houdt de Strava-sync het
  bij. Klopt de berekening niet meer, dan is
  `update public.strava_activities set blocks_processed_at = null;` (eventueel
  met `where profile_id = …`) de reset — de blokken worden dan opnieuw
  opgebouwd.
- **"ZWB-samenvatting verschijnt niet in Strava"** → loop deze vijf langs:
  1. `STRAVA_ZWB_SUMMARY_SINCE` is gezet en ligt vóór de rit (leeg = uit).
  2. `STRAVA_SYNC_ZWB_SUMMARY_MAX_WRITES` staat niet op 0.
  3. `strava_connections.scope` van het lid bevat `activity:write` — anders
     opnieuw koppelen (sectie 3).
  4. Het lid heeft een `intervals_connections`-rij; zonder intervals.icu slaan we
     de rit bewust over.
  5. `strava_activity_summaries.last_error` voor die `activity_id`. Staat er
     "Wacht op belasting uit intervals.icu", dan heeft intervals de rit nog niet
     verwerkt — dat lost zich in een volgende run op.

  Let op: heeft een lid het blok zelf uit de beschrijving gehaald, dan plakken we
  het niet terug. `written_at` in `strava_activity_summaries` leegmaken forceert
  een nieuwe poging.

---

## 7. Strava-webhooks en koppelingbeheer

### Waarom dit zo werkt

Strava wees onze capaciteitsaanvraag af met twee eisen: gebruik webhooks in plaats
van polling, en beheer stale en gedeauthoriseerde atleten actief. De app pollde
elk kwartier alle koppelingen ongeacht of er gereden was, riep
`POST /oauth/deauthorize` nergens aan, en liet dode koppelingen eindeloos
opnieuw proberen. Alle drie zijn opgelost.

### De subscription

Eén per applicatie. Beheer zit op **`/beheer/strava`** → paneel *Webhooks*:

- **Status** — vraagt bij Strava op of er een subscription staat.
- **Aanmaken** — zet 'm. Strava valideert dan live onze callback met een
  GET-handshake, dus dit werkt **alleen tegen productie** en alleen als
  `STRAVA_WEBHOOK_VERIFY_TOKEN` en `NEXT_PUBLIC_SITE_URL` (https) gezet zijn.
- **Verwijderen** — nodig vóór een domeinwijziging; daarna opnieuw aanmaken.

Callback-URL: `https://<site>/api/strava/webhook`. Die route staat in
`PUBLIC_PATHS` (`src/lib/supabase/middleware.ts`) omdat Strava niet inlogt.

### De verwerkingsketen

1. Strava POST → `/api/strava/webhook` schrijft het event in
   `strava_webhook_events` en antwoordt meteen. **Altijd 200**, ook bij een fout
   aan onze kant: een 5xx kost ons de subscription.
2. Een cron-job.org-job roept elke 5 minuten `/api/strava/webhook/process` aan.
   Die verwerkt max. 25 events per run en stopt na ~8s (Netlify-timeout). Een rit
   staat dus binnen ~5 minuten in de app.
3. Per event: `activity` → één `GET /activities/{id}?include_all_efforts=true`
   (de tijden op uitgekozen segmenten en cols gaan daaruit direct naar de
   collecties; de inspanningen zelf worden niet bewaard); `athlete` met
   `updates.authorized = "false"` → koppeling direct opheffen.
4. Nachtelijk (`strava-lifecycle`, 03:40) → openstaande deauthorisaties afmaken,
   opgeruimde koppelingen wissen, inactiviteitsbeleid draaien.

### De levenscyclus van een koppeling

`strava_connections` heeft twee tijdstempels:

- `revoked_at` — de koppeling is opgeheven; de app negeert de rij vanaf dat moment.
- `deauthorized_at` — Strava's kant is ook echt los.

Staat het eerste gezet en het tweede niet, dan moet de deauthorize-call nog. De
rij blijft dán bewust staan: we hebben de token nodig om te kunnen
deauthoriseren. Pas als `deauthorized_at` staat, worden de ruwe Strava-data en de
rij gewist.

| Aanleiding | `revoked_reason` |
|---|---|
| Lid drukt op "Ontkoppel Strava" | `member` |
| Lid verwijdert zijn account | `account_deleted` |
| Lid trekt de app in op strava.com (webhook) | `strava` |
| Refresh-token wordt afgewezen | `invalid_grant` |
| 12 maanden inactief, na waarschuwing | `inactive` |
| Beheerder ruimt de koppeling op | `admin` |

### Dataretentie bij ontkoppelen

De ruwe Strava-data gaat weg: `strava_activities` (cascadeert
`strava_activity_summaries`), de Strava-tijden op uitgekozen segmenten, de uit Strava
gesynchroniseerde fietsen, `profiles.strava_id` en de avatar als die op Strava's
CDN staat. De afgeleide clubdata blijft: badges, ZWBlokken, onderhoudsstanden en
`profile_climbed_cols` (de FK naar de rit staat op `on delete set null`).

### Inactiviteitsbeleid

Twee regels. Beide geven eerst een waarschuwing via push
(`on_strava_link_expiring`) en een melding op `/profiel`. Pas na het respijt
wordt de koppeling opgeheven en gedeauthoriseerd. Wie in dat respijt de app
opent, houdt de koppeling.

- **Jaarregel:** geen ritten **en** geen bezoek in `STRAVA_INACTIVITY_MONTHS`
  (12). Respijt `STRAVA_INACTIVITY_GRACE_DAYS` (30).
- **Loginregel (sinds 2026-09-23):** geen bezoek in
  `STRAVA_LOGIN_INACTIVITY_DAYS` (90), ook als het lid nog rijdt. Waarschuwing op
  dag 76, verlies op dag 90 (`STRAVA_LOGIN_GRACE_DAYS` = 14). Geldt alleen zolang
  `STRAVA_ATHLETE_CAP` 10 of lager is. **Zet `STRAVA_ATHLETE_CAP` op de nieuwe
  limiet zodra Strava die verhoogt;** daarmee vervalt de regel.

"Bezoek" komt uit `member_last_seen()` (migratie `0189`): het laatste moment van
inloggen óf sessieverversing. `auth.users.last_sign_in_at` alleen is niet
bruikbaar, want wie ingelogd blijft staat daar maanden stil. Bestaat de functie
niet, dan draait de jaarregel op `last_sign_in_at` en slaat de loginregel over,
met een melding in `errors`. Is geen van beide leesbaar, dan slaat de run het hele
beleid over.

**Let op:** een lid dat lang weg is heeft vaak geen werkende push-subscription
meer, en de app kent geen transactionele e-mail. Daarom staat de teller
"Waarschuwing verstuurd" op `/beheer/strava`: benader die leden binnen het
respijt via WhatsApp als je ze wilt behouden. Handmatig opheffen kan per lid met
"Opheffen" op dezelfde pagina.

### Verwacht callvolume

| | Vóór (polling) | Na (webhooks) |
|---|---|---|
| Activiteitenlijsten | ordegrootte 2.000-7.700/dag | ~1 per lid per dag |
| Ritdetails | 0 (stond uit wegens budget) | 1 per daadwerkelijk gereden rit |
| Coltijden/ZWB-segmenten | uit (`..._MAX_FETCHES=0`) | komen gratis mee met de ritdetail |

Het waargenomen verbruik staat in `strava_api_usage` (één rij, uit de
`x-ratelimit-*`-headers). De sync stopt zelf bij 70% van het 15-minutenvenster of
90% van de daglimiet.

### Als er iets misgaat

- **"Aanmaken lukt niet meteen na het zetten van een env-var"** → Netlify past
  env-vars pas toe op een **nieuwe deploy**. Zet je `STRAVA_WEBHOOK_VERIFY_TOKEN`
  (of `NEXT_PUBLIC_SITE_URL`) nadat de laatste deploy al draaide, dan kent de
  draaiende functie hem niet en faalt zowel de handshake als het aanmaken.
  Eerst *Trigger deploy → Deploy site*, dan pas de knop.

  Zelf te toetsen zonder het echte token prijs te geven — vraag de handshake op
  met een **opzettelijk fout** token:
  `https://<site>/api/strava/webhook?hub.mode=subscribe&hub.verify_token=fout&hub.challenge=test`
  → **403** betekent dat het token in de draaiende deploy zit (het antwoord is
  alleen anders bij een kloppend token); **500** betekent dat de var ontbreekt en
  er dus een redeploy nodig is; **404** dat de deploy nog niet live is.
- **"Er komen geen events meer binnen"** → de health-check-bron
  `strava_webhook` faalt na 48u stilte. Loop dit langs:
  1. `/beheer/strava` → **Status**. Geen subscription? Strava heeft 'm verwijderd
     omdat onze callback te vaak faalde of te traag was → opnieuw **Aanmaken**.
  2. `STRAVA_WEBHOOK_VERIFY_TOKEN` gewijzigd na het aanmaken? Dan mislukt de
     handshake bij een hercontrole → subscription verwijderen en opnieuw zetten.
  3. Domein gewijzigd? De callback-URL staat vast bij Strava → opnieuw aanmaken.
  4. Ondertussen blijft de dagelijkse reconcile de ritten ophalen; er gaat dus
     niets verloren, het is alleen trager.
- **"Trainingsaanpassingen geven een timeout"** → hoort sinds 2026-09-08 niet meer
  te gebeuren: de generaties draaien in de achtergrond en de run heeft een budget
  van 8 s. Gebeurt het toch, kijk dan naar `generationsStarted` en `budgetSpent` in
  het antwoord. Staat `budgetSpent` op true, dan was het budget op vóór de timeout
  — dat is normaal bij een inhaalslag. Verlaag anders `TRAINING_ADAPTATION_MAX_STARTS`.
- **"Er verschijnt geen voorstel voor een lid"** → een voorstel wordt uitgezet en
  pas een run later opgehaald, dus reken op ~1 uur. Kijk in
  `training_ai_generations` op `status`: blijft die op `queued`/`in_progress`, dan
  is OpenAI nog bezig (na 18 uur wordt hij automatisch verlopen verklaard). Staat
  er `failed` met een `error`, dan zegt die wat er mis is. Of er die dag al iets
  is uitgezet, staat in `training_ai_generations` (`parent_plan_id` = het schema,
  `adaptation_kind` `daily` of `plan_update`) of als `skipped`/`failed` in
  `training_adaptation_runs`. Meldt de route `daily_cap_reached`, dan is de
  noodrem `TRAINING_ADAPTATION_MAX_PER_DAY` (25) bereikt.
- **"Het OpenAI-verbruik schiet omhoog"** → tel `training_ai_generations` per dag
  en `adaptation_kind`. Meer dan één `daily` per schema per dag betekent dat de
  dagcheck lekt, zoals van 11 tot 13 september 2026. Zet de cron-job op
  cron-job.org dan eerst op pauze.
- **"Strava-sync geeft timeout"** → geen autorisatieprobleem: een 401 komt
  direct terug, een timeout betekent dat de route is begonnen maar niet op tijd
  klaar was. Twee oorzaken, in deze volgorde:
  1. **Het zware nawerk stond nog aan** (opgelost 2026-09-08). De reconcile draaide
     per lid ook de col-detector, ZWBlokken, milestones én de segmentsync — en die
     laatste haalt óók met `maxFetches: 0` de authoritatieve PR's op, tot honderd
     `GET /segments/{id}` per lid. Eén lid kon zo minuten kosten. Dat werk hoort
     sinds de webhooks bij het webhook-pad; de reconcile slaat het nu over.
  2. **`limit` te hoog.** Verlaag naar 3 (of 1) en laat de job vaker draaien; door
     de 20-uursgrens blijft elk lid alsnog hooguit 1x per dag aan de beurt. Zet de
     timeout van de job meteen op het maximum.
- **"Events blijven op *wacht* staan"** → *wacht* betekent letterlijk
  `processed_at is null` én `attempts = 0`. Elk faalpad in de verwerker verhoogt
  `attempts`, dus dit zegt dat de events **nooit zijn aangeraakt**: het probleem
  zit in de trigger, niet in de verwerking of in de events zelf.

  **Lopen de cron-jobs überhaupt?** Kijk op `/beheer/event-scan` naar
  "laatst gecontroleerd" bij het integratie-statusblok. Dat wordt geschreven door
  de health-check-job op cron-job.org, elk uur. Staat daar een tijd van uren of
  dagen geleden, kijk dan op cron-job.org of de jobs nog aan staan en wat hun
  History meldt: dan is dit groter dan de webhookrij.

  Isoleer het met de knop **Nu verwerken** op `/beheer/strava`. Die draait
  precies dezelfde verwerker, maar dan vanuit de app in plaats van via de
  cron-job:
  1. Knop trekt de rij leeg → verwerking is in orde, de **cron-job** is de
     boosdoener. Kijk op cron-job.org bij "ZWB Strava webhooks" → History.
     Meestal: de job staat uit, de URL klopt niet, of `STRAVA_SYNC_SECRET` in de
     header wijkt af van die in Netlify, waardoor hij een 401 krijgt en stil niets
     doet.
  2. Knop geeft een foutmelding → de verwerking zelf is stuk; de melding zegt
     wat er mis is.
  3. Knop meldt 0 verwerkt terwijl er events staan → de events horen bij een
     atleet zonder actieve koppeling, of `attempts` staat al op 5.

  Handmatig kan ook: `curl -X POST -H "Authorization: Bearer
  $STRAVA_SYNC_SECRET" https://<site>/api/strava/webhook/process`. Een **401**
  wijst het secret aan als oorzaak.

  Blijft de wachtrij staan, dan gaat er niets verloren: de dagelijkse reconcile
  haalt de ritten alsnog op. Het is alleen trager.
- **"Een event blijft mislukken"** → na 5 pogingen laten we het liggen;
  `last_error` in `strava_webhook_events` zegt waarom. De reconcile haalt de rit
  alsnog op.
- **"Een lid staat op *wacht op opruiming*"** → de deauthorize-call bij Strava
  faalde. De nachtrun probeert het opnieuw; met de knop **Opruiming nu draaien**
  forceer je dat. Blijft het hangen, dan is de token waarschijnlijk al dood aan
  Strava's kant en is de atleet feitelijk al losgekoppeld.
- **"Een lid heeft opnieuw gekoppeld maar wordt overgeslagen"** → hoort niet te
  kunnen: de OAuth-callback wist de revocatievelden. Controleer `revoked_at` in
  `strava_connections`.

---

## 8. Netlify scheduled functions gaan niet af (2026-09-05)

> **Bijgewerkt 2026-10-01: ze gingen wél af, en zijn verwijderd.** Het functielog
> van Netlify liet voor `strava-webhook-process` over 24 uur elke 5 minuten een
> uitvoering zien, in dezelfde minuut als de job op cron-job.org. Wanneer Netlify
> ze is gaan uitvoeren is niet bekend (de logs gaan 24 uur terug). Gevolg: de
> taken die op beide plekken stonden draaiden dubbel, en een parameter die alleen
> in de cron-job.org-URL stond (`?segmentBackfill=0`, 2026-09-30) had geen effect
> op de Netlify-aanroep. De vijf bestanden in `netlify/functions/` zijn daarom
> weggehaald; cron-job.org is de enige trigger. Alleen voor
> `strava-webhook-process` is het log bekeken; bij `live-cleanup` laadde het niet.
> Wat hieronder staat is de situatie van september.

### Wat we zeker weten

- Netlify toont alle vijf de functions in `netlify/functions/` als *scheduled*.
- Er is **geen enkele invocatie-log**.
- `integration_health` heeft één rij, van **22-06-2026 22:01** — de dag dat de
  health-check werd uitgerold (zie `PLAN.md`, update 2026-06-21).
- De routes zelf werken: met hun bearer-secret aangeroepen doen ze gewoon hun
  werk. Zo kwam het ook boven — de knop **Nu verwerken** op `/beheer/strava`
  trok de webhookrij in één keer leeg, terwijl de scheduled function er uren
  niets mee had gedaan.

### Wat dat waarschijnlijk betekent

Dat ene datapunt uit juni is vrijwel zeker de uitrol-/testrun van de health-check
zelf, niet het bewijs dat de planning ooit heeft gelopen. Zou hij daarna nog
uren of dagen zijn afgegaan, dan stonden er meer rijen. De waarschijnlijkste
lezing is dus niet "het is in juni kapotgegaan", maar **de scheduled functions
zijn hier nooit op schema afgegaan** — geregistreerd wel, uitgevoerd niet.

Dat is geen zekerheid: Netlify bewaart functie-logs maar beperkt, dus "geen logs"
alleen bewijst niets over juni. In combinatie met die ene rij is het wel de
verklaring die het beste past.

Praktisch maakt het niet uit welke van de twee waar is: de oplossing is
hetzelfde. Wie tóch de oorzaak wil weten, kijkt in Netlify naar het plan van het
team en het verbruik (AGENTS.md vermeldt niet voor niets dat de credits beperkt
zijn), en of er openstaande facturen zijn. "Wel scheduled, nooit uitgevoerd, geen
logs" is verder een vraag voor Netlify-support, niet iets wat vanuit deze repo
op te lossen is.

### Wat er daardoor nooit heeft gedraaid

| Function | Gevolg |
|---|---|
| `live-cleanup` (elke 15 min) | **AVG-retentie heeft nooit gedraaid.** Dubbel stuk: los van de planning ontbrak `LIVE_CLEANUP_SECRET` volledig in Netlify (ontdekt 2026-09-08), en zonder die var geeft de route 403 — ook als de schedule wél was afgegaan. Stap 2 wist `live_positions` ouder dan 30 dagen en stap 3 `event_chat_messages` ouder dan een jaar; er staat dus locatiedata die er niet meer had mogen zijn. Dit is het urgentste punt. Zet de var eerst, dán de cron-job. |
| `training-adaptations` (dagelijks 08:30) | Dagelijkse trainingsaanpassingen worden niet gemaakt, herplanverzoeken niet opgepakt, en blijven hangen AI-generaties niet afgemaakt. Ledenzichtbaar, en al maanden stil zonder dat iemand het meldde. |
| `integrations-healthcheck` (elk uur) | Geen monitoring. Verlopen WTRL-/ladder-cookies of een gewijzigde bron zijn sinds eind juni nooit gemeld. |
| `strava-webhook-process` (elke 5 min) | Webhook-events blijven op *wacht* staan. |
| `strava-lifecycle` (03:40) | Deauthorisaties worden niet afgemaakt en het inactiviteitsbeleid draait niet. |

### De oplossing: alles op cron-job.org — uitgevoerd 2026-09-08

Per job: methode **POST**, header `Authorization: Bearer <secret>`, URL onder
`https://<site>` (let op: **één** slash tussen domein en pad; een dubbele geeft
een 308 en veel clients laten de Authorization-header dan vallen). Tijdzone
Europe/Amsterdam, timeout op het maximum, en zet mail bij mislukking aan — het
hele probleem was juist dat niemand merkte dat er niets draaide.

| Endpoint | Schema | Secret | Status |
|---|---|---|---|
| `/api/live/cleanup` | elke 15 min | `LIVE_CLEANUP_SECRET` | ✅ — de variabele **bestond niet** in Netlify en is toen aangemaakt |
| `/api/health/integrations` | elk uur | `HEALTHCHECK_SECRET` | ✅ |
| `/api/strava/webhook/process` | elke 5 min | `STRAVA_SYNC_SECRET` | ✅ |
| `/api/strava/sync?limit=3` | elk uur | `STRAVA_SYNC_SECRET` | ✅ |
| `/api/strava/lifecycle` | dagelijks 05:40 | `STRAVA_SYNC_SECRET` | ✅ |
| `/api/training/adaptations/daily` | dagelijks 10:30 | `TRAINING_ADAPTATION_SECRET` | ⚠️ meldt timeout; zie "Bekende open dingen" in `PLAN.md` |

De `.mjs`-bestanden bleven eerst staan als documentatie. Dat is op 2026-10-01
misgegaan zoals hier al was voorzien: de schedules gingen lopen en alles draaide
dubbel. De routes zijn idempotent, dus het kostte invocaties en databasetijd,
geen data. De bestanden zijn verwijderd.

### Controleren dat het loopt

Twee plekken, allebei binnen het uur zichtbaar:

1. `/beheer/event-scan` — "laatst gecontroleerd" moet van vandaag zijn. Dat is de
   health-check en meteen het bewijs dat de keten draait.
2. `/beheer/strava` — de webhookrij loopt vanzelf leeg, zonder op *Nu verwerken*
   te drukken.

Staat er iets stil, kijk dan in de job-historie naar de responscode: **401/403**
= secret klopt niet of staat niet in de draaiende deploy (env-vars gelden pas
vanaf een nieuwe deploy), **308** = dubbele slash in de URL, **timeout** = de
route is wél begonnen; verlaag `limit` of zie de storingenlijst in sectie 6.

## 9. Overstap naar Claude (AI_PROVIDER)

Sinds 2026-10-26 kan de trainings-AI (schema's, dagaanpassingen, coachchat,
weekoverzicht, pacing en voedingsherkenning) op Claude draaien in plaats van
OpenAI. De code staat klaar; de overstap is een instelling.

1. Migratie `0275_ai_jobs.sql` (tabel `ai_jobs`): toegepast op 2026-10-26.
2. In Netlify env: `ANTHROPIC_API_KEY` en `AI_PROVIDER=anthropic`. Optioneel per
   soort `ANTHROPIC_MODEL_<SOORT>` / `ANTHROPIC_EFFORT_<SOORT>` (zie
   `.env.local.example`; standaard Opus 5.5, bijwerkingen op effort `low`).
3. Deployen (env-waarden gelden pas vanaf een nieuwe deploy). De
   achtergrondfunctie `netlify/functions/ai-job-background.mts` gaat mee.
4. Controleren: start een coachvraag of een dagaanpassing en kijk in `ai_jobs`.
   `queued` → `in_progress` → `completed` betekent dat de functie draait. Blijft
   een rij op `queued`, dan bereikt de app de functie niet: kijk in de
   Netlify-functielogs naar `ai-job-background` en of `URL` in de functie-env staat.

Terug naar OpenAI: `AI_PROVIDER` leeg of `openai`, en deployen. Opdrachten die
al bij Claude liepen, worden daarna nog uit `ai_jobs` opgehaald (het id begint
met `aij_`); andersom geldt hetzelfde voor ids van OpenAI (`resp_`).

Kosten staan in de Claude Console onder Usage. Het Max-abonnement geeft $100
tegoed per maand; de schatting voor het huidige volume staat in
[claude-naspelen](claude-naspelen.md).
