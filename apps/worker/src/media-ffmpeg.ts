import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { Media } from "./ports";

const run = promisify(execFile);

/** Mono Opus ~24 kbps, 16 kHz, metadata stripped. */
export const ffmpegArgs = (inFile: string, outFile: string): string[] =>
  ["-y", "-v", "error", "-i", inFile, "-vn", "-map_metadata", "-1", "-ac", "1", "-ar", "16000", "-c:a", "libopus", "-b:a", "24k", "-application", "voip", "-f", "ogg", outFile];

export const media: Media = {
  async normalize(inFile, outFile) {
    await run("ffmpeg", ffmpegArgs(inFile, outFile));
    const { stdout } = await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", outFile]);
    const durationSeconds = Number(stdout.trim());
    if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) throw new Error("normalized file has no duration");
    return { durationSeconds };
  },
};
