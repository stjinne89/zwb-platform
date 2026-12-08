import { notFound } from "next/navigation";
import { StreamOverlay, wantedTeams, zrlStatus } from "@/components/livestream/stream-overlay";
import { createAdminClient } from "@/lib/supabase/admin";
import { overlayInfo, overlayStatus, overlayTitle } from "@/lib/youtube-live/broadcast";
import { streamRoute } from "@/lib/youtube-live/event-route";
import { loadKopman } from "@/lib/youtube-live/kopman-store";
import { overlayStyle } from "@/lib/youtube-live/overlay-styles";
import { overlayCam, overlayHole, overlayLayout, overlayScale, overlaySize } from "@/lib/youtube-live/overlay-size";
import { overlayMode } from "@/lib/youtube-live/overlay-theme";
import { loadZrlLive } from "@/lib/zrl-live/snapshot";
import { loadLadderLive } from "@/lib/club-ladder/live-load";
import { ladderOverlayRows, ladderOverlayStatus } from "@/lib/club-ladder/live";
import { loadTeamDraw } from "@/lib/team-draw/load";
import { PRESHOW_FROM_MS, PRESHOW_UNTIL_MS } from "@/lib/youtube-live/preshow";
import { loadPreshow, loadZrlPreshow } from "@/lib/youtube-live/preshow-load";
import { StreamPreshow } from "@/components/livestream/stream-preshow";

// De OBS-overlay van één stream (0341). Openbaar, want OBS logt niet in; de
// link bevat alleen de id van de stream. event_streams is niet voor iedereen
// leesbaar, dus via de service-rol, en alleen titel, soort, route en schakelaar.
// Kader, logo en sponsors staan er altijd; de stand alleen bij een ZRL-race of
// ladderrace met de schakelaar aan. Elke 15 seconden ververst, dus de schakelaar werkt mee,
// net als de stijl en donker of licht (?style= en ?theme= voor een voorbeeld).
// ?preview: het voorbeeld in de stijlkeuze op de racepagina, zonder verversen
// en altijd op 1920×1080. Anders op de resolutie van de stream (0348). Bij een
// ultrawide Zwift-beeld (0359) de indeling met een balk boven en onder, ook in
// het voorbeeld; ?size= toont een andere maat. Met de webcamschakelaar (0373)
// een gat linksonder voor de webcam en een kortere stand; ?cam=1 of ?cam=0
// voor een voorbeeld. Bij een ladderrace of onderlinge wedstrijd sinds
// 2026-12-08 (en bij de ZRL) het voorprogramma over het hele kader (youtube-live/preshow.ts).

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function generateMetadata() {
  return { title: "Live — overlay", robots: { index: false, follow: false } };
}

