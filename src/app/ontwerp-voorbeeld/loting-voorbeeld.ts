import { drawTeams, type DrawCandidate } from "@/lib/team-draw/draw";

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
};
