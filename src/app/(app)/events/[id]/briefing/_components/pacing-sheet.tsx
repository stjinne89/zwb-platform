// Het eigen pacingplan als racebriefje: tab "Mijn plan" op de racebriefing. Zelfde
// papier als het ploegbriefje (race-sheet.tsx), met de stukken uit de planner op
// het profiel en in de lijst. Alleen het lid zelf ziet dit; het gedeelde plaatje
// is daarom ook persoonlijk.

import { cn } from "@/lib/utils";
import { HAND_TEXT, HIGHLIGHT, INK, PaperTitle as Title, PENCIL, RED, RULE, SpiekPaper } from "@/components/spiekbriefje/paper";
import type { BriefingView, OwnBriefingRider } from "@/lib/race-briefing/load";
import { cleanRiderName, ROLE_LABELS } from "@/lib/race-briefing/field";
import { kmRange, sheetDuration, type PacingSheet, type PacingSheetRow } from "@/lib/pacing/sheet";
import { FORMAT_LABELS, POWERUP_LABELS } from "@/lib/pacing/zwift-setup";
import { ZWIFT_POWERUP_ICONS } from "@/lib/zwift/powerups";
import { ascentM, RouteSketch } from "./race-sheet";

const dateLabel = new Intl.DateTimeFormat("nl-NL", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Amsterdam" });
const nl = new Intl.NumberFormat("nl-NL", { maximumFractionDigits: 1 });
const nl2 = new Intl.NumberFormat("nl-NL", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function Target({ row }: { row: PacingSheetRow }) {
  if (row.kind === "neutral") return <span style={{ color: PENCIL }}>geneutraliseerd</span>;
  if (row.kind === "descent" && row.targetWkg === 0) return <span style={{ color: PENCIL }}>uitrollen</span>;
  return (
    <span className="whitespace-nowrap tabular-nums">
      <span className="font-bold">{row.watts} W</span> <span style={{ color: PENCIL }}>· {nl2.format(row.targetWkg)} · {row.effort.toLowerCase()}</span>
    </span>
  );
}

function SegmentRow({ row }: { row: PacingSheetRow }) {
  const accent = row.durationS !== null;
  const details = [
    kmRange(row),
    row.durationS !== null ? sheetDuration(row.durationS) : null,
    row.arrivalS !== null && accent ? `doorkomst ${sheetDuration(row.arrivalS)}` : null,
    row.position === "alone" ? "alleen" : row.position === "bunch" ? "in de groep" : null,
  ].filter(Boolean);
  return (
    <li className={cn("border-b py-1.5 leading-snug", RULE)}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <p className={cn(accent && "font-bold")}>
          {row.powerup && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={ZWIFT_POWERUP_ICONS[row.powerup]}
              alt={POWERUP_LABELS[row.powerup].toLowerCase()}
              title={POWERUP_LABELS[row.powerup]}
              width={20}
              height={20}
              className="mr-1 inline-block size-[1.3em] rounded-full object-cover align-[-0.3em]"
            />
          )}
          <span className={cn(accent && HIGHLIGHT)}>{row.label}</span>
        </p>
        <Target row={row} />
      </div>
      <p className="tabular-nums text-sm" style={{ color: PENCIL }}>
        {details.join(" · ")}
      </p>
      {row.rationale && <p className="text-sm">{row.rationale}</p>}
    </li>
  );
}

/** Je rol en de grens van de divisie, zoals op het ploegbriefje. */
function MeLines({ me }: { me: OwnBriefingRider }) {
  const role = me.captainRole ?? ROLE_LABELS[me.role].toLowerCase();
  const limits = me.limitWatts
    ? [me.limitWatts.zftp !== null ? `zFTP ${me.limitWatts.zftp} W` : null, me.limitWatts.zmap !== null ? `zMAP ${me.limitWatts.zmap} W` : null].filter(Boolean)
    : [];
  return (
    <>
      {role && (
        <li className={cn("border-b py-1 leading-snug", RULE)}>
          <span className="font-bold">rol</span> <span style={{ color: PENCIL }}>→</span> {role}
        </li>
      )}
      {limits.length > 0 && (
        <li className={cn("border-b py-1 leading-snug", RULE)}>
          <span className="font-bold">grens</span> <span style={{ color: PENCIL }}>→</span> blijf onder <span className="font-bold tabular-nums">{limits.join(" · ")}</span>
        </li>
      )}
    </>
  );
}

export function PacingSheetPaper({
  view,
  sheet,
  riderName,
  me,
  stale,
}: {
  view: BriefingView;
  sheet: PacingSheet;
  riderName: string;
  me: OwnBriefingRider | null;
  stale: string[];
}) {
  const loaded = view.route?.loaded ?? null;
  const meta = [
    cleanRiderName(riderName),
    sheet.format ? FORMAT_LABELS[sheet.format].toLowerCase() : null,
    loaded?.routeName,
    dateLabel.format(new Date(view.event.startAt)),
  ].filter(Boolean);
  const bike = sheet.bike ? [sheet.bike.frame ?? "Zwift Carbon", sheet.bike.wheels].filter(Boolean).join(" · ") : null;
  return (
    <SpiekPaper id="mijn-racebriefje" title="Mijn racebriefje">
      <p className="mt-2 text-sm" style={{ color: PENCIL }}>
        {meta.join(" · ")}
      </p>
      {stale.length > 0 && (
        <ul className="mt-2 space-y-0.5 leading-snug" style={{ color: RED }}>
          {stale.map((line) => (
            <li key={line} className="font-bold">
              Plan verouderd: {line}
            </li>
          ))}
        </ul>
      )}
      {loaded && (
        <div className="mt-3">
          <Title>
            Profiel{" "}
            <span className="text-sm font-normal tabular-nums" style={{ color: PENCIL }}>
              {nl.format(Math.round(loaded.route.totalKm * 10) / 10)} km · {ascentM(loaded.route.segments)} hm
            </span>
          </Title>
          <RouteSketch segments={loaded.route.segments} marks={sheet.marks} />
        </div>
      )}
      <div className="mt-4 grid gap-x-10 md:grid-cols-2">
        <div>
          <Title>Segmenten</Title>
          <ul className="mt-1">
            {sheet.rows.map((row, index) => (
              <SegmentRow key={`${row.startKm}-${index}`} row={row} />
            ))}
          </ul>
        </div>
        <div className="mt-4 space-y-4 md:mt-0">
          {sheet.strategy && (
            <div>
              <Title>Plan</Title>
              <p className={cn("mt-1 whitespace-pre-line leading-snug", HAND_TEXT)}>{sheet.strategy}</p>
            </div>
          )}
          {sheet.risks.length > 0 && (
            <div>
              <Title>Let op</Title>
              <ul className="mt-1">
                {sheet.risks.map((risk) => (
                  <li key={risk} className={cn("border-b py-1 leading-snug", RULE)}>
                    {risk}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div>
            <Title>Onthouden</Title>
            <ul className="mt-1">
              {sheet.avgWatts !== null && (
                <li className={cn("border-b py-1 leading-snug tabular-nums", RULE)}>
                  <span className="font-bold">gemiddeld</span> <span style={{ color: PENCIL }}>→</span>{" "}
                  <span className={HIGHLIGHT} style={{ color: INK }}>
                    {sheet.avgWatts} W
                  </span>
                  {sheet.avgWkg !== null && ` · ${nl2.format(sheet.avgWkg)} w/kg`}
                  {sheet.totalSeconds !== null && ` · ${sheetDuration(sheet.totalSeconds)}`}
                </li>
              )}
              {sheet.startCapWatts !== null && (
                <li className={cn("border-b py-1 leading-snug tabular-nums", RULE)}>
                  <span className="font-bold">start</span> <span style={{ color: PENCIL }}>→</span> niet boven <span className="font-bold">{sheet.startCapWatts} W</span>
                </li>
              )}
              {me && <MeLines me={me} />}
              {bike && (
                <li className={cn("border-b py-1 leading-snug", RULE)}>
                  <span className="font-bold">fiets</span> <span style={{ color: PENCIL }}>→</span> {bike}
                </li>
              )}
            </ul>
          </div>
        </div>
      </div>
    </SpiekPaper>
  );
}
