import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));
vi.mock("@/lib/events/zwift-club", () => ({ fetchEntrants: vi.fn(), fetchZwiftEvent: vi.fn() }));

import { championshipZwiftIds } from "@/lib/omnium/zwift-entrants";

// Bij het clubkampioenschap tellen leden én rosternamen zonder account
// (eigenaar, 2026-12-08: "Ook rosternamen").

function fakeAdmin(tables: Record<string, Array<{ zwift_id: string | null }>>) {
  const filters: Record<string, string[]> = {};
  const admin = {
    from(table: string) {
      filters[table] = [];
      const query = {
        select: () => query,
        eq: (column: string, value: unknown) => (filters[table].push(`${column}=${value}`), query),
        is: (column: string, value: unknown) => (filters[table].push(`${column} is ${value}`), query),
        not: (column: string, op: string, value: unknown) => (filters[table].push(`${column} not ${op} ${value}`), query),
        then: (resolve: (value: { data: unknown; error: null }) => void) => resolve({ data: tables[table] ?? [], error: null }),
      };
      return query;
    },
  };
  return { admin: admin as never, filters };
}

describe("wie meetelt bij het clubkampioenschap", () => {
  it("neemt goedgekeurde leden en rosternamen zonder account, met een geldige Zwift-ID", async () => {
    const { admin, filters } = fakeAdmin({
      profiles: [{ zwift_id: " 100 " }, { zwift_id: "abc" }],
      roster_entries: [{ zwift_id: "200" }, { zwift_id: "100" }, { zwift_id: null }],
    });
    expect([...(await championshipZwiftIds(admin))].sort()).toEqual(["100", "200"]);
    expect(filters.profiles).toEqual(expect.arrayContaining(["is_approved=true", "is_test=false"]));
    expect(filters.roster_entries).toEqual(expect.arrayContaining(["claimed_by is null"]));
  });
});
