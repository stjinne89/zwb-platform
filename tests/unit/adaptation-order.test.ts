import { describe, expect, it } from "vitest";
import { prioritizeCandidates } from "@/lib/training/adaptation-order";

describe("prioritizeCandidates", () => {
  const plans = ["a", "b", "femke", "c", "d"].map((profile_id) => ({ profile_id }));

  it("zet een openstaand verzoek voorop, dan een race, dan de rest", () => {
    const order = prioritizeCandidates(plans, new Set(["femke"]), new Set(["c", "femke"]));
    expect(order.map((plan) => plan.profile_id)).toEqual(["femke", "c", "a", "b", "d"]);
  });

  it("houdt binnen een groep de oude volgorde", () => {
    const order = prioritizeCandidates(plans, new Set(["d", "b"]), new Set());
    expect(order.map((plan) => plan.profile_id)).toEqual(["b", "d", "a", "femke", "c"]);
  });

  it("verandert niets zonder dringende leden", () => {
    expect(prioritizeCandidates(plans, new Set(), new Set())).toEqual(plans);
  });
});
