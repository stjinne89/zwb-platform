// De request-gebonden laag van het pacingplan: alles wat een ingelogd lid op één
// event mag doen. Hier zitten de permissiechecks en de databaseclients; de
// modules eronder blijven puur of alleen-I/O.
//
// Blauwdruk: src/lib/training/draft.ts, waar `generateAiDraftFromForm` en
// `pollAiDraft` dezelfde rol vervullen voor de trainingsschema's.

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentUserAccess } from "@/lib/auth/permissions";
import { rateLimitHit } from "@/lib/rate-limit";
import {
  buildPacingContext,
  loadRideHistory,
  loadRiderContext,
  totalElevation,
  type RiderContext,
} from "@/lib/pacing/draft";
import { scoreSimilarRides, type ScoredRide } from "@/lib/pacing/similarity";
import {
  loadPacingRoute,
  type LoadedRoute,
  type PacingEventRow,
} from "@/lib/pacing/route-loader";
import { withParentRoute, type RouteFields } from "@/lib/events/route-source";
import {
  ensureBaselinePlan,
  pollGeneration,
  readPlan,
  startGeneration,
  type StoredPlan,
} from "@/lib/pacing/store";
import {
  checkStaleness,
  planLayoutMatchesRoute,
  withDurabilityStaleness,
  withLayoutStaleness,
  withRideStaleness,
  withTargetDayStaleness,
  type PlanAssumptions,
  type Staleness,
} from "@/lib/pacing/staleness";
import { DURABILITY_VERSION } from "@/lib/pacing/durability";
import { applyTargetDay, targetDayChosen } from "@/lib/pacing/target-day";
import {
  loadHeightCm,
  loadZwiftEventContext,
  rideContextFor,
  type RideContext,
  type ZwiftEventContext,
} from "@/lib/pacing/ride-context";
import { sharedPlanView, type SharedPlanView } from "@/lib/pacing/share";
import { adviseBikes, REFERENCE_FRAME, steadySeconds, type BikeAdvice } from "@/lib/pacing/bike-advice";
import { evaluatePlan } from "@/lib/pacing/plan";
import { loadZwiftKit, type ZwiftGarage } from "@/lib/pacing/zwift-garage";
import { defaultSetup, type RideSetup } from "@/lib/pacing/zwift-setup";

const EVENT_COLUMNS =
  "id, title, type, start_at, gpx_path, distance_km, elevation_m, zwift_event_id, zwift_route_id, laps, parent_event_id, team_id";

/** Hoogstens vijf generaties per lid per uur; een AI-call kost geld. */
const GENERATION_LIMIT = 5;
const GENERATION_WINDOW_S = 3600;

type Loaded = {
  userId: string;
  displayName: string;
  admin: ReturnType<typeof createAdminClient>;
  event: PacingEventRow;
  loaded: LoadedRoute;
  rider: RiderContext;
  /** Zwift: spelregels van het event en de fietslijst; null bij een .gpx-route. */
  zwift: ZwiftEventContext | null;
  /** Uit het receptenboek; alleen voor de luchtweerstand in Zwift. */
  heightCm: number | null;
  /** Wat het lid in Zwift heeft; null zonder Zwift-route of zonder ingevulde frames. */
  garage: ZwiftGarage | null;
  /** De Aero Lightning Socks uit de garage. */
  aeroSocks: boolean;
};

/**
 * De fysica voor dit lid op dit event: de meegegeven keuzes, anders die uit het
 * opgeslagen plan, anders de standaard van het event. Null bij een .gpx-route.
 */
export function rideFor(ctx: Loaded, setup?: unknown): RideContext | null {
  return rideContextFor(ctx.zwift, setup, ctx.rider.model.weightKg, ctx.heightCm, ctx.aeroSocks);
}

/**
 * `targetDay`: met of zonder opslag van de doeldag rekenen. Zonder: de keuze die
 * bij het opgeslagen plan hoort, en zonder plan de standaard (aan).
 */
