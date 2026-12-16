// Structured JSON logs. Always pass IDs only: never names, phones or transcript text.
export interface LogFields { meeting_id?: string; stage: string; [k: string]: unknown }
export type Logger = (level: "info" | "warn" | "error", msg: string, f: LogFields) => void;
export const log: Logger = (level, msg, f) => console.log(JSON.stringify({ t: new Date().toISOString(), level, msg, ...f }));
