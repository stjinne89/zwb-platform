import { createClient } from "@/lib/supabase/server";
import { getClub } from "@/lib/club";
import { getRequestAccess, getRequestUser } from "@/lib/auth/request";
import { getMemberModules } from "@/lib/member-modules";
import { TegelsLinkGrid, type PlaceLink } from "@/components/tegels/link-grid";
import { NAV_GROUPS, filterNavForPermissions, type NavLeaf } from "../_components/nav-config";

// De plek "Club": alles van de club als tegels.

// Samen fietsen staat naast Leden, want het gaat om met clubgenoten rijden
// (besluit eigenaar, 2026-10-16).
const SAMEN_FIETSEN: NavLeaf = { type: "link", href: "/samen-fietsen", label: "Samen fietsen" };

// Kleur volgt het kleurbeleid (zie globals.css): de soort inhoud bepaalt de
// kleur, het formaat het belang.
const TILE_STYLE: Record<string, Pick<PlaceLink, "tone" | "size">> = {
  // petrol: wedstrijden en events
  "/teams": { tone: "kalender", size: "big" },
  "/omnium": { tone: "kalender" },
  "/src": { tone: "kalender" },
  "/clubkampioenschap": { tone: "kalender", size: "wide" },
  "/uitdaging": { tone: "kalender", size: "wide" },
  // sage: de club en de mensen
  "/leden": { tone: "club", size: "wide" },
  "/samen-fietsen": { tone: "club", size: "wide" },
  "/polls": { tone: "club" },
  "/sponsors": { tone: "club" },
  "/clubverhaal": { tone: "club" },
  // teal: prestaties en cijfers
  "/stats": { tone: "zwbeter" },
  "/zwbekers": { tone: "zwbeter" },
  // donker petrol: spel en ontdekken
  "/zwblokken": { tone: "meer" },
  "/profiel/segments/collecties": { tone: "meer" },
  "/zwbgame": { tone: "meer" },
  // Breed: de naam past niet op een smalle tegel op de telefoon.
  "/voorzpwelbokaal": { tone: "meer", size: "wide" },
};

export default async function ClubPage() {
  const [supabase, user, access, clubSettings, view] = await Promise.all([
    createClient(),
    getRequestUser(),
    getRequestAccess(),
    getClub(),
    getMemberModules(),
  ]);
  const { data: profile } = user
    ? await supabase.from("profiles").select("sex").eq("id", user.id).single()
    : { data: null };

  const nodes = filterNavForPermissions(
    NAV_GROUPS,
    (permission) => access.has(permission),
    (profile?.sex as string | null) ?? null,
    // Club, groepen en eigen keuze (0336); wat verborgen is, staat er niet.
    view.showsPath,
    clubSettings.texts.modules,
  );
  const club = nodes.find((node) => node.type === "group" && node.label === "Club");
  const links: PlaceLink[] = [
    ...(club?.type === "group" ? club.items : [])
      .flatMap((item) => (item.href === "/leden" ? [item, SAMEN_FIETSEN] : [item]))
      .map(
      (item): PlaceLink => ({
        href: item.href,
        label: item.label,
        external: item.external,
        ...TILE_STYLE[item.href],
      }),
    ),
    { href: "/polls", label: "Polls", ...TILE_STYLE["/polls"] },
    // Sponsors stond in het persoonlijke menu (besluit eigenaar, 2026-10-16).
    { href: "/sponsors", label: "Sponsors", ...TILE_STYLE["/sponsors"] },
  ].filter((link) => view.showsPath(link.href));

  return (
    <div className="tg-repeats-nav space-y-5">
      <h1 className="tg-display">Club</h1>
      <TegelsLinkGrid place="club" links={links} />
    </div>
  );
}
