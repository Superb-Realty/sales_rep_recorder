import { describe, it, expect } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { media } from "./media-ffmpeg";

const has = (() => { try { execFileSync("ffmpeg", ["-version"], { stdio: "ignore" }); return true; } catch { return false; } })();

describe.skipIf(!has)("ffmpeg normalize (real)", () => {
  it("makes mono Opus at about 24 kbps and reports duration", async () => {
    const dir = mkdtempSync(join(tmpdir(), "sr-ff-"));
    const src = join(dir, "in.m4a"), out = join(dir, "out.opus");
    execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "sine=frequency=440:duration=10", "-ac", "2", "-c:a", "aac", src]);
    const r = await media.normalize(src, out);
    expect(r.durationSeconds).toBeGreaterThan(9); expect(r.durationSeconds).toBeLessThan(11);
    const p = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_name,channels,sample_rate", "-of", "json", out]).toString()) as { streams: { codec_name: string; channels: number }[] };
    expect(p.streams[0]?.codec_name).toBe("opus"); expect(p.streams[0]?.channels).toBe(1);
    const size = Number(execFileSync("stat", ["-f", "%z", out]).toString());
    expect((size * 8) / r.durationSeconds / 1000).toBeLessThan(40);   // kbps, loose upper bound incl. container
  });
});
