import { useEffect } from "react";

declare const require: (m: string) => unknown;
type ShareFile = { path: string; fileName: string; mimeType: string; size: number | null };
type Hook = () => { hasShareIntent: boolean; shareIntent: { files?: ShareFile[] | null }; resetShareIntent: () => void };

// expo-share-intent is a native module: it exists in a dev client but not in Expo Go. Load defensively.
let useNative: Hook | null = null;
try {
  const m = require("expo-share-intent") as { useShareIntent?: Hook; default?: Hook };
  useNative = m.useShareIntent ?? m.default ?? null;
} catch { useNative = null; }

const none = { hasShareIntent: false, shareIntent: { files: null }, resetShareIntent: () => undefined };

/** Calls `onFile` once per shared audio file. No-op in Expo Go. */
export function useSharedAudio(onFile: (f: ShareFile) => void): void {
  const r = (useNative ? useNative() : none);
  useEffect(() => {
    const f = r.shareIntent.files?.[0];
    if (r.hasShareIntent && f) { onFile(f); r.resetShareIntent(); }
  }, [r.hasShareIntent]);
}
