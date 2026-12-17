/** Builds a short human-readable place ("Andheri West, Mumbai") from a reverse-geocode result. Returns null if nothing usable. */
export interface GeoAddress { name?: string | null; street?: string | null; district?: string | null; subregion?: string | null; city?: string | null; region?: string | null }

export function formatPlace(a: GeoAddress | null | undefined): string | null {
  if (!a) return null;
  const clean = (v?: string | null) => (v ?? "").trim();
  // `name` is often a house number or plus-code; keep it only if it reads like a place name.
  const name = /^[\d\W]*$/.test(clean(a.name)) || /^[A-Z0-9]{4}\+[A-Z0-9]{2,}/.test(clean(a.name)) ? "" : clean(a.name);
  const parts = [name || clean(a.street), clean(a.district) || clean(a.subregion), clean(a.city) || clean(a.region)].filter(Boolean);
  const unique = parts.filter((p, i) => parts.findIndex((q) => q.toLowerCase() === p.toLowerCase()) === i);
  const out = unique.join(", ").slice(0, 200);
  return out || null;
}

/** The rep's own location name wins; otherwise the auto-detected one; otherwise nothing. Always trimmed and capped. */
export function chooseLocationName(typed: string | null | undefined, detected: string | null | undefined): string | null {
  const t = (typed ?? "").replace(/\s+/g, " ").trim();
  return (t || (detected ?? "").trim() || null)?.slice(0, 200) ?? null;
}
