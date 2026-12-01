import { describe, expect, it } from "vitest";
import {
  analyse,
  boxShare,
  expectedApplied,
  readCapture,
  report,
  wheelAhead,
} from "../../scripts/ds-capture-draft.mjs";

// Een nagebouwde opname van de Director Sportif (docs/RECORDING.md in zijn
// repo), met bekende natuurkunde: CdA 0,30, 75 kg, 40 km/u op vlakke weg.

const FIELDS = ["worldTime", "roadId", "reverse", "roadCompletion", "gapCm", "roadPosition", "speed100", "draft", "powerUp", "power", "x", "y"];
const CDA = 0.3;
const KG = 75 + 8;
const V = 40 / 3.6;
const AIR = 0.5 * 1.225 * CDA * V ** 3;
const ROLL = 0.0042 * KG * 9.80665 * V;

type Part = { seconds: number; alongM?: number; shown: number; got: number; theirKmh?: number };

function capture(parts: Part[]): string {
  const lines = [JSON.stringify({ __capture: 1, format: "capture-1.2", createdAt: 0, fields: FIELDS, meta: {} })];
  let t = 0;
  for (const part of parts) {
    for (let i = 0; i < part.seconds; i++) {
      t += 1000;
      const me = {
        state: {
          worldTime: t,
          roadId: 7,
          reverse: false,
          roadPosition: 0,
          speed: 40,
          grade: 0,
          power: ROLL + AIR * (1 - part.got),
          draft: part.shown * AIR,
        },
        athlete: { weight: 75 },
      };
      const r =
        part.alongM === undefined
          ? []
          : [["a1", t, 7, 0, 5000, Math.round(-part.alongM * 100), 0, Math.round((part.theirKmh ?? 40) * 100), 0, 0, 250]];
      lines.push(JSON.stringify({ t, me, r }));
    }
  }
  return lines.join("\n");
}

describe("readCapture", () => {
  it("vult een ongewijzigde waarde (null) aan uit de vorige regel", () => {
    const text = [
      JSON.stringify({ __capture: 1, fields: ["worldTime", "speed100"] }),
      JSON.stringify({ t: 1, me: null, r: [["x", 10, 4000]] }),
      JSON.stringify({ t: 2, me: null, r: [["x", 11, null]] }),
      JSON.stringify({ t: 3, mark: "m" }),
    ].join("\n");
    const { ticks } = readCapture(text);
    expect(ticks).toHaveLength(2);
    expect(ticks[1].riders[0]).toMatchObject({ id: "x", worldTime: 11, speed100: 4000 });
  });

  it("weigert een ander bestand", () => {
    expect(() => readCapture(JSON.stringify({ hello: 1 }))).toThrow();
  });
});

describe("box", () => {
  it("is vol op 1–2,25 m hart-op-hart en weg vanaf 5,25 m of 0,8 m opzij", () => {
    expect(boxShare(1.5, 0)).toBe(1);
    expect(boxShare(5.25, 0)).toBe(0);
    expect(boxShare(1.5, 0.8)).toBe(0);
    expect(boxShare(1.5, 0.7)).toBeCloseTo(0.5);
  });

  it("verwacht 8 % uit 36 % getoond in de volle box, en alles boven 34 %", () => {
    expect(expectedApplied(0.36, 1)).toBeCloseTo(0.1);
    expect(expectedApplied(0.3, 1)).toBeCloseTo(0.08);
    expect(expectedApplied(0.36, 0)).toBeCloseTo(0.36);
  });
});

describe("wheelAhead", () => {
  it("legt het wiel op hetzelfde moment als jij", () => {
    const me = { state: { worldTime: 1000, roadId: 1, reverse: false, roadPosition: 0, speed: 36 } };
    // Zijn status is 1 s nieuwer: op jouw moment lag hij 10 m minder ver.
    const wheel = wheelAhead(me, [{ worldTime: 2000, roadId: 1, reverse: 0, gapCm: -1500, roadPosition: 0, speed100: 3600 }]);
    expect(wheel?.along).toBeCloseTo(5);
  });

  it("telt een renner naast je of op een andere weg niet", () => {
    const me = { state: { worldTime: 0, roadId: 1, reverse: false, roadPosition: 0, speed: 36 } };
    expect(wheelAhead(me, [{ worldTime: 0, roadId: 1, reverse: 0, gapCm: -300, roadPosition: 113513, speed100: 3600 }])).toBeNull();
    expect(wheelAhead(me, [{ worldTime: 0, roadId: 2, reverse: 0, gapCm: -300, roadPosition: 0, speed100: 3600 }])).toBeNull();
  });
});

describe("analyse", () => {
  const result = analyse(
    readCapture(
      capture([
        { seconds: 120, shown: 0, got: 0 },
        { seconds: 120, alongM: 2, shown: 0.35, got: 0.08 },
        { seconds: 120, alongM: 6.5, shown: 0.36, got: 0.36 },
        { seconds: 30, alongM: 2, shown: 0.35, got: 0.35, theirKmh: 41 },
      ]),
    ),
  );
  const row = (label: string) => result.rows.find((item: { label: string }) => item.label === label);

  it("haalt de CdA uit de seconden zonder draft", () => {
    expect(result.cda).toBeCloseTo(CDA, 3);
  });

  it("zet getoond en gemeten per wielafstand naast elkaar", () => {
    expect(row("0–1 m")).toMatchObject({ seconds: 120 });
    expect(row("0–1 m")?.shown).toBeCloseTo(0.35, 2);
    expect(row("0–1 m")?.got).toBeCloseTo(0.08, 2);
    expect(row("4–6 m")?.got).toBeCloseTo(0.36, 2);
    expect(row("4–6 m")?.expected).toBeCloseTo(0.36, 2);
    expect(row("terugzakken")?.seconds).toBe(30);
  });

  it("telt de volle box en het verlies in watt", () => {
    expect(result.box.seconds).toBe(120);
    expect(result.box.meanLostW).toBeCloseTo(0.27 * AIR, 0);
    expect(report(result)).toContain("In de volle box: 120 s");
  });
});
