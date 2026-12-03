// In welke volgorde de dagelijkse cron de leden afloopt.
//
// Een run start hooguit een paar generaties binnen een paar seconden, en een
// herziening mag alleen vóór 09:00. De volgorde was die van `updated_at` van het
// basisplan: wie zijn schema lang geleden kreeg, stond achteraan. Femke stond op
// plek 18 van 22; haar herziening voor de Club Ladder van 2 december lag er
// sinds 30 november, maar de runs kwamen pas na 09:00 bij haar aan en de
// herziening draaide op 3 december, na beide races. Nu gaat eerst wie iets heeft
// klaarliggen of binnen twee dagen racet.

/** Zo ver vooruit telt een race als dringend. */
export const URGENT_RACE_HOURS = 48;

/**
 * Eerst leden met een openstaand verzoek tot herzien, dan leden met een race
 * binnen URGENT_RACE_HOURS, dan de rest; binnen elke groep de oude volgorde.
 */
export function prioritizeCandidates<T extends { profile_id: string }>(
  plans: T[],
  pendingReplan: ReadonlySet<string>,
  raceSoon: ReadonlySet<string>,
): T[] {
  const rank = (plan: T) =>
    pendingReplan.has(plan.profile_id) ? 0 : raceSoon.has(plan.profile_id) ? 1 : 2;
  return plans
    .map((plan, index) => ({ plan, index }))
    .sort((a, b) => rank(a.plan) - rank(b.plan) || a.index - b.index)
    .map(({ plan }) => plan);
}
