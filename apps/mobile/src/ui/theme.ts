export const c = {
  bg: "#F4F5F9", card: "#FFFFFF", text: "#111827", muted: "#6B7280", line: "#E5E7EB",
  primary: "#4338CA", primarySoft: "#E0E7FF", danger: "#DC2626", dangerSoft: "#FEE2E2",
  ok: "#047857", okSoft: "#D1FAE5", warn: "#B45309", warnSoft: "#FEF3C7", info: "#1D4ED8", infoSoft: "#DBEAFE",
};
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 };
export const statusColors: Record<string, { bg: string; fg: string; label: string }> = {
  logged: { bg: c.warnSoft, fg: c.warn, label: "Awaiting audio" },
  uploaded: { bg: c.infoSoft, fg: c.info, label: "Uploaded" },
  normalizing: { bg: c.infoSoft, fg: c.info, label: "Processing" },
  normalized: { bg: c.infoSoft, fg: c.info, label: "Processing" },
  transcribing: { bg: c.infoSoft, fg: c.info, label: "Transcribing" },
  transcribed: { bg: c.infoSoft, fg: c.info, label: "Transcribed" },
  scoring: { bg: c.infoSoft, fg: c.info, label: "Scoring" },
  scored: { bg: c.okSoft, fg: c.ok, label: "Scored" },
  failed: { bg: c.dangerSoft, fg: c.danger, label: "Failed" },
};
