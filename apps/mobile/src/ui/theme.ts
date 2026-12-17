// Superb Realty brand: deep purple #493076 and gold #D7B56D, sampled from the logo.
export const c = {
  brand: "#493076", brandDark: "#382458", gold: "#D7B56D", goldDark: "#8F7226", goldSoft: "#FBF4E3",
  bg: "#F7F5FA", card: "#FFFFFF", text: "#1D1630", muted: "#6B6480", line: "#E9E4F0",
  primary: "#493076", primarySoft: "#F1ECF8", danger: "#DC2626", dangerSoft: "#FDECEC",
  ok: "#047857", okSoft: "#E3F6EE", warn: "#8F7226", warnSoft: "#FBF4E3", info: "#493076", infoSoft: "#F1ECF8",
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