async function loadForUser(
  eventId: string,
  options: { targetDay?: boolean } = {},
): Promise<{ ok: true; ctx: Loaded } | { ok: false; error: string }> {
  const supabase = await createClient();
  const access = await getCurrentUserAccess(supabase);
  if (!access.user) return { ok: false, error: "Niet ingelogd." };

  const admin = createAdminClient();
  const { data: eventRow } = await admin
    .from("events")
    .select(EVENT_COLUMNS)
    .eq("id", eventId)
    .maybeSingle();
  if (!eventRow) return { ok: false, error: "Event bestaat niet." };

  // Een teamrace zonder eigen route rekent op de route van zijn raceweek.
  const row = eventRow as PacingEventRow & { parent_event_id: string | null };
  const { data: parentRow } = row.parent_event_id
    ? await admin
        .from("events")
        .select("gpx_path, zwift_route_id, laps")
        .eq("id", row.parent_event_id)
        .maybeSingle()
    : { data: null };
  const event = withParentRoute(row, parentRow as RouteFields | null);
  const routeResult = await loadPacingRoute(admin, event);
  if (!routeResult.ok) return { ok: false, error: routeResult.message };

  const zwiftRoute = routeResult.loaded.route.source === "zwift";
  const [measuredRider, planRow, profileRow, zwift, heightCm] = await Promise.all([
    loadRiderContext(admin, access.user.id),
    options.targetDay === undefined
      ? admin
          .from("event_pacing_plans")
          .select("assumptions")
          .eq("event_id", eventId)
          .eq("profile_id", access.user.id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    admin.from("profiles").select("display_name").eq("id", access.user.id).maybeSingle(),
    loadZwiftEventContext(admin, eventId, routeResult.loaded.route),
    zwiftRoute ? loadHeightCm(admin, access.user.id) : Promise.resolve(null),
  ]);
  const rider = applyTargetDay(
    measuredRider,
    options.targetDay ??
      targetDayChosen((planRow.data as { assumptions?: PlanAssumptions | null } | null)?.assumptions),
  );
  const kit = zwift
    ? await loadZwiftKit(admin, access.user.id, zwift.parts)
    : { garage: null, aeroSocks: false };

  return {
    ok: true,
    ctx: {
      userId: access.user.id,
      displayName:
        (profileRow.data as { display_name?: string } | null)?.display_name ?? "Renner",
      admin,
      event,
      loaded: routeResult.loaded,
      rider,
      zwift,
      heightCm,
      ...kit,
    },
  };
}

/**
 * De opzet waarmee een nieuw plan begint: met een garage de snelste eigen fiets
 * op deze route, op een vast vermogen (er is nog geen plan om door te rekenen).
 */
function startSetup(ctx: Loaded): RideSetup | undefined {
  if (!ctx.zwift || !ctx.garage) return undefined;
  const setup = defaultSetup(ctx.zwift.constraints);
  const advice = adviseBikes({
    parts: ctx.zwift.parts,
    constraints: ctx.zwift.constraints,
    setup,
    weightKg: ctx.rider.model.weightKg,
    heightCm: ctx.heightCm,
    garage: ctx.garage,
    garageOnly: true,
    aeroSocks: ctx.aeroSocks,
    limit: 1,
    seconds: (physics) => steadySeconds(ctx.loaded.route, physics, ctx.rider.model.cpWatts, ctx.rider.model.weightKg),
  });
  const best = advice?.best[0];
  if (!best) return undefined;
  return { ...setup, frame: best.frame === REFERENCE_FRAME ? null : best.frame, wheels: best.wheels, stage: best.stage };
}

export type PacingPageData = {
  event: PacingEventRow;
  loaded: LoadedRoute;
  rider: RiderContext;
  plan: StoredPlan;
  staleness: Staleness;
  /** Zwift: regels, fietslijst en de opzet waarmee dit plan rekent. */
  zwift: ZwiftEventContext | null;
  ride: RideContext | null;
  /** Zwift: de snelste fietsen voor dit plan; null bij een .gpx-route of opgelegd frame. */
  bikeAdvice: BikeAdvice | null;
  /** De Zwift-garage van het lid; null als die niet is ingevuld. */
  garage: ZwiftGarage | null;
  sharedPlans: SharedPlanView[];
  similarRides: ScoredRide[];
  userId: string;
};

/** Of het opgeslagen plan nog klopt met het lid, de route en de opzet van nu. */
function planStaleness(ctx: Loaded, plan: StoredPlan, ride: RideContext | null): Staleness {
  return withTargetDayStaleness(
    withDurabilityStaleness(
    withRideStaleness(
      withLayoutStaleness(
        checkStaleness(plan.assumptions, {
          cpWatts: ctx.rider.targetDay?.baseCpWatts ?? ctx.rider.model.cpWatts,
          wPrimeJoules: ctx.rider.targetDay?.baseWPrimeJoules ?? ctx.rider.model.wPrimeJoules,
          ftpWatts: ctx.rider.ftpWatts,
          weightKg: ctx.rider.model.weightKg,
          routeSyncedAt: ctx.loaded.routeSyncedAt,
        }),
        planLayoutMatchesRoute(plan.route_snapshot, plan.segments, ctx.loaded.route),
      ),
      plan.assumptions,
      ride?.key ?? null,
    ),
    plan.assumptions,
    ctx.rider.durability ? DURABILITY_VERSION : null,
    ),
    plan.assumptions,
    ctx.rider.targetDay?.pct ?? 0,
  );
}

/**
 * Alles wat de pacingpagina nodig heeft. Bestaat er nog geen plan, dan wordt het
 * deterministische voorstel meteen gemaakt en bewaard — een lid dat de pagina
 * opent hoort een plan te zien, niet een knop om er een te vragen.
 */
export async function loadPacingPage(
  eventId: string,
  options: { garageOnly?: boolean } = {},
): Promise<{ ok: true; data: PacingPageData } | { ok: false; error: string }> {
  const result = await loadForUser(eventId);
  if (!result.ok) return result;
  const { ctx } = result;

  // Het eerste wat deze pagina doet is naar de database schrijven. Staat migratie
  // 0146 nog niet uitgerold, dan hoort daar een leesbare melding uit te komen en
  // geen foutpagina — een lid dat op "Pacingplan" klikt moet weten wat er scheelt.
  let plan: StoredPlan;
  try {
    plan = await ensureBaselinePlan(ctx.admin, {
      eventId,
      profileId: ctx.userId,
      route: ctx.loaded.route,
      rider: ctx.rider,
      routeSyncedAt: ctx.loaded.routeSyncedAt,
      ride: rideFor(ctx, startSetup(ctx)),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "";
    if (/event_pacing_plans/.test(message)) {
      return {
        ok: false,
        error: "De pacingtabellen staan nog niet in de database (migratie 0146).",
      };
    }
    return { ok: false, error: message || "Het pacingplan kon niet worden geladen." };
  }

  const ride = rideFor(ctx, plan.assumptions?.setup);
  const staleness = planStaleness(ctx, plan, ride);

  const [sharedPlans, similarRides] = await Promise.all([
    loadSharedPlans(ctx.admin, eventId, ctx.userId),
    loadSimilarRides(ctx.admin, ctx.userId, ctx.loaded, plan),
  ]);

  return {
    ok: true,
    data: {
      event: ctx.event,
      loaded: ctx.loaded,
      rider: ctx.rider,
      plan,
      staleness,
      zwift: ctx.zwift,
      ride,
      bikeAdvice:
        ctx.zwift && ride
          ? adviseBikes({
              parts: ctx.zwift.parts,
              constraints: ctx.zwift.constraints,
              setup: ride.setup,
              weightKg: ctx.rider.model.weightKg,
              heightCm: ctx.heightCm,
              garage: ctx.garage,
              garageOnly: options.garageOnly === true,
              aeroSocks: ctx.aeroSocks,
              seconds: (physics) =>
                evaluatePlan(plan.segments, ctx.loaded.route, ctx.rider.model, {
                  durability: ctx.rider.durability,
                  ride: physics,
                }).totalSeconds,
            })
          : null,
      garage: ctx.garage,
      sharedPlans,
      similarRides,
      userId: ctx.userId,
    },
  };
}

/**
 * De ritten waar dit parcours op lijkt. De verwachte duur komt uit het
 * opgeslagen plan, zodat "vergelijkbare rijduur" op jóuw plan slaat en niet op
 * een gemiddelde.
 */
async function loadSimilarRides(
  admin: ReturnType<typeof createAdminClient>,
  userId: string,
  loaded: LoadedRoute,
  plan: StoredPlan,
): Promise<ScoredRide[]> {
  const longestClimbKm = loaded.route.accents
    .filter((accent) => accent.kind === "climb")
    .reduce((longest, accent) => Math.max(longest, accent.endKm - accent.startKm), 0);

  return scoreSimilarRides(
    {
      distanceKm: loaded.route.totalKm,
      elevationM: totalElevation(loaded.route),
      longestClimbKm: longestClimbKm > 0 ? longestClimbKm : null,
      expectedSeconds: plan.summary?.totalSeconds ?? null,
    },
    await loadRideHistory(admin, userId),
  );
}

/**
 * De gedeelde plannen van clubgenoten op dit event. Gaat via de service-role
 * client omdat we er de namen bij ophalen, maar filtert expliciet op `shared` en
 * op "niet van mezelf" — de RLS-regel staat hetzelfde toe, dit is de tweede sleutel.
 */
async function loadSharedPlans(
  admin: ReturnType<typeof createAdminClient>,
  eventId: string,
  userId: string,
): Promise<SharedPlanView[]> {
  const { data } = await admin
    .from("event_pacing_plans")
    .select("*")
    .eq("event_id", eventId)
    .eq("shared", true)
    .neq("profile_id", userId);

  const plans = (data ?? []) as StoredPlan[];
  if (plans.length === 0) return [];

  const { data: profiles } = await admin
    .from("profiles")
    .select("id, display_name")
    .in(
      "id",
      plans.map((plan) => plan.profile_id),
    );

  const names = new Map(
    ((profiles ?? []) as Array<{ id: string; display_name: string | null }>).map(
      (row) => [row.id, row.display_name ?? "Clubgenoot"],
    ),
  );

  return plans.map((plan) =>
    sharedPlanView(plan, names.get(plan.profile_id) ?? "Clubgenoot"),
  );
}

/** Start een AI-generatie voor dit event. Geeft alleen een id terug; de pagina pollt. */
export async function startPacingDraft(
  eventId: string,
  goal?: string | null,
  targetSeconds?: number | null,
): Promise<
  { ok: true; generationId: string } | { ok: false; error: string }
> {
  const result = await loadForUser(eventId);
  if (!result.ok) return result;
  const { ctx } = result;

  const limit = await rateLimitHit(
    "pacing_generate",
    ctx.userId,
    GENERATION_LIMIT,
    GENERATION_WINDOW_S,
  );
  if (!limit.allowed) {
    return {
      ok: false,
      error: "Je hebt dit uur al vijf voorstellen laten maken. Probeer het later opnieuw.",
    };
  }

  try {
    const plan = await readPlan(ctx.admin, eventId, ctx.userId);
    const context = await buildPacingContext(ctx.admin, {
      profileId: ctx.userId,
      athleteName: ctx.displayName,
      event: ctx.event,
      route: ctx.loaded.route,
      goal,
      targetSeconds,
      ride: rideFor(ctx, plan?.assumptions?.setup),
      constraints: ctx.zwift?.constraints ?? null,
      rider: ctx.rider,
    });

    const { generationId } = await startGeneration(ctx.admin, {
      eventId,
      profileId: ctx.userId,
      aiInput: context.input,
    });
    return { ok: true, generationId };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Voorstel maken faalde.",
    };
  }
}

export async function pollPacingDraft(
  eventId: string,
  generationId: string,
): Promise<
  | { ok: true; status: "queued" | "in_progress" | "completed" }
  | { ok: false; error: string }
> {
  const result = await loadForUser(eventId);
  if (!result.ok) return result;
  const { ctx } = result;

  try {
    const plan = await readPlan(ctx.admin, eventId, ctx.userId);
    const polled = await pollGeneration(ctx.admin, {
      generationId,
      profileId: ctx.userId,
      eventId,
      route: ctx.loaded.route,
      rider: ctx.rider,
      routeSyncedAt: ctx.loaded.routeSyncedAt,
      ride: rideFor(ctx, plan?.assumptions?.setup),
    });
    if (polled.status === "failed") return { ok: false, error: polled.error };
    return { ok: true, status: polled.status };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Status ophalen faalde.",
    };
  }
}

/** Het opgeslagen plan van dit lid, of null. Voor het weerblok op de eventpagina. */
export async function readOwnPlan(
  eventId: string,
  userId: string,
): Promise<StoredPlan | null> {
  return readPlan(createAdminClient(), eventId, userId);
}

export { loadForUser };

/** Heeft dit lid een pacingplan voor dit event? Goedkoop: alleen de tabelrij. */
export async function hasOwnPlan(eventId: string, userId: string): Promise<boolean> {
  try {
    const { data } = await createAdminClient()
      .from("event_pacing_plans")
      .select("id")
      .eq("event_id", eventId)
      .eq("profile_id", userId)
      .maybeSingle();
    return Boolean(data);
  } catch {
    return false;
  }
}

export type PacingSheetData = {
  plan: StoredPlan;
  weightKg: number;
  staleness: Staleness;
};

/**
 * Het eigen plan voor het racebriefje (tab "Mijn plan" op de racebriefing). Maakt
 * anders dan loadPacingPage nooit een plan aan: zonder plan null.
 */
export async function loadPacingSheet(eventId: string): Promise<PacingSheetData | null> {
  const result = await loadForUser(eventId);
  if (!result.ok) return null;
  const { ctx } = result;
  const plan = await readPlan(ctx.admin, eventId, ctx.userId);
  if (!plan) return null;
  const ride = rideFor(ctx, plan.assumptions?.setup);
  return { plan, weightKg: ctx.rider.model.weightKg, staleness: planStaleness(ctx, plan, ride) };
}
