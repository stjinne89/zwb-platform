"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Maximize, Minimize, Play, RotateCcw, Shuffle } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DRAW_POWER_KEYS,
  drawPots,
  teamPowerMeans,
  type DrawPower,
  type DrawRider,
  type DrawTeam,
} from "@/lib/team-draw/draw";
import { cn } from "@/lib/utils";
import { resetDraw } from "../_actions";

// De show van de loting. De uitslag staat al vast (de server trok hem); hier
// wordt hij pot voor pot onthuld: de kaarten wisselen steeds trager van kant en
// landen dan bij hun team.

const TEAM_COLOR: Record<DrawTeam, string> = { a: "#3aa6b4", b: "#d9a54a" };
/** Steeds trager wisselen; samen ruim twee seconden. */
const SHUFFLE_STEPS = [110, 110, 120, 130, 150, 170, 200, 240, 290, 350, 430];
const LAND_MS = 900;

type Phase = "idle" | "shuffle" | "land";

const fmt = (zmap: number | null) => (zmap == null ? "–" : zmap.toFixed(2));

function mean(riders: DrawRider[]) {
  const known = riders.filter((rider) => rider.zmap != null);
  return known.length ? known.reduce((sum, rider) => sum + (rider.zmap ?? 0), 0) / known.length : null;
}

const POWER_SHORT: Record<(typeof DRAW_POWER_KEYS)[number], string> = { s15: "15s", m1: "1m", m2: "2m", m5: "5m", m20: "20m" };
const fmt1 = (value: number | null | undefined) => (value == null ? "–" : value.toFixed(1));

/** 15 s, 1, 2, 5 en 20 min in W/kg, in vijf kolommen; met `labels` de duur erboven. */
function PowerRow({ power, labels, className }: { power: DrawPower | null | undefined; labels?: boolean; className?: string }) {
  return (
    <div className={cn("grid grid-cols-5 gap-1 text-center tabular-nums", className)}>
      {DRAW_POWER_KEYS.map((key) => (
        <div key={key} className="min-w-0">
          {labels && <div className="text-[0.625rem] uppercase tracking-wide opacity-60">{POWER_SHORT[key]}</div>}
          <div>{fmt1(power?.[key])}</div>
        </div>
      ))}
    </div>
  );
}

