import Link from "next/link";
import { notFound } from "next/navigation";
import { ThemeToggle } from "@/components/theme-toggle";
import { TegelsAgenda, type AgendaRow } from "@/components/tegels/agenda";
import { TegelsLinkGrid } from "@/components/tegels/link-grid";
import {
  BriljantTile,
  DashboardHeader,
  EventTile,
  LiveEventTile,
  LiveTogetherTile,
  StandingTile,
  TileRow,
  WorkoutTiles,
} from "@/components/tegels/vandaag";
import { seasonWarnings, type SeasonWarningInput } from "@/lib/training/season";
import { TegelsShell } from "../(app)/_components/tegels-shell";
import { TegelsAuthFrame } from "@/components/tegels/auth-frame";
import { AuthScreen } from "../(auth)/login/auth-screen";
import { SeasonRoad } from "../(app)/zwbeter-worden/jaarplan/_components/season-road";
import { SeasonStand } from "../(app)/zwbeter-worden/jaarplan/_components/season-stand";
import { DsSections } from "../(app)/ds/[eventId]/_components/ds-sections";
import { PageHeader } from "@/components/app-ui";
import { DS_VOORBEELD } from "./ds-voorbeeld";
import { LADDER_LIVE_VOORBEELD } from "./ladder-live-voorbeeld";
import { LOTING_VOORBEELD, voorprogrammaVoorbeeld, zrlVoorprogrammaVoorbeeld } from "./loting-voorbeeld";
import { StreamPreshow } from "@/components/livestream/stream-preshow";
import { DrawForecastCard } from "../(app)/events/[id]/_components/draw-forecast-card";
import { DrawShow } from "../(app)/events/[id]/loting/_components/draw-show";
import { DrawSetup } from "../(app)/events/[id]/loting/_components/draw-setup";
import { LadderLiveBoard } from "../(app)/events/[id]/live/_components/ladder-live-board";
import { WEEK_VOORBEELD } from "./weekoverzicht-voorbeeld";
import { WeekReviewPage } from "@/components/weekoverzicht/review-page";
import { WeekReviewDashboardLink } from "@/components/weekoverzicht/dashboard-link";
import { BokaalShell } from "@/components/bokaal/shell";
import { BokaalBoard } from "@/components/bokaal/board";
import { BOKAAL_ANSWERS, BOKAAL_NOW, BOKAAL_PLACED, BOKAAL_RACES } from "./bokaal-voorbeeld";
import { RecentBekersList } from "../(app)/dashboard/_components/recent-bekers";
import { FitnessTile } from "../(app)/dashboard/_components/training-status";
import { MemberResultTiles } from "../(app)/dashboard/_components/member-results";
import { ZWBEKERS_VOORBEELD } from "./zwbekers-voorbeeld";
import { BandendrukCard } from "../(app)/zwbeter-worden/materiaal/_components/bandendruk-card";
import { TireSetupForm } from "../(app)/mijn-garage/_components/tire-setup-form";
import { standaardSetup } from "@/lib/materiaal/bandendruk";

// De schermen van de app met voorbeelddata, zonder login. Alleen bij lokaal
// ontwikkelen: in productie bestaat deze pagina niet. Bedoeld om het uiterlijk
// te controleren zonder de productiedatabase; met echte data kijk je in de app
// zelf.

const SCREENS = ["vandaag", "kalender", "club", "jaarplan", "ds", "ladder-live", "weekoverzicht", "bokaal", "bandendruk", "inloggen"] as const;

// Bandendruk: een racefiets die is ingevuld, een gravelfiets die nog leeg is.
const BANDENDRUK_FIETSEN = [
  {
    id: "b1",
    label: "Canyon Aeroad",
    discipline: "race",
    setup: { ...standaardSetup("race"), achterGemetenMm: 29.5, voorGemetenMm: 29.5, bandType: "tubeless" as const, hookless: true },
  },
  { id: "b2", label: "Gravelfiets", discipline: "gravel", setup: null },
];

