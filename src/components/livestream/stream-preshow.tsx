"use client";

import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { DRAW_POWER_KEYS, DRAW_POWER_LABELS, drawPots, type DrawPower, type DrawTeam } from "@/lib/team-draw/draw";
import {
  RIDERS_INTRO_MS,
  RIDER_MS,
  clockLabel,
  drawFrame,
  preshowFrame,
  segmentsFor,
  type LadderPreshow,
  type Preshow,
  type PreshowRider,
  type ZrlPreshow,
} from "@/lib/youtube-live/preshow";

// Het voorprogramma over de hele overlay (1920×1080, het kader zoomt mee):
// thumbnail, loting, renners en verwachte uitslag, op de klok (preshow.ts).
// Bij de ZRL ons team, de verwachte top 5 en de verwachte uitslag van de ploegen.
// Een herlaadbeurt van de overlay houdt dit onderdeel staan; de klok loopt door.

const TEAM_COLOR: Record<DrawTeam, string> = { a: "#3aa6b4", b: "#d9a54a" };
const INK = "#f3f2ea";
const GROUND = "#061c22";

const fmt2 = (value: number | null | undefined) => (value == null ? "–" : value.toFixed(2));
const fmt1 = (value: number | null | undefined) => (value == null ? "–" : value.toFixed(1));

function initials(name: string) {
  const parts = name.replace(/[^\p{L}\s'-]/gu, " ").trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts.at(-1)![0] : "")).toUpperCase() || "?";
}

function Face({ rider, size, ring }: { rider: Pick<PreshowRider, "avatar" | "name">; size: number; ring?: string }) {
  const style: CSSProperties = { width: size, height: size, boxShadow: ring ? `0 0 0 ${Math.max(2, size / 30)}px ${ring}` : undefined };
  if (rider.avatar) {
    // eslint-disable-next-line @next/next/no-img-element -- foto's en kopmannen komen van verschillende bronnen
    return <img src={rider.avatar} alt="" className="shrink-0 rounded-full bg-white/10 object-cover" style={style} />;
  }
  return (
    <div
      aria-hidden
      className="flex shrink-0 items-center justify-center rounded-full bg-white/10 font-semibold"
      style={{ ...style, fontSize: size * 0.38, color: `${INK}cc` }}
    >
      {initials(rider.name)}
    </div>
  );
}

function PowerTiles({ power, size }: { power: DrawPower | null; size: "lg" | "sm" }) {
  return (
    <div className="grid grid-cols-5" style={{ gap: size === "lg" ? 16 : 6 }}>
      {DRAW_POWER_KEYS.map((key) => (
        <div key={key} className="bg-white/[0.06] text-center" style={{ padding: size === "lg" ? "14px 8px" : "4px 2px" }}>
          <div className="uppercase tracking-[0.12em]" style={{ fontSize: size === "lg" ? 20 : 12, color: `${INK}99` }}>
            {DRAW_POWER_LABELS[key]}
          </div>
          <div className="font-semibold tabular-nums" style={{ fontSize: size === "lg" ? 54 : 20, lineHeight: 1.1 }}>
            {fmt1(power?.[key])}
          </div>
        </div>
      ))}
    </div>
  );
}

export function StreamPreshow({ preshow, clockOffsetMs = 0 }: { preshow: Preshow; clockOffsetMs?: number }) {
  // Alleen de eerste afwijking telt: ?t= in een test zet de klok één keer.
  const [offset] = useState(clockOffsetMs);
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now() + offset);
    tick();
    const id = window.setInterval(tick, 100);
    return () => window.clearInterval(id);
  }, [offset]);

  const pots = useMemo(
    () =>
      preshow.kind === "ladder" && preshow.draw
        ? drawPots(preshow.riders.map((r) => ({ ...r, profileId: r.key, zwiftId: "", pot: r.pot ?? 1 })))
        : [],
    [preshow],
  );
  const segments = useMemo(() => segmentsFor(preshow, pots.length), [preshow, pots.length]);
  if (now === null) return null;
  const frame = preshowFrame(preshow.startAt, now, segments);
  if (!frame) return null;

  return (
    <div className="absolute inset-0 z-50 overflow-hidden" style={{ background: GROUND, color: INK }}>
      {frame.part === "thumbnail" ? (
        <Thumbnail preshow={preshow} untilStart={preshow.startAt - now} />
      ) : (
        <>
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0"
            style={{
              background: `radial-gradient(55% 70% at 0% 0%, ${TEAM_COLOR.a}2e, transparent 70%), radial-gradient(55% 70% at 100% 100%, ${TEAM_COLOR.b}2e, transparent 70%)`,
            }}
          />
          <div key={frame.part} className="animate-in fade-in absolute inset-0 duration-700">
            {frame.part === "draw" && preshow.kind === "ladder" && <DrawPart preshow={preshow} pots={pots} at={frame.at} />}
            {frame.part === "riders" && <RidersPart preshow={preshow} at={frame.at} />}
            {frame.part === "forecast" && preshow.kind === "ladder" && <ForecastPart preshow={preshow} />}
            {frame.part === "top" && preshow.kind === "zrl" && <TopPart preshow={preshow} />}
            {frame.part === "teams" && preshow.kind === "zrl" && <TeamsPart preshow={preshow} />}
          </div>
          <div
            className="absolute right-12 top-10 flex items-baseline gap-3 uppercase tracking-[0.2em]"
            style={{ fontSize: 22, color: `${INK}b3` }}
          >
            <span>{preshow.label}</span>
            <span className="font-semibold tabular-nums tracking-normal" style={{ fontSize: 34, color: INK }}>
              {clockLabel(frame.untilStart)}
            </span>
          </div>
        </>
      )}
    </div>
  );
}

