// Alle Zwift-routes: de zwift-data-package plus wat Zwift na de laatste versie
// uitbracht (route-supplement.ts). Importeer routes hier vandaan, niet uit
// zwift-data, anders ontbreken de nieuwe routes (2026-11-30: een ladderrace op
// Crit Cross bleef zonder parcours en hield het parcoursadvies open).

import { routes as zwiftDataRoutes, type Route } from "zwift-data";
import { routeSupplement } from "./route-supplement";

const knownIds = new Set(zwiftDataRoutes.map((route) => route.id));

export const routes: ReadonlyArray<Route> = [
  ...zwiftDataRoutes,
  ...routeSupplement.filter((route) => !knownIds.has(route.id)),
];
