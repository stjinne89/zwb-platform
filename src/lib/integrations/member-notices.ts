import "server-only";

// De openstaande pop-ups "nog niet gekoppeld" van één lid (0307), voor de
// app-layout. Koppelde het lid intussen zelf, dan zet dit `resolved_at` en
// toont de app hem niet meer.
//
// De eerste vraag loopt onder de RLS van het lid en raakt alleen de index op
// openstaande meldingen; de koppelingen laden we pas als er iets openstaat.

import { createAdminClient } from "@/lib/supabase/admin";
import { loadMemberIntegrationInputs, stravaCapIsFull } from "@/lib/integrations/load";
import { memberIntegrations } from "@/lib/integrations/member-overview";
import {
  isNoticeIntegration,
  isNoticeKind,
  MEETCHECK_NOTICE,
  noticeKindTemplate,
  NOTICE_INTEGRATIONS,
  PLAN_DRAFT_NOTICE,
  TRAINER_DRAFT_NOTICE,
  type NoticeKind,
} from "@/lib/integrations/notices";
import { staleDraftPlans } from "@/lib/training/stale-drafts";
import { hasOpenMeetcheckSignal } from "@/lib/meetcheck/server";
import { helpVideo, helpVideoDuration, helpVideoHref } from "@/lib/help-videos";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Client = any;

export type OpenIntegrationNotice = {
  id: string;
  title: string;
  body: string;
  href: string;
  linkLabel: string;
  helpHref: string;
  /** Het mp4-bestand van de video, met de duur voor naast de link. */
  video: { href: string; duration: string } | null;
};

export async function loadOpenIntegrationNotices(
  supabase: Client,
  profileId: string,
): Promise<OpenIntegrationNotice[]> {
  const { data, error } = await supabase
    .from("integration_notices")
    .select("id, integration, body, created_at")
    .eq("profile_id", profileId)
    .is("seen_at", null)
    .is("resolved_at", null)
    .order("created_at", { ascending: true })
    .limit(10);
  // Zonder 0307 bestaat de tabel niet: dan gewoon geen melding.
  if (error || !data || data.length === 0) return [];

  const rows = (data as { id: string; integration: string; body: string }[]).filter((row) =>
    isNoticeKind(row.integration),
  );
  if (rows.length === 0) return [];

  const admin = createAdminClient();
  // Meldingen over een ontbrekende koppeling en over liggende concepten (0380)
  // lossen vanzelf op; de melding over ritten via Strava (0343) blijft tot het
  // lid hem zag.
  const needsCheck = rows.some((row) => isNoticeIntegration(row.integration));
  const [member] = needsCheck
    ? await loadMemberIntegrationInputs(admin, { profileIds: [profileId] })
    : [];
  const missing = new Set<string>(
    member
      ? memberIntegrations(member.input)
          .filter((item) => item.missing)
          .map((item) => item.key as string)
      : NOTICE_INTEGRATIONS,
  );
  // Liggende concepten (0380): open zolang er nog een concept ligt, bij het
  // lid zelf of bij een renner van deze trainer.
  const draftsOpen = await draftNoticesOpen(admin, profileId, rows);
  // Meetcheck (0381): open zolang het lid nog een open signaal heeft.
  const meetcheckOpen = rows.some((row) => row.integration === MEETCHECK_NOTICE)
    ? await hasOpenMeetcheckSignal(admin, profileId)
    : false;
  const stillOpen = (integration: string) => {
    if (integration === PLAN_DRAFT_NOTICE) return draftsOpen.plan;
    if (integration === TRAINER_DRAFT_NOTICE) return draftsOpen.trainer;
    if (integration === MEETCHECK_NOTICE) return meetcheckOpen;
    return !isNoticeIntegration(integration) || missing.has(integration);
  };

  const resolved = rows.filter((row) => !stillOpen(row.integration)).map((row) => row.id);
  if (resolved.length > 0) {
    await admin
      .from("integration_notices")
      .update({ resolved_at: new Date().toISOString() })
      .in("id", resolved)
      .eq("profile_id", profileId)
      .then(
        () => null,
        () => null,
      );
  }

  const open = rows.filter((row) => stillOpen(row.integration));
  if (open.length === 0) return [];
  const capFull = open.some((row) => row.integration === "strava") ? await stravaCapIsFull(admin) : false;

  // Per koppeling één melding: is er twee keer verstuurd, dan telt de nieuwste
  // tekst, maar gaan ze allebei op gezien.
  const byIntegration = new Map<string, { ids: string[]; body: string; integration: string }>();
  for (const row of open) {
    const current = byIntegration.get(row.integration);
    if (current) {
      current.ids.push(row.id);
      current.body = row.body;
    } else {
      byIntegration.set(row.integration, { ids: [row.id], body: row.body, integration: row.integration });
    }
  }

  return [...byIntegration.values()].map((entry) => {
    const template = noticeKindTemplate(entry.integration as NoticeKind, {
      stravaCapFull: capFull,
    });
    return {
      id: entry.ids.join(","),
      title: template.title,
      body: entry.body,
      href: template.href,
      linkLabel: template.linkLabel,
      helpHref: template.helpHref,
      video: template.video
        ? { href: helpVideoHref(template.video), duration: helpVideoDuration(helpVideo(template.video).seconds) }
        : null,
    };
  });
}

/**
 * Liggen er nog concepten? Bij een fout blijft de melding open: liever een
 * keer te veel dan dat hij verdwijnt terwijl het concept er nog ligt.
 */
async function draftNoticesOpen(
  admin: Client,
  profileId: string,
  rows: { integration: string }[],
): Promise<{ plan: boolean; trainer: boolean }> {
  const wantsPlan = rows.some((row) => row.integration === PLAN_DRAFT_NOTICE);
  const wantsTrainer = rows.some((row) => row.integration === TRAINER_DRAFT_NOTICE);
  const result = { plan: true, trainer: true };
  if (wantsPlan) {
    result.plan = await staleDraftPlans(admin, [profileId])
      .then((drafts) => drafts.has(profileId))
      .catch(() => true);
  }
  if (wantsTrainer) {
    result.trainer = await (async () => {
      const { data, error } = await admin
        .from("training_coach_assignments")
        .select("athlete_id")
        .eq("trainer_id", profileId)
        .eq("status", "active");
      if (error) return true;
      const athletes = ((data ?? []) as { athlete_id: string }[]).map((row) => row.athlete_id);
      const drafts = await staleDraftPlans(admin, athletes);
      return drafts.size > 0;
    })().catch(() => true);
  }
  return result;
}
