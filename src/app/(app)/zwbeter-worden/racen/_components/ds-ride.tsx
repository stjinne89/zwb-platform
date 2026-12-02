// Waar je reed, uit een opname van de Director Sportif: naast de uitslag
// (plek en punten per sprint) en de rest van de race-analyse.

import Link from "next/link";
import { EmptyState, SectionHeader } from "@/components/app-ui";
import { ResponsiveTable } from "@/components/ui/responsive-table";
import { DS_SITUATIONS, withResults, type DsRideSummary, type DsSituation } from "@/lib/ds/ride-summary";
import { raceClock } from "@/lib/zrl-analysis/format";
import type { RiderSegment } from "@/lib/zrl-analysis/race";
import { DsUpload } from "./ds-upload";
import { Stat } from "./race-parts";
import { Term } from "./term";

const POWERUP_NAMES: Record<string, string> = {
  AERO: "Aerohelm",
  DRAFTBOOST: "Draft boost",
  LIGHTNESS: "Veer",
  NINJA: "Spook",
  UNDRAFTABLE: "Burrito",
  STEAMROLLER: "Stoomwals",
  ANVIL: "Aambeeld",
};

const pct = (value: number) => `${Math.round(value * 100)}%`;
const km = (value: number | null) => (value === null ? "—" : `km ${value.toFixed(1).replace(".", ",")}`);
const place = (p: { place: number; size: number } | null) => (p ? `${p.place}/${p.size}` : "—");

function SituationLabel({ situation }: { situation: DsSituation }) {
  if (situation === "in de box") return <>in de <Term id="box" /></>;
  if (situation === "rand van de box") return <>rand van de <Term id="box" /></>;
  return <>{situation}</>;
}