function initials(name: string) {
  const parts = name.replace(/[^\p{L}\s'-]/gu, " ").trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts.at(-1)![0] : "")).toUpperCase() || "?";
}

/** Foto of kopman; zonder (verborgen of onbekend) de initialen. */
function Avatar({ url, name, size, ring }: { url: string | null | undefined; name: string; size: number; ring?: string }) {
  const style = { width: size, height: size, boxShadow: ring ? `0 0 0 2px ${ring}` : undefined };
  if (url) {
    // eslint-disable-next-line @next/next/no-img-element -- foto's en kopmannen komen van verschillende bronnen
    return <img src={url} alt="" className="shrink-0 rounded-full bg-white/10 object-cover" style={style} />;
  }
  // Een div: de tegels maken een ronde span recht (globals.css, pillen).
  return (
    <div
      aria-hidden
      className="inline-flex shrink-0 items-center justify-center rounded-full bg-white/10 font-semibold text-[#f3f2ea]/80"
      style={{ ...style, fontSize: size * 0.38 }}
    >
      {initials(name)}
    </div>
  );
}

function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function DrawShow({
  eventId,
  teamA,
  teamB,
  riders,
  avatars,
  power,
  startHidden,
  canReset,
}: {
  eventId: string;
  teamA: string;
  teamB: string;
  riders: DrawRider[];
  /** Per profiel de avatar; null = initialen. */
  avatars: Record<string, string | null>;
  /** Per profiel W/kg over 15 s, 1, 2, 5 en 20 min; null zonder bron. */
  power: Record<string, DrawPower | null>;
  startHidden: boolean;
  canReset: boolean;
}) {
  const router = useRouter();
  const pots = useMemo(() => drawPots(riders), [riders]);
  const [revealed, setRevealed] = useState(startHidden ? 0 : pots.length);
  const [phase, setPhase] = useState<Phase>("idle");
  const [flip, setFlip] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [pending, startTransition] = useTransition();
  const stageRef = useRef<HTMLDivElement>(null);
  const timers = useRef<number[]>([]);

  const done = revealed >= pots.length;
  const current = done ? null : pots[revealed];
  const shown = pots.slice(0, revealed).flatMap((pot) => pot.riders);
  const lastPot = revealed > 0 ? pots[revealed - 1].pot : null;

  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);

  useEffect(() => {
    const onChange = () => setFullscreen(document.fullscreenElement === stageRef.current);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const next = useCallback(() => {
    if (!current || phase !== "idle") return;
    const final = current.riders[0].team === "b";
    const land = () => {
      setFlip(final);
      setPhase("land");
      timers.current.push(
        window.setTimeout(() => {
          setRevealed((n) => n + 1);
          setPhase("idle");
          setFlip(false);
        }, LAND_MS),
      );
    };
    if (prefersReducedMotion()) return land();
    setPhase("shuffle");
    let at = 0;
    SHUFFLE_STEPS.forEach((step) => {
      at += step;
      timers.current.push(window.setTimeout(() => setFlip((f) => !f), at));
    });
    timers.current.push(window.setTimeout(land, at + 250));
  }, [current, phase]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "BUTTON"].includes(target.tagName)) return;
      if (event.key === " " || event.key === "Enter" || event.key === "ArrowRight") {
        event.preventDefault();
        next();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [next]);

  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void stageRef.current?.requestFullscreen?.();
  };

  const replay = () => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
    setPhase("idle");
    setFlip(false);
    setRevealed(0);
  };

  const redraw = () => {
    if (!window.confirm("Opnieuw loten? De huidige teams vervallen.")) return;
    startTransition(async () => {
      const result = await resetDraw(eventId);
      if (result.ok) {
        router.replace(`/events/${eventId}/loting`);
        router.refresh();
      }
    });
  };

  // Kant van een kaart in de arena: -1 links (team 1), 1 rechts (team 2).
  const sideOf = (index: number) => {
    const left = index === 0 ? !flip : flip;
    return left ? -1 : 1;
  };

  return (
    <div className="space-y-3">
      <div
        ref={stageRef}
        className={cn(
          "relative overflow-hidden rounded-md bg-[#061c22] text-[#f3f2ea]",
          fullscreen ? "flex h-full flex-col justify-center p-10" : "p-4 sm:p-6",
        )}
      >
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-60"
          style={{
            background: `radial-gradient(60% 80% at 0% 0%, ${TEAM_COLOR.a}22, transparent 70%), radial-gradient(60% 80% at 100% 100%, ${TEAM_COLOR.b}22, transparent 70%)`,
          }}
        />
        {done && phase === "idle" && revealed > 0 && <Confetti />}

        <div className="relative grid grid-cols-2 gap-3 sm:grid-cols-[1fr_minmax(15rem,1.1fr)_1fr] sm:gap-6">
          <TeamColumn team="a" name={teamA} riders={shown} avatars={avatars} power={power} lastPot={lastPot} big={fullscreen} />

          <div className="order-first col-span-2 flex min-h-56 flex-col items-center justify-center gap-4 sm:order-none sm:col-span-1">
            {current ? (
              <>
                <div className="text-center">
                  <div className="text-xs font-semibold uppercase tracking-[0.2em] text-[#f3f2ea]/60">
                    Pot {current.pot} van {pots.length}
                  </div>
                </div>
                <div className="relative h-52 w-full max-w-sm">
                  {current.riders.map((rider, index) => {
                    const side = phase === "idle" ? (current.riders.length === 1 ? 0 : index === 0 ? -1 : 1) : sideOf(index);
                    const landed = phase === "land";
                    return (
                      <div
                        key={rider.profileId}
                        className="absolute left-1/2 top-1/2 w-44 transition-transform ease-out motion-reduce:transition-none"
                        style={{
                          transform: `translate(calc(-50% + ${side * 5.75}rem), -50%) scale(${landed ? 1.06 : 1}) rotate(${phase === "shuffle" ? side * 3 : 0}deg)`,
                          transitionDuration: phase === "shuffle" ? "140ms" : "380ms",
                        }}
                      >
                        <div
                          className="rounded-md border px-3 py-3 text-center shadow-lg transition-colors duration-300"
                          style={{
                            background: landed ? TEAM_COLOR[rider.team ?? "a"] : "#0d2a32",
                            borderColor: landed ? TEAM_COLOR[rider.team ?? "a"] : "rgb(255 255 255 / 0.15)",
                            color: landed ? "#061c22" : undefined,
                          }}
                        >
                          <div className="mb-2 flex justify-center">
                            <Avatar
                              url={avatars[rider.profileId]}
                              name={rider.name}
                              size={56}
                              ring={landed ? "#061c22" : "rgb(255 255 255 / 0.25)"}
                            />
                          </div>
                          <div className="truncate text-base font-semibold leading-tight">{rider.name}</div>
                          <div className="mt-1 text-sm tabular-nums opacity-75">zMAP {fmt(rider.zmap)}</div>
                          <PowerRow power={power[rider.profileId]} labels className="mt-2 text-xs font-semibold" />
                        </div>
                      </div>
                    );
                  })}
                </div>
                <Button
                  type="button"
                  size="lg"
                  onClick={next}
                  disabled={phase !== "idle"}
                  className="min-w-40 bg-[#d9a54a] text-[#061c22] hover:bg-[#e6b660]"
                >
                  <Shuffle />
                  {phase === "idle" ? `Trek pot ${current.pot}` : "Loten…"}
                </Button>
              </>
            ) : (
              <div className="animate-in fade-in zoom-in-95 text-center duration-500">
                <div className="text-xs font-semibold uppercase tracking-[0.2em] text-[#f3f2ea]/60">De teams staan</div>
                <div className="mt-2 text-3xl font-light leading-tight sm:text-4xl">
                  <div style={{ color: TEAM_COLOR.a }}>{teamA}</div>
                  <div className="my-1 text-base uppercase tracking-[0.2em] text-[#f3f2ea]/50">vs</div>
                  <div style={{ color: TEAM_COLOR.b }}>{teamB}</div>
                </div>
              </div>
            )}
          </div>

          <TeamColumn team="b" name={teamB} riders={shown} avatars={avatars} power={power} lastPot={lastPot} big={fullscreen} />
        </div>

        <button
          type="button"
          onClick={toggleFullscreen}
          aria-label={fullscreen ? "Volledig scherm sluiten" : "Volledig scherm"}
          className="absolute right-2 top-2 inline-flex size-9 items-center justify-center rounded-md text-[#f3f2ea]/60 hover:bg-white/10 hover:text-[#f3f2ea]"
        >
          {fullscreen ? <Minimize className="size-4" /> : <Maximize className="size-4" />}
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        {revealed > 0 && (
          <Button type="button" variant="outline" size="sm" onClick={replay} disabled={phase !== "idle"}>
            <Play />
            Afspelen
          </Button>
        )}
        {canReset && (
          <Button type="button" variant="outline" size="sm" onClick={redraw} disabled={pending}>
            <RotateCcw />
            Opnieuw loten
          </Button>
        )}
      </div>
    </div>
  );
}