// Een jaar met alles erin: een lopend blok dat bijna afloopt, een vakantie waar
// nog trainingen in staan, een kamp, lege maanden en een A-doel ver weg.
const SEASON: SeasonWarningInput = {
  today: "2026-10-13",
  from: "2026-09-12",
  to: "2027-09-12",
  targets: [
    { id: "t1", title: "Ronde van Vlaanderen Cyclo", targetDate: "2027-03-14", priority: "b", eventId: null, goalId: null, note: null },
    { id: "t2", title: "La Marmotte", targetDate: "2027-07-04", priority: "a", eventId: null, goalId: "g1", note: "Met Jeroen en Sanne" },
    { id: "t3", title: "Clubkampioenschap tijdrit", targetDate: "2026-11-28", priority: "c", eventId: "e3", goalId: null, note: null },
  ],
  periods: [
    { id: "p1", title: "Herfstvakantie", startDate: "2026-10-17", endDate: "2026-10-25", kind: "rust", note: null, travelDays: [] },
    { id: "p2", title: "Drukke weken op het werk", startDate: "2026-12-07", endDate: "2026-12-18", kind: "rustig", note: null, travelDays: [] },
    { id: "p3", title: "Trainingskamp Mallorca", startDate: "2027-04-17", endDate: "2027-04-24", kind: "kamp", note: null, travelDays: ["2027-04-17", "2027-04-24"] },
  ],
  plans: [
    { rootId: "r1", title: "Basis winter", startDate: "2026-09-21", endDate: "2026-10-26", status: "published", goalId: "g1" },
  ],
  events: [
    { id: "e1", title: "ZRL ronde 3", type: "zrl", date: "2026-10-15", rsvp: "yes" },
    { id: "e2", title: "Clubrit Veluwezoom", type: "outdoor", date: "2026-11-15", rsvp: "maybe" },
    { id: "e3", title: "Clubkampioenschap tijdrit", type: "outdoor", date: "2026-11-28", rsvp: "yes" },
  ],
  plannedWorkoutDays: ["2026-10-19", "2026-10-21", "2026-10-24"],
};

const PAST: AgendaRow[] = [
  { key: "p1", href: "#", dateKey: "2026-10-06", color: { bg: "#3b82f6", ink: "#ffffff" }, day: "di", dayNumber: "6", title: "ZRL ronde 3", sub: "geweest · Zwift" },
  { key: "p2", href: "#", dateKey: "2026-10-10", color: { bg: "#3b82f6", ink: "#ffffff" }, day: "za", dayNumber: "10", title: "Clubrit Posbank", sub: "geweest · Velp" },
];

const UPCOMING: AgendaRow[] = [
  { key: "u1", href: "#", dateKey: "2026-10-12", color: { bg: "var(--tg-zwbeter)", ink: "var(--tg-paper)" }, day: "ma", dayNumber: "12", title: "Sweet spot 3 × 12 min", sub: "training · 75 min" },
  { key: "u2", href: "#", dateKey: "2026-10-13", color: { bg: "#ea580c", ink: "#ffffff" }, day: "di", dayNumber: "13", title: "ZRL ronde 4 · TTT", sub: "Zwift · 5 gaan mee", time: "19:45" },
  { key: "u3", href: "#", dateKey: "2026-10-14", color: { bg: "var(--tg-zwbeter)", ink: "var(--tg-paper)" }, day: "wo", dayNumber: "14", title: "Herstelrit", sub: "training · 45 min" },
  { key: "u4", href: "#", dateKey: "2026-10-15", color: { bg: "#ea580c", ink: "#ffffff" }, day: "do", dayNumber: "15", title: "Tour Ignite · etappe 3", sub: "Zwift", time: "20:00" },
  { key: "u5", href: "#", dateKey: "2026-10-16", color: { bg: "var(--tg-vandaag)", ink: "var(--tg-ink)" }, day: "vr", dayNumber: "16", title: "Verjaardag van Sanne" },
  { key: "u6", href: "#", dateKey: "2026-10-17", color: { bg: "#3b82f6", ink: "#ffffff" }, day: "za", dayNumber: "17", title: "Clubrit Veluwezoom", sub: "Rheden · 82 km · 12 gaan mee", time: "09:00" },
  { key: "u7", href: "#", dateKey: "2026-10-18", color: { bg: "#ea580c", ink: "#ffffff" }, day: "zo", dayNumber: "18", title: "Sunday Race Club", sub: "MyWhoosh", time: "10:45" },
  { key: "u8", href: "#", dateKey: "2026-11-15", color: { bg: "#3b82f6", ink: "#ffffff" }, day: "zo", dayNumber: "15", title: "Clubrit Veluwezoom", sub: "Rheden · 82 km", time: "09:00" },
  { key: "u9", href: "#", dateKey: "2026-11-28", color: { bg: "#3b82f6", ink: "#ffffff" }, day: "za", dayNumber: "28", title: "Clubkampioenschap tijdrit", sub: "Dronten", time: "13:00" },
  { key: "u10", href: "#", dateKey: "2027-01-03", color: { bg: "#3b82f6", ink: "#ffffff" }, day: "zo", dayNumber: "3", title: "Nieuwjaarsrit", sub: "Zwolle · 60 km", time: "11:00" },
];