export function DsRide({
  zwiftEventId,
  summary,
  eventId,
  ownSegments,
}: {
  zwiftEventId: string;
  summary: DsRideSummary | null;
  /** Het kalenderevent, voor de racekaart; null bij een geplakte link. */
  eventId: string | null;
  ownSegments: RiderSegment[];
}) {
  if (!summary) {
    return (
      <section className="space-y-3">
        <SectionHeader title="Waar je reed" />
        <EmptyState action={<DsUpload zwiftEventId={zwiftEventId} eventId={eventId} />}>
          Nog geen opname van de{" "}
          <Link href="/hulp/wedstrijden#director-sportif" className="underline">
            Director Sportif
          </Link>
          .
        </EmptyState>
      </section>
    );
  }

  const total = Math.max(1, summary.totalS);
  const wheel = summary.seconds["in de box"] + summary.seconds["rand van de box"] + summary.seconds["achter het wiel"];
  const segments = withResults(summary.segments, ownSegments);
  const scoredRace = segments.some((s) => s.scored);
  const draft = summary.draft;

  return (
    <section className="space-y-4">
      <SectionHeader title="Waar je reed" />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat value={pct(wheel / total)} label="achter een wiel" />
        <Stat value={pct((summary.seconds["alleen"] + summary.seconds["op kop"]) / total)} label="alleen of op kop" />
        <Stat value={pct((summary.seconds["in de box"] + summary.seconds["rand van de box"]) / total)} label={<>in of aan de rand van de <Term id="box" /></>} />
        <Stat value={`${Math.round(summary.boxKj)} kJ`} label={<>kostte de <Term id="box" />, geschat</>} />
      </div>

      <ResponsiveTable
        columns={[
          { key: "situation", header: "Plek", cell: (s) => <SituationLabel situation={s} />, primary: true },
          { key: "time", header: "Tijd", cell: (s) => raceClock(summary.seconds[s] * 1000), align: "right" },
          { key: "share", header: "Deel", cell: (s) => pct(summary.seconds[s] / total), align: "right" },
        ]}
        rows={DS_SITUATIONS.filter((s) => summary.seconds[s] > 0)}
        rowKey={(s) => s}
      />

      {segments.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold">Sprints en klimmen</h3>
          <ResponsiveTable
            columns={[
              { key: "name", header: "Segment", cell: (s) => s.name, primary: true },
              { key: "before", header: "30 s ervoor", cell: (s) => place(s.before), align: "right" },
              { key: "banner", header: "Banner", cell: (s) => place(s.banner), align: "right" },
              { key: "line", header: "Streep", cell: (s) => place(s.line), align: "right" },
              { key: "watts", header: "Vermogen", cell: (s) => (s.watts === null ? "—" : `${s.watts} W`), align: "right" },
              { key: "result", header: "Uitslag", cell: (s) => (s.result ? `${s.result.falRank}/${s.result.of}` : "—"), align: "right" },
              ...(scoredRace
                ? [
                    {
                      key: "points",
                      header: "Punten",
                      cell: (s: (typeof segments)[number]) => (s.result ? s.result.falPoints + s.result.ftsPoints : "—"),
                      align: "right" as const,
                    },
                  ]
                : []),
            ]}
            rows={segments}
            rowKey={(s) => `${s.name}-${s.km}`}
            rowClassName={(s) => (s.kind === "kom" ? "bg-muted/40" : undefined)}
            minWidth={640}
          />
        </div>
      )}

      {summary.drops.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold">Gelost</h3>
          <ResponsiveTable
            columns={[
              { key: "where", header: "Waar", cell: (d) => `${km(d.km)} · ${raceClock(d.minute * 60000)}`, primary: true },
              { key: "group", header: "Groep", cell: (d) => d.groupSize, align: "right" },
              { key: "watts", header: "30 s ervoor", cell: (d) => (d.watts30 === null ? "—" : `${d.watts30} W`), align: "right" },
              { key: "draft", header: "Draft", cell: (d) => (d.draft30 === null ? "—" : `${d.draft30} W`), align: "right" },
              { key: "grade", header: "Helling", cell: (d) => (d.grade === null ? "—" : `${(d.grade * 100).toFixed(1).replace(".", ",")}%`), align: "right" },
              { key: "back", header: "Terug", cell: (d) => (d.backAfterS === null ? "nee" : `na ${d.backAfterS} s`), align: "right" },
            ]}
            rows={summary.drops}
            rowKey={(d) => String(d.minute)}
          />
        </div>
      )}

      {summary.powerups.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold">Powerups</h3>
          <ResponsiveTable
            columns={[
              { key: "name", header: "Powerup", cell: (p) => POWERUP_NAMES[p.powerup] ?? p.powerup, primary: true },
              { key: "where", header: "Waar", cell: (p) => km(p.km), align: "right" },
              { key: "before", header: "Plek ervoor", cell: (p) => place(p.before), align: "right" },
              { key: "after", header: "15 s later", cell: (p) => place(p.after), align: "right" },
            ]}
            rows={summary.powerups}
            rowKey={(p) => `${p.powerup}-${p.minute}`}
          />
        </div>
      )}

      {draft && (draft.near || draft.far) && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold">Draft</h3>
          <ResponsiveTable
            columns={[
              { key: "where", header: "Achter het wiel", cell: (r) => r.label, primary: true },
              { key: "shown", header: "Zwift toont", cell: (r) => pct(r.shown), align: "right" },
              { key: "got", header: <Term id="draftGot">Gemeten</Term>, cell: (r) => pct(r.got), align: "right" },
              { key: "seconds", header: "Seconden", cell: (r) => r.seconds, align: "right" },
            ]}
            rows={[
              ...(draft.near ? [{ label: "tot 2 m", ...draft.near }] : []),
              ...(draft.far ? [{ label: "3 tot 6 m", ...draft.far }] : []),
            ]}
            rowKey={(r) => r.label}
          />
        </div>
      )}

      <DsUpload zwiftEventId={zwiftEventId} eventId={eventId} replace />
    </section>
  );
}
