import { describe, it, expect } from "vitest";
import { isMissingAudio, newMeetingInput } from "./index";

describe("shared", () => {
  const old = new Date(Date.now() - 25 * 3600_000);
  it("flags logged meetings older than 24h", () => expect(isMissingAudio({ status: "logged", started_at: old })).toBe(true));
  it("does not flag uploaded meetings", () => expect(isMissingAudio({ status: "uploaded", started_at: old })).toBe(false));
  it("requires consent_at", () => expect(newMeetingInput.safeParse({}).success).toBe(false));
});