function Thumbnail({ preshow, untilStart }: { preshow: Preshow; untilStart: number }) {
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element -- de thumbnail is een PNG-route */}
      <img src={preshow.thumbnail} alt="" className="absolute inset-0 h-full w-full object-cover" />
      <div
        className="absolute bottom-12 right-12 flex items-baseline gap-4 px-8 py-4 uppercase tracking-[0.2em]"
        style={{ background: `${GROUND}e6`, fontSize: 24 }}
      >
        <span style={{ color: `${INK}b3` }}>Starts in</span>
        <span className="font-semibold tabular-nums tracking-normal" style={{ fontSize: 56, lineHeight: 1 }}>
          {clockLabel(untilStart)}
        </span>
      </div>
    </>
  );
}

function Heading({ kicker, children }: { kicker: string; children?: React.ReactNode }) {
  return (
    <header className="absolute left-16 top-10">
      <div className="uppercase tracking-[0.25em]" style={{ fontSize: 22, color: `${INK}99` }}>
        {kicker}
      </div>
      {children}
    </header>
  );
}

function TeamTitle({ preshow }: { preshow: Preshow }) {
  if (preshow.kind === "zrl") {
    return (
      <div className="mt-1 font-light" style={{ fontSize: 44, lineHeight: 1.15, color: TEAM_COLOR.a }}>
        {preshow.team}
      </div>
    );
  }
  return (
    <div className="mt-1 font-light" style={{ fontSize: 44, lineHeight: 1.15 }}>
      <span style={{ color: TEAM_COLOR.a }}>{preshow.teamA}</span>
      <span className="mx-4 uppercase tracking-[0.2em]" style={{ fontSize: 22, color: `${INK}80` }}>
        vs
      </span>
      <span style={{ color: TEAM_COLOR.b }}>{preshow.teamB}</span>
    </div>
  );
}

function mean(values: Array<number | null | undefined>) {
  const known = values.filter((v): v is number => v != null);
  return known.length ? known.reduce((sum, v) => sum + v, 0) / known.length : null;
}

