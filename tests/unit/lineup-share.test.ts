import { describe, expect, it } from "vitest";
import { lineupShareText } from "@/lib/teams/lineup-share";

describe("lineupShareText", () => {
  it("zet per team de namen en de racepass onder elkaar", () => {
    const text = lineupShareText({
      title: "18 nov · ZRL 2026/27 · R2 · W3",
      teams: [
        { name: "ZWB A1", riders: ["Jan de Vries", "Piet Jansen"], racepass: "https://www.wtrl.racing/pass/a1" },
        { name: "ZWB B1", riders: ["Klaas Bakker"], racepass: null },
      ],
    });
    expect(text).toBe(
      [
        "Teamindeling 18 nov · ZRL 2026/27 · R2 · W3",
        "",
        "*ZWB A1*",
        "Jan",
        "Piet",
        "Racepass: https://www.wtrl.racing/pass/a1",
        "",
        "*ZWB B1*",
        "Klaas",
      ].join("\n"),
    );
  });

  it("stuurt alleen de voornaam, zonder teamtag", () => {
    const text = lineupShareText({
      title: "W1",
      teams: [{ name: "ZWB A1", riders: ["Harmen Reinders (ZWB)", "[ZWB] Sanne de Boer", "T ako"], racepass: null }],
    });
    expect(text).toBe("Teamindeling W1\n\n*ZWB A1*\nHarmen\nSanne\nT ako");
  });

  it("houdt de hele naam als een voornaam twee keer voorkomt", () => {
    const text = lineupShareText({
      title: "W1",
      teams: [
        { name: "ZWB A1", riders: ["Jan de Vries", "Piet Jansen"], racepass: null },
        { name: "ZWB B1", riders: ["Jan Bakker"], racepass: null },
      ],
    });
    expect(text).toBe("Teamindeling W1\n\n*ZWB A1*\nJan de Vries\nPiet\n\n*ZWB B1*\nJan Bakker");
  });

  it("laat teams zonder renners weg en zet geen @ voor de namen", () => {
    const text = lineupShareText({
      title: "W1",
      teams: [
        { name: "ZWB A1", riders: [], racepass: "https://www.wtrl.racing/pass/a1" },
        { name: "ZWB B1", riders: ["Klaas"], racepass: null },
      ],
    });
    expect(text).not.toContain("A1");
    expect(text).not.toContain("@");
  });

  it("haalt opmaaktekens uit namen zodat het vet niet breekt", () => {
    const text = lineupShareText({ title: "W1", teams: [{ name: "ZWB *A1*", riders: ["Jan_*"], racepass: null }] });
    expect(text).toBe("Teamindeling W1\n\n*ZWB A1*\nJan");
  });
});
