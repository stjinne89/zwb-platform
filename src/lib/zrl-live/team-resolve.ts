// Welk team hoort bij een renner in de live ZRL-stand. Puur, zonder database.
//
// Volgorde, van sterk naar zwak (eigen renners regelt snapshot.ts daarvoor):
// 1. de indeling van deze divisie in deze ronde (bijstelling van een
//    ploegleider, of de WTRL-uitslag van een eerdere race; 0361);
// 2. het laatste WTRL-team van de renner uit een andere divisie van hetzelfde
//    seizoen en dezelfde competitie, zodat een nieuwe ronde niet leeg begint;
// 3. de tag in zijn naam, vertaald naar het team dat renners met dezelfde tag
//    in dit veld volgens 1 of 2 hebben ("FCCC" → "FCCC Newbees");
// 4. de kale tag.
// Gemeten 2026-12-02 op ronde 2: 104 van 126 tags hoorden bij precies één
// WTRL-team; de rest zijn clubs met meer teams. Binnen één veld rijdt meestal
// maar één team van een club, daarom vertaalt 3 alleen binnen het veld.

import { extractTeamTag, teamKey } from "@/lib/zrl-live/team-tags";

export type DivisionKeyParts = { season: string; round: number; competition: string; category: string };

/** Onderdelen van een divisiesleutel ("26/27|r2|open|aqua|4|B"); oude vormen geven null. */
export function parseDivisionKey(key: string): DivisionKeyParts | null {
  const match = /^(\d{2}\/\d{2})\|r(\d+)\|([^|]+)\|[^|]+\|\d+\|([^|]+)$/.exec(key);
  return match ? { season: match[1], round: Number(match[2]), competition: match[3], category: match[4] } : null;
}

export type CarriedRow = { zwift_id: number | string; team_label: string; league_key: string; updated_at: string | null };

/**
 * Per renner zijn WTRL-team uit een andere divisie van hetzelfde seizoen en
 * dezelfde competitie (open en women apart: een renster kan in beide rijden).
 * Bij meer kandidaten: de nieuwste ronde, dan dezelfde categorie, dan de
 * laatst bijgewerkte. Latere rondes dan de huidige tellen niet mee.
 */
export function carriedTeams(rows: CarriedRow[], currentKey: string): Map<number, string> {
  const current = parseDivisionKey(currentKey);
  const out = new Map<number, string>();
  if (!current) return out;
  const best = new Map<number, { row: CarriedRow; parts: DivisionKeyParts }>();
  const better = (a: { row: CarriedRow; parts: DivisionKeyParts }, b: { row: CarriedRow; parts: DivisionKeyParts }) =>
    a.parts.round - b.parts.round ||
    Number(a.parts.category === current.category) - Number(b.parts.category === current.category) ||
    String(a.row.updated_at ?? "").localeCompare(String(b.row.updated_at ?? ""));
  for (const row of rows) {
    if (row.league_key === currentKey || !row.team_label?.trim()) continue;
    const parts = parseDivisionKey(row.league_key);
    if (!parts || parts.season !== current.season || parts.competition !== current.competition) continue;
    if (parts.round > current.round) continue;
    const id = Number(row.zwift_id);
    const candidate = { row, parts };
    const held = best.get(id);
    if (!held || better(candidate, held) > 0) best.set(id, candidate);
  }
  for (const [id, { row }] of best) out.set(id, row.team_label.trim());
  return out;
}

/** Zo groot moet het grootste team onder één tag zijn om de tag te vertalen. */
const ALIAS_SHARE = 0.8;

export type FieldEntrant = { id: number; name: string };

/**
 * Het team (de tekst die de stand toont) per renner volgens de volgorde
 * bovenaan, of null als er niets is. Eigen renners tellen niet mee voor de
 * vertaling van tags; hun team zet snapshot.ts zelf.
 */
export function resolveTeamLabels(input: {
  entrants: FieldEntrant[];
  assignments: Map<number, string>;
  carried: Map<number, string>;
  own: Set<number>;
}): Map<number, string | null> {
  const known = new Map<number, string>();
  for (const { id } of input.entrants) {
    const label = input.assignments.get(id) ?? input.carried.get(id);
    if (label) known.set(id, label);
  }

  // Per tag: hoe vaak elk team voorkomt bij renners met die tag en een team.
  const byTag = new Map<string, Map<string, string[]>>();
  for (const { id, name } of input.entrants) {
    const label = known.get(id);
    const tag = extractTeamTag(name);
    if (!label || !tag || input.own.has(id)) continue;
    const tagKey = teamKey(tag);
    const team = teamKey(label);
    if (!tagKey || !team) continue;
    const teams = byTag.get(tagKey) ?? new Map<string, string[]>();
    teams.set(team, [...(teams.get(team) ?? []), label]);
    byTag.set(tagKey, teams);
  }
  const aliases = new Map<string, string>();
  for (const [tagKey, teams] of byTag) {
    const total = [...teams.values()].reduce((sum, labels) => sum + labels.length, 0);
    const [top] = [...teams.values()].sort((a, b) => b.length - a.length);
    if (top && top.length / total >= ALIAS_SHARE) aliases.set(tagKey, top[0]);
  }

  const out = new Map<number, string | null>();
  for (const { id, name } of input.entrants) {
    const label = known.get(id);
    if (label) {
      out.set(id, label);
      continue;
    }
    const tag = extractTeamTag(name);
    out.set(id, tag ? (aliases.get(teamKey(tag)) ?? tag) : null);
  }
  return out;
}