function TeamColumn({
  team,
  name,
  riders,
  avatars,
  power,
  lastPot,
  big,
}: {
  team: DrawTeam;
  name: string;
  riders: DrawRider[];
  avatars: Record<string, string | null>;
  power: Record<string, DrawPower | null>;
  lastPot: number | null;
  big: boolean;
}) {
  const own = riders.filter((rider) => rider.team === team);
  const avg = mean(own);
  return (
    <section className={cn("min-w-0", team === "b" && "text-right")}>
      <div className="h-1 rounded-full" style={{ background: TEAM_COLOR[team] }} />
      <h2 className={cn("mt-2 truncate font-semibold leading-tight", big ? "text-3xl" : "text-lg sm:text-xl")} style={{ color: TEAM_COLOR[team] }}>
        {name}
      </h2>
      <div className={cn("flex items-baseline gap-2", team === "b" && "justify-end")}>
        <span className={cn("font-light tabular-nums", big ? "text-6xl" : "text-4xl")}>{fmt(avg)}</span>
        <span className="text-xs uppercase tracking-wide text-[#f3f2ea]/60">zMAP gem.</span>
      </div>
      <PowerRow
        power={own.length ? teamPowerMeans(own, power) : null}
        labels
        className={cn("mt-2 rounded-sm bg-white/5 py-1 font-semibold", big ? "text-lg" : "text-sm")}
      />
      <ol className={cn("mt-3 space-y-1.5", big && "text-xl")}>
        {own.map((rider) => (
          <li
            key={rider.profileId}
            className={cn(
              "rounded-sm bg-white/5 px-2 py-1.5",
              rider.pot === lastPot &&
                (team === "a" ? "animate-in fade-in slide-in-from-right-8" : "animate-in fade-in slide-in-from-left-8"),
              "duration-500",
            )}
          >
            <div className={cn("flex items-center gap-2", team === "b" && "flex-row-reverse")}>
              <Avatar url={avatars[rider.profileId]} name={rider.name} size={big ? 40 : 28} ring={TEAM_COLOR[team]} />
              <span className="min-w-0 flex-1 truncate">{rider.name}</span>
              <span className="tabular-nums text-[#f3f2ea]/60">{fmt(rider.zmap)}</span>
            </div>
            <PowerRow power={power[rider.profileId]} className={cn("mt-1 text-[#f3f2ea]/60", big ? "text-base" : "text-xs")} />
          </li>
        ))}
      </ol>
    </section>
  );
}

const CONFETTI = Array.from({ length: 36 }, (_, i) => ({
  left: (i * 37) % 100,
  delay: (i % 9) * 0.18,
  duration: 2.4 + (i % 5) * 0.35,
  color: i % 3 === 0 ? TEAM_COLOR.a : i % 3 === 1 ? TEAM_COLOR.b : "#f3f2ea",
  rotate: (i * 47) % 360,
}));

function Confetti() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden motion-reduce:hidden">
      {CONFETTI.map((piece, i) => (
        <span
          key={i}
          className="draw-confetti absolute top-0 block h-3 w-1.5 rounded-[1px]"
          style={{
            left: `${piece.left}%`,
            background: piece.color,
            animationDelay: `${piece.delay}s`,
            animationDuration: `${piece.duration}s`,
            transform: `rotate(${piece.rotate}deg)`,
          }}
        />
      ))}
    </div>
  );
}