type PageProps = {
  params: Promise<{ streamId: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

type StreamEvent = {
  id: string;
  title: string;
  type: string;
  start_at: string;
  end_at: string | null;
  distance_km: number | string | null;
  elevation_m: number | string | null;
  laps: number | null;
  zwift_route_id: number | null;
  parent_event_id: string | null;
  team_id: string | null;
  zwift_event_id: string | null;
};

type StreamRow = {
  profile_id: string;
  overlay_stand?: boolean | null;
  overlay_theme?: string | null;
  overlay_style?: string | null;
  overlay_size?: string | null;
  overlay_webcam?: boolean | null;
  events: StreamEvent | null;
};

export default async function StreamOverlayPage({ params, searchParams }: PageProps) {
  const { streamId } = await params;
  const query = (await searchParams) ?? {};
  const admin = createAdminClient();
  // "*" zodat de pagina ook werkt zolang 0341 nog niet is toegepast.
  const { data } = await admin
    .from("event_streams")
    .select(
      "*, events(id, title, type, start_at, end_at, distance_km, elevation_m, laps, zwift_route_id, parent_event_id, team_id, zwift_event_id)",
    )
    .eq("id", streamId)
    .maybeSingle();
  const stream = data as StreamRow | null;
  const event = stream?.events;
  if (!stream || !event) notFound();

  const route = await streamRoute(admin, event).catch(() => null);
  const distanceKm = route?.distanceKm ?? null;
  const info = overlayInfo({
    routeName: route?.routeName,
    laps: route?.laps ?? event.laps,
    distanceKm,
    elevationM: route?.elevationM,
  });
  const theme = overlayMode(query.theme ?? stream.overlay_theme);
  const look = overlayStyle(query.style ?? stream.overlay_style);
  const preview = query.preview !== undefined;
  const refreshSeconds = preview ? null : 15;
  // De resolutie van de stream (0348); het voorbeeld in de app blijft 1920 breed.
  const size = overlaySize(query.size ?? stream.overlay_size);
  const scale = preview ? 1 : overlayScale(size);
  // Ultrawide (0359): het gat over de volle breedte, de stand in de balk onder.
  const layout = overlayLayout(size);
  const wide = layout === "wide";
  // Ultrawide en het lagere kader (0378) zetten het gat zelf.
  const hole = layout !== "frame" ? overlayHole(size) : null;
  // De webcam (0373): het gat linksonder, de stand korter zodat hij erboven past.
  const webcam = query.cam !== undefined ? query.cam !== "0" : stream.overlay_webcam === true;
  const cam = webcam ? overlayCam(size) : null;
  // Bij het kader 10 rijen boven het 3:2-gat (keuze eigenaar 2026-11-26).
  const maxRows = wide ? (cam ? 8 : 10) : cam ? 10 : 15;
  const rows = Math.min(wantedTeams(query.teams), maxRows);
  // De eigen kopman van het lid (0347), alleen bij strip.
  const kopman = look === "strip" ? await loadKopman(admin, stream.profile_id) : null;
  const title = overlayTitle(event.title);
  const status = overlayStatus({ type: event.type, startAt: event.start_at, endAt: event.end_at, distanceKm, now: new Date() });

  // Een onderlinge wedstrijd met geloot teams (0387) telt als ladderrace.
  const draw =
    event.type !== "zrl" && event.type !== "ladder" && event.zwift_event_id
      ? await loadTeamDraw(admin, event.id).catch(() => null)
      : null;
  const friendly = Boolean(draw?.drawnAt);
  const isLadder = (event.type === "ladder" && Boolean(event.team_id && event.zwift_event_id)) || friendly;
  const isZrl = event.type === "zrl" && Boolean(event.team_id && event.zwift_event_id);

  // Het voorprogramma (2026-12-08): thumbnail, loting, renners en verwachte
  // uitslag tot een minuut voor de start; bij de ZRL ons team, de verwachte
  // top 5 en de verwachte uitslag van de ploegen. ?t=300 speelt het af alsof de start
  // over 300 seconden is, om te testen zonder geplande stream.
  const startAt = Date.parse(event.start_at);
  const realNow = new Date().getTime();
  const testSeconds = typeof query.t === "string" && /^\d{1,4}$/.test(query.t) ? Number(query.t) : null;
  const clockNow = testSeconds !== null ? startAt - testSeconds * 1000 : realNow;
  const untilStart = startAt - clockNow;
  const inPreshow = (isLadder || isZrl) && !preview && untilStart <= PRESHOW_FROM_MS && untilStart > PRESHOW_UNTIL_MS;

  const ladder =
    isLadder && (stream.overlay_stand !== false || inPreshow) ? await loadLadderLive(event.id, clockNow).catch(() => null) : null;
  const view = ladder?.status === "ok" ? ladder.view : null;
  const thumbnail = `/live/stream/${streamId}/thumbnail`;
  const preshowData = !inPreshow
    ? null
    : isZrl
      ? await loadZrlPreshow({ eventId: event.id, startAt, thumbnail }).catch(() => null)
      : await loadPreshow(admin, {
        startAt,
          thumbnail,
          routeId: event.zwift_route_id,
          laps: route?.laps ?? event.laps,
          draw: friendly ? draw : null,
          ladder: friendly ? null : view,
        }).catch(() => null);
  const preshow = preshowData ? <StreamPreshow preshow={preshowData} clockOffsetMs={clockNow - realNow} /> : null;

  const plain = <StreamOverlay title={title} status={status} info={info} theme={theme} look={look} route={route} stand={null} kopman={kopman} scale={scale} layout={layout} hole={hole} cam={cam} refreshSeconds={refreshSeconds} preshow={preshow} />;
  if (!isLadder && !isZrl) return plain;

  // Ladderrace: de score en de tien renners bij de laatste boog. Buiten het
  // venster van de live stand (een kwartier voor tot drie uur na de start) het kader zonder stand.
  if (isLadder) {
    if (stream.overlay_stand === false || !view) return plain;
    return (
      <StreamOverlay
        title={title}
        status={ladderOverlayStatus(view.live, view.event.startAt, view.fetchedAt, view.friendly ? "Friendly" : undefined)}
        info={info}
        theme={theme}
        look={look}
        route={route}
        stand={{ kind: "ladder", rows: ladderOverlayRows(view, rows) }}
        kopman={kopman}
        scale={scale}
        layout={layout}
        hole={hole}
        cam={cam}
        refreshSeconds={refreshSeconds}
        preshow={preshow}
      />
    );
  }

  const outcome = await loadZrlLive(event.id);
  if (outcome.status !== "ok") return plain;
  const zrl = outcome.view;
  return (
    <StreamOverlay
      title={title}
      status={zrlStatus(zrl)}
      info={info}
      theme={theme}
      look={look}
      route={route}
      stand={stream.overlay_stand !== false ? { view: zrl, teams: rows } : null}
      kopman={kopman}
      scale={scale}
      layout={layout}
      hole={hole}
      cam={cam}
      refreshSeconds={refreshSeconds}
      preshow={preshow}
    />
  );
}
