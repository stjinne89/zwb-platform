import { describe, expect, it } from "vitest";
import { splitPowerupWords } from "@/lib/race-briefing/powerup-words";

describe("splitPowerupWords", () => {
  it("maakt van de powerupnamen iconen en laat de rest staan", () => {
    expect(splitPowerupWords("aero bij het startbaken · draft in de bocht · ghost: achteraan")).toEqual([
      { powerup: "aero", word: "aero" },
      { text: " bij het startbaken · " },
      { powerup: "draft", word: "draft" },
      { text: " in de bocht · " },
      { powerup: "ghost", word: "ghost" },
      { text: ": achteraan" },
    ]);
  });

  it("kent Nederlandse namen, hoofdletters en draft boost als één powerup", () => {
    expect(splitPowerupWords("Spook of Draft Boost, dan aerohelm")).toEqual([
      { powerup: "ghost", word: "Spook" },
      { text: " of " },
      { powerup: "draft", word: "Draft Boost" },
      { text: ", dan " },
      { powerup: "aero", word: "aerohelm" },
    ]);
  });

  it("raakt geen woorden waar een naam in zit", () => {
    expect(splitPowerupWords("aerodynamisch, spoken en veertig")).toEqual([{ text: "aerodynamisch, spoken en veertig" }]);
  });

  it("geeft lege tekst als niets terug", () => {
    expect(splitPowerupWords("")).toEqual([]);
  });
});