function DrawPart({ preshow, pots, at }: { preshow: LadderPreshow; pots: ReturnType<typeof drawPots>; at: number }) {
  const byKey = new Map(preshow.riders.map((rider) => [rider.key, rider]));
  const frame = drawFrame(
    at,
    pots.map((pot) => pot.riders[0].team === "b"),
  );
  const revealed = frame.stage === "intro" ? 0 : frame.revealed;
  const shown = pots.slice(0, revealed).flatMap((pot) => pot.riders.map((r) => byKey.get(r.profileId)!));
  const current = frame.stage === "pot" ? pots[frame.index] : null;
  const lastPot = revealed > 0 ? pots[revealed - 1].pot : null;

  return (
    <>
      <Heading kicker="The draw">
        <TeamTitle preshow={preshow} />
      </Heading>
      <div className="absolute inset-x-16 bottom-12 top-[220px] grid grid-cols-[520px_1fr_520px] gap-10">
        <DrawColumn team="a" name={preshow.teamA} riders={shown} lastPot={lastPot} />
        <div className="flex flex-col items-center justify-center">
          {frame.stage === "intro" && (
            <div className="animate-in fade-in zoom-in-95 text-center duration-700">
              <div className="uppercase tracking-[0.25em]" style={{ fontSize: 26, color: `${INK}99` }}>
                {pots.length} pots · {preshow.riders.length} riders
              </div>
              <div className="mt-4 font-light" style={{ fontSize: 64 }}>
                Pairs by zMAP
              </div>
            </div>
          )}
          {current && frame.stage === "pot" && (
            <>
              <div className="uppercase tracking-[0.25em]" style={{ fontSize: 26, color: `${INK}99` }}>
                Pot {current.pot} of {pots.length}
              </div>
              <div className="relative mt-6 h-[440px] w-full">
                {current.riders.map((r, index) => {
                  const rider = byKey.get(r.profileId)!;
                  const single = current.riders.length === 1;
                  const left = index === 0 ? !frame.flip : frame.flip;
                  const side = single && frame.step === "shuffle" ? 0 : left ? -1 : 1;
                  const landed = frame.step !== "shuffle";
                  const color = TEAM_COLOR[rider.team];
                  return (
                    <div
                      key={r.profileId}
                      className="absolute left-1/2 top-1/2 w-[300px] transition-transform ease-out"
                      style={{
                        transform: `translate(calc(-50% + ${side * 175}px), -50%) scale(${landed ? 1.05 : 1}) rotate(${frame.step === "shuffle" ? side * 3 : 0}deg)`,
                        transitionDuration: frame.step === "shuffle" ? "140ms" : "380ms",
                      }}
                    >
                      <div
                        className="border-2 px-5 py-6 text-center transition-colors duration-300"
                        style={{
                          background: landed ? color : "#0d2a32",
                          borderColor: landed ? color : "rgb(255 255 255 / 0.15)",
                          color: landed ? GROUND : undefined,
                        }}
                      >
                        <div className="mb-4 flex justify-center">
                          <Face rider={rider} size={128} ring={landed ? GROUND : "rgb(255 255 255 / 0.25)"} />
                        </div>
                        <div className="truncate font-semibold" style={{ fontSize: 32, lineHeight: 1.15 }}>
                          {rider.name}
                        </div>
                        <div className="mt-1 tabular-nums opacity-75" style={{ fontSize: 24 }}>
                          zMAP {fmt2(rider.zmap)}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
          {frame.stage === "final" && (
            <div className="animate-in fade-in zoom-in-95 text-center duration-700">
              <div className="uppercase tracking-[0.25em]" style={{ fontSize: 26, color: `${INK}99` }}>
                The teams
              </div>
              <div className="mt-4 font-light" style={{ fontSize: 60, lineHeight: 1.15 }}>
                <div style={{ color: TEAM_COLOR.a }}>{preshow.teamA}</div>
                <div className="my-2 uppercase tracking-[0.2em]" style={{ fontSize: 26, color: `${INK}80` }}>
                  vs
                </div>
                <div style={{ color: TEAM_COLOR.b }}>{preshow.teamB}</div>
              </div>
            </div>
          )}
        </div>
        <DrawColumn team="b" name={preshow.teamB} riders={shown} lastPot={lastPot} />
      </div>
    </>
  );
}

function DrawColumn({ team, name, riders, lastPot }: { team: DrawTeam; name: string; riders: PreshowRider[]; lastPot: number | null }) {
  const own = riders.filter((rider) => rider.team === team);
  const avg = mean(own.map((rider) => rider.zmap));
  return (
    <section className={team === "b" ? "text-right" : undefined}>
      <div className="h-2" style={{ background: TEAM_COLOR[team] }} />
      <div className="mt-3 truncate font-semibold" style={{ fontSize: 34, color: TEAM_COLOR[team] }}>
        {name}
      </div>
      <div className={`flex items-baseline gap-3 ${team === "b" ? "justify-end" : ""}`}>
        <span className="font-light tabular-nums" style={{ fontSize: 76, lineHeight: 1.05 }}>
          {fmt2(avg)}
        </span>
        <span className="uppercase tracking-[0.15em]" style={{ fontSize: 18, color: `${INK}99` }}>
          zMAP avg
        </span>
      </div>
      <ol className="mt-4 space-y-2">
        {own.map((rider) => (
          <li
            key={rider.key}
            className={`bg-white/[0.06] px-3 py-2 ${rider.pot === lastPot ? (team === "a" ? "animate-in fade-in slide-in-from-right-8 duration-500" : "animate-in fade-in slide-in-from-left-8 duration-500") : ""}`}
          >
            <div className={`flex items-center gap-3 ${team === "b" ? "flex-row-reverse" : ""}`} style={{ fontSize: 26 }}>
              <Face rider={rider} size={52} ring={TEAM_COLOR[team]} />
              <span className="min-w-0 flex-1 truncate">{rider.name}</span>
              <span className="tabular-nums" style={{ color: `${INK}99` }}>
                {fmt2(rider.zmap)}
              </span>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

function RidersPart({ preshow, at }: { preshow: Preshow; at: number }) {
  const index = at < RIDERS_INTRO_MS ? -1 : Math.min(preshow.riders.length - 1, Math.floor((at - RIDERS_INTRO_MS) / RIDER_MS));
  const rider = index >= 0 ? preshow.riders[index] : null;
  return (
    <>
      <Heading kicker={preshow.kind === "zrl" ? "Our team" : "The riders"}>
        <TeamTitle preshow={preshow} />
      </Heading>
      {rider ? (
        <div key={rider.key} className="animate-in fade-in slide-in-from-right-12 absolute inset-x-16 bottom-[110px] top-[200px] flex items-center gap-20 duration-700">
          <Face rider={rider} size={440} ring={TEAM_COLOR[rider.team]} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-4 uppercase tracking-[0.2em]" style={{ fontSize: 28, color: TEAM_COLOR[rider.team] }}>
              <span className="inline-block h-4 w-16" style={{ background: TEAM_COLOR[rider.team] }} />
              {preshow.kind === "zrl" ? preshow.team : rider.team === "a" ? preshow.teamA : preshow.teamB}
            </div>
            <div className="mt-3 truncate font-semibold" style={{ fontSize: 104, lineHeight: 1.05 }}>
              {rider.name}
            </div>
            {rider.zmap != null && (
              <div className="mt-3 flex items-baseline gap-4">
                <span className="font-light tabular-nums" style={{ fontSize: 84, lineHeight: 1 }}>
                  {fmt2(rider.zmap)}
                </span>
                <span className="uppercase tracking-[0.15em]" style={{ fontSize: 24, color: `${INK}99` }}>
                  zMAP W/kg
                </span>
              </div>
            )}
            <div className="mt-8">
              <div className="mb-2 uppercase tracking-[0.15em]" style={{ fontSize: 20, color: `${INK}99` }}>
                Best power · W/kg
              </div>
              <PowerTiles power={rider.power} size="lg" />
            </div>
          </div>
        </div>
      ) : (
        <div className="animate-in fade-in zoom-in-95 absolute inset-0 flex items-center justify-center text-center duration-700">
          <div>
            <div className="font-light" style={{ fontSize: 96 }}>
              {preshow.riders.length} riders
            </div>
            <div className="mt-4 uppercase tracking-[0.25em]" style={{ fontSize: 28, color: `${INK}99` }}>
              {preshow.kind === "zrl"
                ? preshow.team
                : `${preshow.riders.filter((r) => r.team === "a").length} vs ${preshow.riders.filter((r) => r.team === "b").length}`}
            </div>
          </div>
        </div>
      )}
      <div className="absolute inset-x-16 bottom-12 flex gap-3">
        {preshow.riders.map((r, i) => (
          <div
            key={r.key}
            className="h-2 flex-1 transition-opacity duration-500"
            style={{ background: TEAM_COLOR[r.team], opacity: i === index ? 1 : i < index ? 0.55 : 0.2 }}
          />
        ))}
      </div>
    </>
  );
}

function ForecastPart({ preshow }: { preshow: LadderPreshow }) {
  const forecast = preshow.forecast;
  if (!forecast) return null;
  const byKey = new Map(preshow.riders.map((rider) => [rider.key, rider]));
  const half = Math.ceil(forecast.rows.length / 2);
  const columns = forecast.rows.length > 7 ? [forecast.rows.slice(0, half), forecast.rows.slice(half)] : [forecast.rows];
  return (
    <>
      <Heading kicker="Expected result">
        <div className="mt-2 flex items-baseline gap-6 font-light" style={{ fontSize: 44 }}>
          <span style={{ color: TEAM_COLOR.a }}>{preshow.teamA}</span>
          <span className="font-semibold tabular-nums" style={{ fontSize: 72, lineHeight: 1 }}>
            {forecast.points.a} – {forecast.points.b}
          </span>
          <span style={{ color: TEAM_COLOR.b }}>{preshow.teamB}</span>
        </div>
      </Heading>
      <div className="absolute inset-x-16 top-[260px] flex gap-16">
        {columns.map((rows, c) => (
          <ol key={c} className="flex-1 space-y-3">
            {rows.map((row, i) => {
              const rider = byKey.get(row.key);
              return (
                <li
                  key={row.key}
                  className="animate-in fade-in slide-in-from-bottom-4 fill-mode-backwards flex items-center gap-5 bg-white/[0.06] px-5 py-2 duration-500"
                  style={{ animationDelay: `${(c * half + i) * 120}ms`, fontSize: 32 }}
                >
                  <span className="w-12 text-right font-light tabular-nums" style={{ color: `${INK}99` }}>
                    {row.place}
                  </span>
                  <span className="h-12 w-2" style={{ background: TEAM_COLOR[row.team ?? "a"] }} />
                  {rider && <Face rider={rider} size={56} ring={TEAM_COLOR[row.team ?? "a"]} />}
                  <span className="min-w-0 flex-1 truncate">{row.name}</span>
                  <span className="font-semibold tabular-nums">{row.points > 0 ? row.points : "–"}</span>
                </li>
              );
            })}
          </ol>
        ))}
      </div>
      <div className="absolute bottom-12 left-16 uppercase tracking-[0.15em]" style={{ fontSize: 20, color: `${INK}80` }}>
        Based on best power for this course
      </div>
    </>
  );
}

const BASIS_NOTE: Record<"velo" | "zrs", string> = {
  velo: "Based on ZwiftRacing rating",
  zrs: "Based on Zwift Racing Score",
};

function TopPart({ preshow }: { preshow: ZrlPreshow }) {
  return (
    <>
      <Heading kicker="Expected top 5">
        <TeamTitle preshow={preshow} />
      </Heading>
      <ol className="absolute inset-x-16 top-[230px] space-y-4">
        {preshow.top.map((rider, i) => (
          <li
            key={rider.key}
            className="animate-in fade-in slide-in-from-bottom-4 fill-mode-backwards flex items-center gap-8 px-8 py-4 duration-500"
            style={{
              animationDelay: `${i * 180}ms`,
              background: rider.own ? `${TEAM_COLOR.a}33` : "rgb(255 255 255 / 0.06)",
              boxShadow: rider.own ? `inset 6px 0 0 ${TEAM_COLOR.a}` : undefined,
            }}
          >
            <span className="w-16 text-right font-light tabular-nums" style={{ fontSize: 64, lineHeight: 1, color: `${INK}99` }}>
              {rider.place}
            </span>
            <Face rider={rider} size={88} ring={rider.own ? TEAM_COLOR.a : "rgb(255 255 255 / 0.25)"} />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold" style={{ fontSize: 48, lineHeight: 1.1 }}>
                {rider.name}
              </span>
              {rider.team && (
                <span className="block truncate uppercase tracking-[0.15em]" style={{ fontSize: 22, color: rider.own ? TEAM_COLOR.a : `${INK}99` }}>
                  {rider.team}
                </span>
              )}
            </span>
          </li>
        ))}
      </ol>
      {preshow.basis && (
        <div className="absolute bottom-12 left-16 uppercase tracking-[0.15em]" style={{ fontSize: 20, color: `${INK}80` }}>
          {BASIS_NOTE[preshow.basis]}
        </div>
      )}
    </>
  );
}

function TeamsPart({ preshow }: { preshow: ZrlPreshow }) {
  const half = Math.ceil(preshow.teams.length / 2);
  const columns = preshow.teams.length > 6 ? [preshow.teams.slice(0, half), preshow.teams.slice(half)] : [preshow.teams];
  const note = preshow.ttt ? "Based on 20-min W/kg of the strongest four" : preshow.basis ? BASIS_NOTE[preshow.basis] : null;
  return (
    <>
      <Heading kicker="Expected result">
        <TeamTitle preshow={preshow} />
      </Heading>
      <div className="absolute inset-x-16 top-[230px] flex gap-16">
        {columns.map((rows, c) => (
          <ol key={c} className="flex-1 space-y-3">
            {rows.map((team, i) => (
              <li
                key={team.key}
                className="animate-in fade-in slide-in-from-bottom-4 fill-mode-backwards flex items-center gap-5 px-5 py-3 duration-500"
                style={{
                  animationDelay: `${(c * half + i) * 120}ms`,
                  fontSize: 34,
                  background: team.own ? `${TEAM_COLOR.a}33` : "rgb(255 255 255 / 0.06)",
                  boxShadow: team.own ? `inset 6px 0 0 ${TEAM_COLOR.a}` : undefined,
                }}
              >
                <span className="w-12 text-right font-light tabular-nums" style={{ color: `${INK}99` }}>
                  {team.place}
                </span>
                <span className="min-w-0 flex-1 truncate" style={{ color: team.own ? TEAM_COLOR.a : undefined, fontWeight: team.own ? 600 : undefined }}>
                  {team.name}
                </span>
                <span className="tabular-nums" style={{ fontSize: 22, color: `${INK}80` }}>
                  {team.starters} riders
                </span>
                <span className="w-28 text-right font-semibold tabular-nums">
                  {preshow.ttt ? (team.strength != null ? team.strength.toFixed(2) : "–") : (team.points ?? "–")}
                </span>
              </li>
            ))}
          </ol>
        ))}
      </div>
      {note && (
        <div className="absolute bottom-12 left-16 uppercase tracking-[0.15em]" style={{ fontSize: 20, color: `${INK}80` }}>
          {note}
        </div>
      )}
    </>
  );
}
