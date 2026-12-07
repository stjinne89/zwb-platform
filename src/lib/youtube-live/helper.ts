import "server-only";

import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { decryptSecret, encryptSecret } from "@/lib/crypto/secrets";
import {
  encodePairingCode,
  newHelperSecrets,
  reportIsValid,
  signedCommand,
  type CommandAction,
  type ObsState,
  type PlannedStart,
} from "@/lib/youtube-live/helper-protocol";

// De stream-hulp op de pc of Mac van een lid (livestreams, fase 3, 0340).

/** Zo lang na de laatste melding geldt de hulp als aan (hij meldt elke tien minuten). */
export const HELPER_ONLINE_MS = 15 * 60 * 1000;

export function channelHash(channel: string): string {
  return createHash("sha256").update(channel).digest("hex");
}

export function helperOnline(lastSeenAt: string | null | undefined, now = new Date()): boolean {
  return Boolean(lastSeenAt && now.getTime() - Date.parse(lastSeenAt) <= HELPER_ONLINE_MS);
}

/**
 * Een nieuwe koppelcode. Een oude hulp werkt daarna niet meer: kanaal en geheim
 * zijn vervangen. De code wordt niet bewaard, alleen kanaal en geheim.
 */
export async function createHelperPairing(admin: SupabaseClient, profileId: string): Promise<string> {
  const site = process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/+$/, "");
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!site || !supabaseUrl || !anonKey) throw new Error("Site- of Supabase-adres ontbreekt.");
  const { channel, secret } = newHelperSecrets();
  const { error } = await admin.from("stream_helpers").upsert(
    {
      profile_id: profileId,
      channel_hash: channelHash(channel),
      channel_enc: encryptSecret(channel),
      secret_enc: encryptSecret(secret),
      obs_state: null,
      reported_at: null,
      last_seen_at: null,
      created_at: new Date().toISOString(),
    },
    { onConflict: "profile_id" },
  );
  if (error) throw new Error(error.message);
  return encodePairingCode({ v: 1, site, supabaseUrl, anonKey, channel, secret });
}

export async function removeHelper(admin: SupabaseClient, profileId: string): Promise<void> {
  const { error } = await admin.from("stream_helpers").delete().eq("profile_id", profileId);
  if (error) throw new Error(error.message);
}

/**
 * Stuurt start, stop of plan over Supabase Realtime naar het kanaal van de hulp.
 * Plan (0386): de hulp meldt zich meteen en krijgt zo de nieuwe planning.
 */
export async function sendHelperCommand(
  admin: SupabaseClient,
  profileId: string,
  action: CommandAction,
  now = Date.now(),
): Promise<void> {
  const { data, error } = await admin
    .from("stream_helpers")
    .select("channel_enc, secret_enc")
    .eq("profile_id", profileId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Geen hulp-app gekoppeld.");
  const row = data as { channel_enc: string; secret_enc: string };
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!supabaseUrl || !serviceKey) throw new Error("Supabase is niet ingericht.");
  const res = await fetch(`${supabaseUrl.replace(/\/+$/, "")}/realtime/v1/api/broadcast`, {
    method: "POST",
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messages: [
        {
          topic: decryptSecret(row.channel_enc),
          event: "command",
          payload: signedCommand(decryptSecret(row.secret_enc), action, now),
          private: false,
        },
      ],
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Realtime-broadcast ${res.status}`);
}

/**
 * Een terugmelding van de hulp: het lid, of null bij een onbekend kanaal of een
 * foute handtekening.
 */
export async function recordHelperReport(
  admin: SupabaseClient,
  body: { channel?: unknown; state?: unknown; ts?: unknown; sig?: unknown },
  now = new Date(),
): Promise<string | null> {
  if (typeof body.channel !== "string" || body.channel.length < 20 || body.channel.length > 200) return null;
  const { data } = await admin
    .from("stream_helpers")
    .select("profile_id, secret_enc, reported_at")
    .eq("channel_hash", channelHash(body.channel))
    .maybeSingle();
  const row = data as { profile_id: string; secret_enc: string; reported_at: string | null } | null;
  if (!row) return null;
  const previous = row.reported_at ? Date.parse(row.reported_at) : null;
  const report = { state: body.state, ts: body.ts, sig: body.sig };
  if (!reportIsValid(decryptSecret(row.secret_enc), report, now.getTime(), previous)) return null;
  const { error } = await admin
    .from("stream_helpers")
    .update({
      obs_state: report.state as ObsState,
      reported_at: new Date(report.ts as number).toISOString(),
      last_seen_at: now.toISOString(),
    })
    .eq("profile_id", row.profile_id);
  return error ? null : row.profile_id;
}

/** Zo ver vooruit krijgt de hulp de planning; hij meldt zich elke tien minuten. */
const PLAN_AHEAD_MS = 24 * 60 * 60 * 1000;
/** Een minuut na de geplande tijd start de hulp niet meer (stream-hulp/src/schedule.ts). */
const PLAN_LATE_MS = 60_000;

/**
 * De streams van dit lid met OBS vanzelf starten aan (0386), die nog moeten
 * beginnen. Zonder 0386 (geen kolom) een lege planning.
 */
export async function helperPlan(admin: SupabaseClient, profileId: string, now = new Date()): Promise<PlannedStart[]> {
  const { data, error } = await admin
    .from("event_streams")
    .select("id, scheduled_start_at, events(title)")
    .eq("profile_id", profileId)
    .eq("auto_start", true)
    .eq("status", "gepland")
    .neq("source", "extra")
    .gte("scheduled_start_at", new Date(now.getTime() - PLAN_LATE_MS).toISOString())
    .lte("scheduled_start_at", new Date(now.getTime() + PLAN_AHEAD_MS).toISOString())
    .order("scheduled_start_at")
    .limit(10);
  if (error) return [];
  type Row = { id: string; scheduled_start_at: string; events: { title: string | null } | { title: string | null }[] | null };
  return ((data ?? []) as Row[]).map((row) => {
    const event = Array.isArray(row.events) ? row.events[0] : row.events;
    return { id: row.id, startAt: Date.parse(row.scheduled_start_at), title: event?.title?.trim() || "Stream" };
  });
}

/** Vraagt de hulp de planning te verversen; zonder hulp of bij een fout gewoon niets. */
export async function refreshHelperPlan(admin: SupabaseClient, profileId: string): Promise<void> {
  const { data } = await admin.from("stream_helpers").select("profile_id").eq("profile_id", profileId).maybeSingle();
  if (!data) return;
  await sendHelperCommand(admin, profileId, "plan").catch((err) => console.error("[livestream/helper-plan]", err));
}
