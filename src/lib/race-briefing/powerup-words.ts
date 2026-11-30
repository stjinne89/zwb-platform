// Powerups in de tekst van het racebriefje: een losse powerupnaam ("aero",
// "draft", "spook") wordt Zwifts eigen icoon. Zo kan een captain gewoon typen en
// leest een renner op het briefje het plaatje dat hij in het spel ziet.
// Aanleiding (eigenaar, 2026-12-01): de cheat sheet voor Bon Voyage zegt per sprint
// wanneer je aero, draft of ghost gebruikt. Puur: geen I/O.

import type { ZwiftPowerup } from "@/lib/zwift/powerups";

/** Namen zoals een captain ze typt, Nederlands en Engels; de langste eerst. */
const NAMES: Array<[string, ZwiftPowerup]> = [
  ["draft boost", "draft"],
  ["aerohelm", "aero"],
  ["aero", "aero"],
  ["draft", "draft"],
  ["ghost", "ghost"],
  ["spook", "ghost"],
  ["veer", "feather"],
  ["feather", "feather"],
  ["burrito", "burrito"],
  ["stoomwals", "steamroller"],
  ["steamroller", "steamroller"],
  ["aambeeld", "anvil"],
  ["anvil", "anvil"],
];

const BY_NAME = new Map(NAMES);
// Alleen hele woorden: "aerodynamisch" en "spoken" blijven tekst.
const PATTERN = new RegExp(`(?<![\\p{L}\\p{N}])(${NAMES.map(([name]) => name.replace(" ", "\\s+")).join("|")})(?![\\p{L}\\p{N}])`, "giu");

export type PowerupWordPart = { text: string } | { powerup: ZwiftPowerup; word: string };

/** De tekst in stukken: gewone tekst en powerups, in volgorde. */
export function splitPowerupWords(text: string): PowerupWordPart[] {
  const parts: PowerupWordPart[] = [];
  let last = 0;
  for (const match of text.matchAll(PATTERN)) {
    const index = match.index ?? 0;
    if (index > last) parts.push({ text: text.slice(last, index) });
    const word = match[0];
    const powerup = BY_NAME.get(word.toLowerCase().replace(/\s+/g, " "));
    parts.push(powerup ? { powerup, word } : { text: word });
    last = index + word.length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}
