// Deelbericht van de teamindeling van één raceweek (2026-11-17). Namen zonder @:
// een echte tag maakt WhatsApp alleen als de captain in de groep zelf iemand
// uit het @-lijstje kiest, en ZWB heeft geen telefoonnummers (besluit 2026-10-15).
// Sinds 2026-11-30 alleen de voornaam: daarmee vindt de captain iemand sneller
// in dat @-lijstje. Komt een voornaam twee keer voor, dan blijft de hele naam staan.

import { cleanRiderName, shortRiderName } from "@/lib/race-briefing/field";

export type LineupShareTeam = {
  name: string;
  riders: string[];
  racepass: string | null;
};

/** WhatsApp maakt van *tekst* vet; een sterretje in een naam zou dat breken. */
function plain(value: string) {
  return value.replace(/[*_~`]/g, "").trim();
}

export function lineupShareText({ title, teams }: { title: string; teams: LineupShareTeam[] }): string {
  const shown = teams.filter((team) => team.riders.length > 0);
  const firstNameCount = new Map<string, number>();
  for (const rider of shown.flatMap((team) => team.riders)) {
    const key = shortRiderName(plain(rider)).toLocaleLowerCase("nl");
    firstNameCount.set(key, (firstNameCount.get(key) ?? 0) + 1);
  }
  const riderName = (rider: string) => {
    const first = shortRiderName(plain(rider));
    return (firstNameCount.get(first.toLocaleLowerCase("nl")) ?? 0) > 1 ? cleanRiderName(plain(rider)) : first;
  };
  const blocks = shown.map((team) =>
    [
      `*${plain(team.name)}*`,
      ...team.riders.map(riderName),
      ...(team.racepass ? [`Racepass: ${team.racepass}`] : []),
    ].join("\n"),
  );
  return [`Teamindeling ${plain(title)}`, ...blocks].join("\n\n");
}