export default async function OntwerpVoorbeeldPage({
  searchParams,
}: {
  searchParams: Promise<{ scherm?: string; t?: string; soort?: string }>;
}) {
  if (process.env.NODE_ENV === "production") notFound();
  const { scherm, t, soort } = await searchParams;

  // Het voorprogramma van de stream op 1920×1080, alsof de start over ?t= seconden is; ?soort=zrl voor de ZRL.
  if (scherm === "voorprogramma") {
    const seconds = Number(t ?? 300);
    const start = Date.parse("2026-12-09T19:00:00Z");
    return (
      <div className="relative bg-black" style={{ width: 1920, height: 1080 }}>
        <StreamPreshow
          preshow={soort === "zrl" ? zrlVoorprogrammaVoorbeeld(start) : voorprogrammaVoorbeeld(start)}
          clockOffsetMs={start - seconds * 1000 - new Date().getTime()}
        />
      </div>
    );
  }

  // Het weekoverzicht is een eigen register, los van de schil.
  if (scherm === "weekoverzicht") return <WeekReviewPage review={WEEK_VOORBEELD} preview />;

  // De inlogpagina zelf stuurt een ingelogde bezoeker door; hier is hij te zien.
  if (scherm === "inloggen") {
    return (
      <TegelsAuthFrame>
        <AuthScreen />
      </TegelsAuthFrame>
    );
  }

  return (
    <TegelsShell actions={<ThemeToggle />}>
      <div className="space-y-6">
        {scherm === "bandendruk" ? (
          <div className="space-y-4">
            <BandendrukCard fietsen={BANDENDRUK_FIETSEN} renKg={74} />
            <BandendrukCard fietsen={BANDENDRUK_FIETSEN} renKg={null} />
            <TireSetupForm bikeId="b1" setup={BANDENDRUK_FIETSEN[0].setup!} saved />
            <TireSetupForm bikeId="b2" setup={standaardSetup("gravel")} saved={false} />
          </div>
        ) : scherm === "bokaal" ? (
          <BokaalShell active="/voorzpwelbokaal">
            <BokaalBoard races={BOKAAL_RACES} placed={BOKAAL_PLACED} answers={BOKAAL_ANSWERS} joined balance={8} now={BOKAAL_NOW} />
          </BokaalShell>
        ) : scherm === "kalender" ? (
          <div className="tg-repeats-nav space-y-4">
            <h1 className="tg-display">Kalender</h1>
            <TegelsAgenda past={PAST} upcoming={UPCOMING} todayKey="2026-10-12" empty="Geen aankomende events of trainingen." />
          </div>
        ) : scherm === "club" ? (
          <div className="tg-repeats-nav space-y-5">
            <h1 className="tg-display">Club</h1>
            <TegelsLinkGrid
              place="club"
              links={["Leden", "Samen fietsen", "Teams", "Achievements", "Stats", "ZWB Segments", "ZWBlokken", "ZWBgame", "ZWB Omnium", "Sunday Race Club", "Polls"].map(
                (label) => ({ href: `#${label}`, label }),
              )}
            />
          </div>
        ) : scherm === "ds" ? (
          <div className="mx-auto max-w-3xl space-y-4">
            <PageHeader eyebrow="ZWB DS" title={DS_VOORBEELD.event.title} />
            <DsSections view={DS_VOORBEELD} />
          </div>
        ) : scherm === "loting" ? (
          <div className="mx-auto max-w-5xl space-y-4">
            <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">Loting · Beautiful Bandits vs A Band of Beauty&apos;s</h1>
            <DrawShow eventId="voorbeeld" teamA={LOTING_VOORBEELD.teamA} teamB={LOTING_VOORBEELD.teamB} riders={LOTING_VOORBEELD.riders} avatars={LOTING_VOORBEELD.avatars} power={LOTING_VOORBEELD.power} startHidden canReset />
            <DrawForecastCard
              forecast={voorprogrammaVoorbeeld(0).forecast!}
              teamA={LOTING_VOORBEELD.teamA}
              teamB={LOTING_VOORBEELD.teamB}
              drawn
            />
          </div>
        ) : scherm === "loting-kiezen" ? (
          <div className="mx-auto max-w-5xl space-y-4">
            <DrawSetup eventId="voorbeeld" teamA={LOTING_VOORBEELD.teamA} teamB={LOTING_VOORBEELD.teamB} candidates={LOTING_VOORBEELD.candidates} selected={LOTING_VOORBEELD.candidates.map((c) => c.profileId)} manualZmap={{}} />
          </div>
        ) : scherm === "ladder-live" ? (
          <div className="mx-auto max-w-2xl space-y-4">
            <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">Club Ladder: ZWBeasts – Voorbeeld Racing</h1>
            <LadderLiveBoard eventId="voorbeeld" initial={LADDER_LIVE_VOORBEELD} />
          </div>
        ) : scherm === "jaarplan" ? (
          <div className="max-w-2xl space-y-4">
            <h1 className="tg-display">Jaarplan</h1>
            <SeasonStand today={SEASON.today} targets={SEASON.targets} plans={SEASON.plans} />
            <SeasonRoad
              today={SEASON.today}
              from={SEASON.from}
              targets={SEASON.targets}
              periods={SEASON.periods}
              plans={SEASON.plans}
              events={SEASON.events}
              warnings={seasonWarnings(SEASON)}
              editable
            />
          </div>
        ) : (
          <div className="space-y-2">
            <DashboardHeader weekday="maandag" date="12 oktober" />
            <TileRow label="Mijn training">
              <WorkoutTiles
                workouts={[
                  {
                    id: "w1",
                    title: "Warming-up ZRL",
                    when: "vandaag",
                    today: true,
                    meta: "20 min · opbouw",
                    profile: [
                      { minutes: 8, pct: 55 },
                      { minutes: 6, pct: 75 },
                      { minutes: 3, pct: 105 },
                      { minutes: 3, pct: 55 },
                    ],
                  },
                  {
                    id: "w2",
                    title: "ZRL ronde 4 · TTT",
                    when: "vandaag",
                    today: true,
                    meta: "45 min · race",
                    event: { id: "1", parentId: null, time: "19:30" },
                  },
                ]}
              />
              <WeekReviewDashboardLink />
            </TileRow>
            <TileRow label="Mijn fitheid">
              <FitnessTile
                stats={[
                  { label: "Fitness", value: "62", sub: "CTL" },
                  { label: "Vorm", value: "+4", sub: "TSB" },
                  { label: "Herstel", value: "78", sub: "Vermoeid" },
                ]}
              />
              <BriljantTile
                briljant={{ points: 1840, level: "Saffier", color: "#0f52ba", next: { name: "Smaragd", toGo: 160 } }}
              />
            </TileRow>
            <TileRow label="Mijn events">
              <LiveEventTile
                event={{ id: "4", title: "Legacy Gravel", count: 2, riders: "Jij en Dirk", mine: true }}
              />
            </TileRow>
            <TileRow label="Overige events">
              <LiveTogetherTile live={{ count: 3, riders: "Anna, Bert en Carla", mine: false }} />
              <EventTile
                event={{ id: "2", title: "Tour Ignite · etappe 3", when: "do 15 okt", time: "20:00", place: "kalender" }}
              />
              <EventTile
                event={{ id: "3", title: "Clubrit Veluwezoom", when: "za 17 okt", time: "09:00", place: "kalender" }}
              />
            </TileRow>
            <TileRow label="Uitslagen">
              <StandingTile
                standing={{
                  href: "#",
                  team: "ZWB B1",
                  competition: "Zwift Racing League",
                  position: 3,
                  totalTeams: 12,
                  mine: true,
                  round: "ZRL ronde 4 · TTT",
                }}
              />
              <StandingTile
                standing={{
                  href: "#",
                  team: "ZWBeasts",
                  competition: "Ladder",
                  position: 0,
                  totalTeams: null,
                  round: "tegen Vikings Valgrind",
                  score: { ours: 28, theirs: 27, won: true },
                }}
              />
              <MemberResultTiles
                races={[
                  {
                    key: "r1",
                    href: "#",
                    title: "Tour Ignite · etappe 3",
                    startAt: "2026-10-08T18:00:00Z",
                    riders: 5,
                    best: [
                      { profileId: "", name: "Anna", rank: 4, label: "B" },
                      { profileId: "", name: "Bert", rank: 11, label: "C" },
                    ],
                  },
                ]}
              />
            </TileRow>
          </div>
        )}
        {(!scherm || scherm === "vandaag") && <RecentBekersList bekers={ZWBEKERS_VOORBEELD} />}
        <p className="flex flex-wrap gap-4 text-sm text-muted-foreground">
          Voorbeelddata.
          {SCREENS.map((screen) => (
            <Link key={screen} href={`/ontwerp-voorbeeld?scherm=${screen}`} className="underline">
              {screen}
            </Link>
          ))}
        </p>
      </div>
    </TegelsShell>
  );
}
