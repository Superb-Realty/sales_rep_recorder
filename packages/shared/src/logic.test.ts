import { describe, it, expect } from "vitest";
import { normalizePhone, validateDraft, postMeetingForm } from "./index";

const ok = { clientId: "c", newClient: null, projectId: "p", type: "office", consent: true } as const;

describe("normalizePhone", () => {
  it.each([["98200 12345", "+919820012345"], ["+91-98200-12345", "+919820012345"], ["09820012345", "+919820012345"]])("%s", (i, o) => expect(normalizePhone(i)).toBe(o));
  it.each(["12345", "5820012345", "abc"])("rejects %s", (i) => expect(normalizePhone(i)).toBeNull());
});
describe("validateDraft", () => {
  it("accepts a complete draft", () => expect(validateDraft(ok)).toEqual([]));
  it("blocks without consent", () => expect(validateDraft({ ...ok, consent: false })).toContain("Consent must be confirmed before logging"));
  it("needs a client", () => expect(validateDraft({ ...ok, clientId: null })).toHaveLength(1));
  it("validates new client phone", () => expect(validateDraft({ ...ok, clientId: null, newClient: { name: "Asha", phone: "1" } })).toHaveLength(1));
  it("needs project and type", () => expect(validateDraft({ ...ok, projectId: null, type: null })).toHaveLength(2));
});
describe("postMeetingForm", () => {
  it("requires interest", () => expect(postMeetingForm.safeParse({}).success).toBe(false));
  it("accepts minimal", () => expect(postMeetingForm.safeParse({ interest: "warm" }).success).toBe(true));
});
