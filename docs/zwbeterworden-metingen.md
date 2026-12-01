# Meetreeks ZWBeter Worden

Eén regel per maandelijkse doorlichting. Alleen leesqueries op de
productiedatabase; de maand is die van de peildatum. Definities staan onder de
tabel, zodat de cijfers maand op maand vergelijkbaar blijven.

| maand | leden | doelen | schema's | generaties | vastgelopen | cron-runs | % gereden | beoordelingen bevestigd | trainerreacties |
|---|---|---|---|---|---|---|---|---|---|
| 2026-08 | 33 | 10 (20 rijen, 5 dubbel) | 6 | 79 | 20 (25%) | 0 | 41% (50 van 56 echt niet gereden) | 24 van 55 | 2 |
| 2026-10 | 38 | 13 (26 rijen, 0 dubbel) | 7 | 395 | 0 (0%) | 333 | 41% (142 van 178 echt niet gereden) | 82 van 144 | 0 |
| 2026-12 | 59 | 28 (47 rijen, 0 dubbel) | 20 | 1.323 | 0 (0%) | 718 | 71% (139 van 159 echt niet gereden, waarvan 40 met een onleesbare Strava-rit) | 346 van 458 | 43 |

Peildata: 2026-08 op 20 augustus (nulmeting), 2026-10 op 1 oktober 07:45 UTC.
2026-12 op 1 december 08:08 UTC.
In september en november is geen regel geschreven; de vergelijking van
2026-12 overbrugt dus twee maanden.

## Definities

- **leden** — `profiles.is_approved`.
- **doelen** — leden met minstens één rij in `training_goals`; tussen haakjes het
  aantal rijen en het aantal exacte herhalingen (profiel, titel, type, doeldatum).
- **schema's** — `training_plans` met `parent_plan_id is null`, status
  `published`/`approved`, `end_date >= peildatum`.
- **generaties** — alle rijen in `training_ai_generations`, ooit.
- **vastgelopen** — status `queued`/`in_progress` en ouder dan een uur.
- **cron-runs** — rijen in `training_adaptation_runs` in de 31 dagen voor de peildatum.
- **% gereden** — `training_workouts` met `superseded_at is null` en een datum in
  de 8 weken voor de peildatum; aandeel `completed`. Tussen haakjes: van de
  trainingen die op `planned` bleven, hoeveel er die dag geen fietsrit van het lid
  was. Sinds 2026-10 telt daarbij ook `intervals_activities` mee (alleen
  fietsritten van minstens 20 minuten); in de nulmeting alleen `strava_activities`.
  Sinds 2026-12 wordt apart genoemd hoeveel van die "niet gereden" dagen wél een
  intervals-rij zonder type hebben: een Strava-rit die intervals.icu niet via de
  API vrijgeeft (`raw._note`), dus mogelijk wel gereden.
- **beoordelingen bevestigd** — `training_workout_reports` uit de laatste 8 weken
  met `athlete_confirmed_at`, van het totaal in die 8 weken.
- **trainerreacties** — zelfde rijen met een ingevulde `trainer_feedback`.

## Aanvullende cijfers per ronde

### 2026-12

- Adoptie: 27 leden met een standaardweek beschikbaarheid (33 met enige rij, 21
  in 31 dagen bijgewerkt), 37 met intervals-koppeling (30 in 7 dagen gesynct), 25
  met `wellness_opt_in`. Alle 20 leden met een lopend schema hebben intervals en
  beschikbaarheid. 10 nieuwe doelrijen in 31 dagen.
- Generaties in 31 dagen: 578 (547 gelukt, 28 mislukt, 3 net gestart), allemaal
  `claude-opus-5-5`, gemiddeld 19 per dag, tot 58 per lid. Fouten: 19 stilgezet
  bij de wachtrij-storing van 9–10 november, 4× 401 (ongeldige API-sleutel) op 23
  november 17:20–17:24, 3 time-outs, 2 afgekapt.
- Cron-runs naar trigger: `stale_generation` 483, geen trigger (geen nieuwe
  activiteit) 235, `request` 0, `availability` 0. Naar status: 268 `completed`,
  448 `skipped`, 2 `failed`. Elke dag runs; laatste op de peildatum 08:00 UTC.
  De cron rondt generaties mediaan 1 uur (p90 2 uur) na de start af.
- Naleving op gepubliceerde schema's: 398 van 565 gereden (70%). Per week van 61%
  (week 5 okt) naar 73% (week 23 nov).
- Strava-stubs: 969 van 2.302 intervals-activiteiten in 8 weken (42%) hebben geen
  type of duur. Martijn Wesseling: 30 trainingen, 0 herkend, 55 van 55 activiteiten
  een stub, geen Strava-koppeling in ZWB, geen generatie sinds 26 oktober.
- Trainer beoordeeld: 283 van 458 (mediaan 3,3 uur na bevestiging); 81 met eigen
  tekst van het lid, 272 met RPE.
- Herzieningen: 856 afgeleide plannen (314 in 31 dagen, alle `ai`, alle
  gepubliceerd), maximum 145 op één schema. 1.873 van de 2.492 workoutrijen in 8
  weken zijn vervangen (75%).
- Trainingen op een dag met 0 minuten beschikbaarheid: 10 van 619 (5 AI).
- Weinig gebruikt: core 34 sessies ooit, 21 in november (oktober 6), 10 leden;
  logboek 0; zelf ingeplande ritten 60 (30 in 31 dagen, 11 leden); event-trainingen
  236 (154 in 31 dagen); FTP-tests 19 (8 in 31 dagen).
- Doelen zonder schema: 13 van 47 rijen, 7 met een doeldatum in de toekomst. Tijd
  tot eerste schema: mediaan 8 uur; tot eerste gepubliceerde schema: mediaan 10 uur
  (oktober 78 uur).
- 53 voorbije trainingen staan nog op `publish_status = pending` (52 AI); 17 bij
  Rick van Bergen, 11 bij Moniek Groothuis.

### 2026-10

- Adoptie: 12 leden met beschikbaarheid, 16 met intervals-koppeling, 9 met
  `wellness_opt_in`. 22 van de 38 leden in de laatste 7 dagen gezien, 29 in 31 dagen.
- Generaties in 31 dagen: 281 (268 gelukt, 13 mislukt). 163 daarvan vielen op
  11–13 september (bekende fout in de dagcheck). Sinds 14 september: 81 in 17 dagen.
- Cron-runs naar trigger: `stale_generation` 206, geen trigger (dagvoorstel
  overgeslagen) 123, `request` 3, `availability` 1. Naar status: 196 `completed`,
  135 `skipped`, 2 `failed`.
- Naleving op gepubliceerde schema's: 111 van 246 gereden (45%), 3 overgeslagen,
  27 open met een rit die dag, 105 open zonder rit.
- Trainer beoordeeld (`trainer_reviewed_at`): 81 van 82 bevestigde beoordelingen.
- Herzieningen: 320 afgeleide plannen (252 in 31 dagen), maximum 85 op één schema.
  2.323 van de 2.628 workoutrijen in 8 weken zijn vervangen.
- Weinig gebruikt: core 7 sessies ooit (3 in 31 dagen), logboek 0, zelf
  ingeplande ritten 18 (10 in 31 dagen), event-trainingen 48 (45 in 31 dagen),
  FTP-tests 3.
- Doelen zonder schema: 12 van 26. Tijd tot eerste schema: mediaan 8 uur; tot
  eerste gepubliceerde schema: mediaan 78 uur.
