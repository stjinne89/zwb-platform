import { describe, expect, it } from "vitest";
import {
  cleanNoticeBody,
  isNoticeIntegration,
  isNoticeKind,
  MEETCHECK_NOTICE,
  NOTICE_BODY_MAX,
  NOTICE_INTEGRATIONS,
  NOTICE_KINDS,
  noticeKindTemplate,
  noticeTemplate,
  PLAN_DRAFT_NOTICE,
  STRAVA_STUB_NOTICE,
  stravaStubNoticeBody,
  TRAINER_DRAFT_NOTICE,
} from "@/lib/integrations/notices";
import { readFile, stat } from "node:fs/promises";
import { helpHrefForAnchor } from "@/lib/help-categories";
import { helpVideoHref } from "@/lib/help-videos";

describe("pop-up nog niet gekoppeld", () => {
  it("heeft voor elke koppeling een tekst binnen de grens, en geen voor Zwift", () => {
    for (const integration of NOTICE_INTEGRATIONS) {
      const template = noticeTemplate(integration);
      expect(template.title).toBeTruthy();
      expect(template.href.startsWith("/")).toBe(true);
      expect(cleanNoticeBody(template.body)).toBe(template.body);
    }
    expect(isNoticeIntegration("zwift")).toBe(false);
    expect(isNoticeIntegration("strava")).toBe(true);
  });

  it("wijst bij volle Strava-plekken naar intervals.icu", () => {
    expect(noticeTemplate("strava").href).toBe("/profiel?weergave=bewerken#strava");
    const full = noticeTemplate("strava", { stravaCapFull: true });
    expect(full.href).toBe("/zwbeter-worden/doelen");
    expect(full.helpHref).toBe("/hulp/koppelen#ritten-via-intervals");
    expect(full.video).toBe("zonder-strava");
    expect(full.body).toMatch(/intervals\.icu/);
  });

  it("linkt naar een bestaand hulpanker en een bestaande video", async () => {
    const templates = [
      ...NOTICE_INTEGRATIONS.map((integration) => noticeTemplate(integration)),
      noticeTemplate("strava", { stravaCapFull: true }),
    ];
    for (const template of templates) {
      const anchor = template.helpHref.split("#")[1];
      expect(anchor, template.title).toBeTruthy();
      expect(helpHrefForAnchor(anchor), template.title).toBe(template.helpHref);
      if (template.video) {
        const file = await stat(`public${helpVideoHref(template.video)}`);
        expect(file.size, template.video).toBeGreaterThan(0);
      }
    }
    expect(noticeTemplate("telegram").video).toBeNull();
    expect(noticeTemplate("agenda").video).toBeNull();
  });

  it("schoont de tekst op en weigert leeg of te lang", () => {
    expect(cleanNoticeBody("  hoi\r\n\r\n\r\n\r\ndaar  ")).toBe("hoi\n\ndaar");
    expect(cleanNoticeBody("   ")).toBeNull();
    expect(cleanNoticeBody("x".repeat(NOTICE_BODY_MAX + 1))).toBeNull();
  });

  it("staat in de check van de migratie met precies dezelfde soorten", async () => {
    const created = await readFile("supabase/migrations/0307_integration_notices.sql", "utf8");
    expect(created).toContain(`between 1 and ${NOTICE_BODY_MAX}`);
    const sql = await readFile("supabase/migrations/0381_meetcheck_signals.sql", "utf8");
    const match = /check \(integration in \(([^)]*)\)\)/.exec(sql);
    expect(match).not.toBeNull();
    const ids = [...match![1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
    expect(ids.sort()).toEqual([...NOTICE_KINDS].sort());
  });

  it("heeft een melding voor ritten die via Strava in intervals.icu komen", async () => {
    expect(isNoticeKind(STRAVA_STUB_NOTICE)).toBe(true);
    expect(isNoticeIntegration(STRAVA_STUB_NOTICE)).toBe(false);
    const template = noticeKindTemplate(STRAVA_STUB_NOTICE);
    expect(template.helpHref).toBe("/hulp/koppelen#ritten-via-intervals");
    expect(helpHrefForAnchor("ritten-via-intervals")).toBe(template.helpHref);
    expect(noticeKindTemplate("push")).toEqual(noticeTemplate("push"));
    for (const share of ["all", "part"] as const) {
      const body = stravaStubNoticeBody(share).replaceAll("{kort}", "ZWBasis");
      expect(cleanNoticeBody(body)).toBe(body);
      expect(body).toMatch(/Settings → Connections/);
    }
    expect(stravaStubNoticeBody("part")).toMatch(/^Een deel/);
  });

  it("heeft meldingen voor een liggend concept, voor trainer en lid", () => {
    for (const kind of [TRAINER_DRAFT_NOTICE, PLAN_DRAFT_NOTICE]) {
      expect(isNoticeKind(kind)).toBe(true);
      expect(isNoticeIntegration(kind)).toBe(false);
      const template = noticeKindTemplate(kind);
      expect(cleanNoticeBody(template.body)).toBe(template.body);
      expect(template.href.startsWith("/")).toBe(true);
      expect(helpHrefForAnchor(template.helpHref.split("#")[1])).toBe(template.helpHref);
    }
    expect(noticeKindTemplate(PLAN_DRAFT_NOTICE).href).toBe("/zwbeter-worden/doelen");
  });

  it("heeft een melding voor de Meetcheck die naar Mijn statistieken en de hulp wijst", () => {
    expect(isNoticeKind(MEETCHECK_NOTICE)).toBe(true);
    expect(isNoticeIntegration(MEETCHECK_NOTICE)).toBe(false);
    const template = noticeKindTemplate(MEETCHECK_NOTICE);
    expect(template.href).toBe("/stats/ik#meetcheck");
    expect(cleanNoticeBody(template.body)).toBe(template.body);
    expect(helpHrefForAnchor(template.helpHref.split("#")[1])).toBe(template.helpHref);
  });
});
