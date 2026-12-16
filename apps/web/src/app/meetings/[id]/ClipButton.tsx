"use client";
import { useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { clipWindow, formatClock } from "@/lib/view";
import { playClip } from "./actions";

let current: HTMLAudioElement | null = null;   // only one clip plays at a time

/** Plays a short window around `at` seconds. Fetches a fresh 5-minute signed link on every click (each click is logged). */
export function ClipButton({ meetingId, at, duration, label }: { meetingId: string; at: number; duration: number | null; label?: string }) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "playing">("idle");
  const [error, setError] = useState<string | null>(null);

  async function click() {
    if (state === "playing") { audio.current?.pause(); setState("idle"); return; }
    setError(null); setState("loading");
    const res = await playClip(meetingId, at);
    if ("error" in res) { setError(res.error); setState("idle"); return; }
    const { start, end } = clipWindow(at, duration);
    current?.pause();
    const a = new Audio(res.url);
    audio.current = a; current = a;
    a.addEventListener("loadedmetadata", () => { a.currentTime = start; void a.play().then(() => setState("playing")).catch(() => { setError("Your browser could not play this audio."); setState("idle"); }); }, { once: true });
    a.addEventListener("timeupdate", () => { if (a.currentTime >= end) { a.pause(); setState("idle"); } });
    a.addEventListener("ended", () => setState("idle"));
    a.addEventListener("error", () => { setError("Could not load the audio."); setState("idle"); });
  }
  return (
    <span>
      <button type="button" className={`play ${state === "playing" ? "on" : ""}`} onClick={click} disabled={state === "loading"} aria-label={state === "playing" ? "Stop clip" : `Play clip at ${formatClock(at)}`}>
        <Icon name={state === "playing" ? "stop" : "play"} size={11} />{state === "loading" ? "Loading" : state === "playing" ? "Stop" : (label ?? formatClock(at))}
      </button>
      {error && <span className="error small" style={{ marginLeft: 8 }}>{error}</span>}
    </span>
  );
}
