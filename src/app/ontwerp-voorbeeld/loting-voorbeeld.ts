import { drawTeams, friendlyPoints, type DrawCandidate, type DrawPower } from "@/lib/team-draw/draw";
import { preshowForecast, type LadderPreshow, type PreshowRider, type ZrlPreshow } from "@/lib/youtube-live/preshow";

// Voorbeeldloting voor /ontwerp-voorbeeld?scherm=loting; verzonnen namen.
const NAMES: Array<[string, number | null]> = [
  ["Anouk Veenstra", 5.31],
  ["Bas Hoekstra", 5.12],
  ["Carlijn Dekker", 4.98],
  ["Daan Postma", 4.87],
  ["Esther Kok", 4.66],
  ["Floris Bakker", 4.61],
  ["Gijs Brouwer", 4.45],
  ["Hanna de Wit", 4.32],
  ["Ivo Smit", 4.2],
  ["Joyce Vos", 4.05],
  ["Kees Mulder", null],
];

const candidates: DrawCandidate[] = NAMES.map(([name, zmap], i) => ({
  profileId: `voorbeeld-${i}`,
  zwiftId: String(100 + i),
  name,
  zmap,
}));

let seed = 7;
const random = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);

export const LOTING_VOORBEELD = {
  teamA: "Beautiful Bandits",
  teamB: "A Band of Beauty's",
  riders: drawTeams(candidates, random),
  candidates,
  // De helft met een (standaard)kopman, de rest met initialen.
  avatars: Object.fromEntries(
    candidates.map((c, i) => [c.profileId, i % 2 === 0 ? `/live/kopman/00000000-0000-4000-8000-${String(i).padStart(12, "0")}` : null]),
  ) as Record<string, string | null>,
  // Verzonnen W/kg, afgeleid van de zMAP; de laatste zonder waarden.
  power: Object.fromEntries(
    candidates.map((c) => [
      c.profileId,
      c.zmap == null ? null : { s15: c.zmap * 2.2, m1: c.zmap * 1.45, m2: c.zmap * 1.2, m5: c.zmap * 0.98, m20: c.zmap * 0.82 },
    ]),
  ) as Record<string, DrawPower | null>,
};

/** Het voorprogramma van de stream met dezelfde loting (?scherm=voorprogramma&t=300). */
export function voorprogrammaVoorbeeld(startAt: number): LadderPreshow {
  const riders: PreshowRider[] = LOTING_VOORBEELD.riders
    .filter((rider) => rider.team)
    .map((rider) => ({
      key: rider.profileId,
      name: rider.name,
      team: rider.team!,
      zmap: rider.zmap,
      avatar: LOTING_VOORBEELD.avatars[rider.profileId] ?? null,
      power: LOTING_VOORBEELD.power[rider.profileId] ?? null,
      pot: rider.pot,
    }));
  const ratings = new Map(riders.map((rider) => [rider.key, rider.zmap]));
  return {
    kind: "ladder",
    startAt,
    teamA: LOTING_VOORBEELD.teamA,
    teamB: LOTING_VOORBEELD.teamB,
    label: "Friendly",
    draw: true,
    riders,
    forecast: preshowForecast(riders, ratings, friendlyPoints(riders.length)),
    thumbnail: "/og-default.png",
  };
}

/** Het voorprogramma bij een ZRL-puntenrace (?scherm=voorprogramma&soort=zrl); verzonnen ploegen. */
export function zrlVoorprogrammaVoorbeeld(startAt: number): ZrlPreshow {
  const own = LOTING_VOORBEELD.riders.slice(0, 5);
  const ploegen = ["Voorbeeld Racing", "Polder Pirates", "Team Tegenwind", "ZWB Beasts", "Kasseien CC", "Dijkrijders", "Velo Vlakland", "Heuvelhoppers", "Waaier United", "Bonk Brigade", "Late Attack"];
  return {
    kind: "zrl",
    startAt,
    label: "ZRL",
    thumbnail: "/og-default.png",
    team: "ZWB Beasts",
    riders: own.map((rider) => ({
      key: rider.profileId,
      name: rider.name,
      team: "a",
      zmap: rider.zmap,
      avatar: LOTING_VOORBEELD.avatars[rider.profileId] ?? null,
      power: LOTING_VOORBEELD.power[rider.profileId] ?? null,
      pot: null,
    })),
    ttt: false,
    basis: "velo",
    top: [
      { key: "t1", name: "Marco Lindqvist", team: "Polder Pirates", own: false, place: 1, avatar: null },
      { key: own[0].profileId, name: own[0].name, team: "ZWB Beasts", own: true, place: 2, avatar: LOTING_VOORBEELD.avatars[own[0].profileId] ?? null },
      { key: "t3", name: "Sophie Laurent", team: "Team Tegenwind", own: false, place: 3, avatar: null },
      { key: "t4", name: "Jonas Becker", team: "Voorbeeld Racing", own: false, place: 4, avatar: null },
      { key: own[1].profileId, name: own[1].name, team: "ZWB Beasts", own: true, place: 5, avatar: LOTING_VOORBEELD.avatars[own[1].profileId] ?? null },
    ],
    teams: ploegen.slice(0, 10).map((name, i) => ({
      key: name,
      name,
      own: name === "ZWB Beasts",
      place: i + 1,
      starters: i < 8 ? 5 : 4,
      points: 412 - i * 31,
      strength: null,
    })),
  };
}
