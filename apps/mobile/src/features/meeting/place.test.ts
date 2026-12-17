import { describe, expect, it } from "vitest";
import { chooseLocationName, formatPlace } from "./place";

describe("formatPlace", () => {
  it("joins locality and city", () => expect(formatPlace({ district: "Andheri West", city: "Mumbai" })).toBe("Andheri West, Mumbai"));
  it("drops house numbers and plus codes used as names", () => {
    expect(formatPlace({ name: "12", district: "Powai", city: "Mumbai" })).toBe("Powai, Mumbai");
    expect(formatPlace({ name: "7JMF+4X", district: "Powai", city: "Mumbai" })).toBe("Powai, Mumbai");
  });
  it("keeps a real place name and removes duplicates", () => expect(formatPlace({ name: "Mumbai", city: "Mumbai", district: "Bandra" })).toBe("Mumbai, Bandra"));
  it("falls back to subregion/region and handles empty input", () => {
    expect(formatPlace({ subregion: "Thane", region: "Maharashtra" })).toBe("Thane, Maharashtra");
    expect(formatPlace({})).toBeNull();
    expect(formatPlace(null)).toBeNull();
  });
  it("caps the length", () => expect(formatPlace({ city: "x".repeat(500) })?.length).toBe(200));
});

describe("chooseLocationName", () => {
  it("prefers what the rep typed", () => expect(chooseLocationName("  Lodha  Palava site office ", "Dombivli, Thane")).toBe("Lodha Palava site office"));
  it("falls back to the detected place when nothing is typed", () => {
    expect(chooseLocationName("", "Powai, Mumbai")).toBe("Powai, Mumbai");
    expect(chooseLocationName("   ", "Powai, Mumbai")).toBe("Powai, Mumbai");
  });
  it("returns null when there is no name at all, and caps length", () => {
    expect(chooseLocationName(undefined, null)).toBeNull();
    expect(chooseLocationName("x".repeat(300), null)?.length).toBe(200);
  });
});
