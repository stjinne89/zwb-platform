import { GuideCards } from "./guide-cards";
import { RacefitHelp } from "./racefit";
import { DirectorSportifHelp, SauceModHelp } from "./sauce-mod";

export function WedstrijdenHelp() {
  return (
    <>
      <GuideCards ids={["events", "teams"]} />
      <RacefitHelp id="racefit" />
      <GuideCards ids={["zwb-ds", "livestreamen", "zwbgame", "clubkampioenschap", "voorzpwelbokaal"]} />
      <SauceModHelp id="sauce-mod" />
      <DirectorSportifHelp id="director-sportif" />
    </>
  );
}
