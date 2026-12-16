import { createClient } from "@supabase/supabase-js";
import { readFile, writeFile } from "node:fs/promises";
import type { Blob } from "./ports";

const BUCKET = "meeting-audio";

export function createBlob(url: string, serviceKey: string): Blob {
  const sb = createClient(url, serviceKey, { auth: { persistSession: false } });
  const b = sb.storage.from(BUCKET);
  return {
    async download(path, dest) {
      const { data, error } = await b.download(path);
      if (error || !data) throw new Error(`download ${path}: ${error?.message ?? "empty"}`);
      await writeFile(dest, Buffer.from(await data.arrayBuffer()));
    },
    async upload(path, src, contentType) {
      const { error } = await b.upload(path, await readFile(src), { contentType, upsert: true });
      if (error) throw new Error(`upload ${path}: ${error.message}`);
    },
    async remove(path) {
      const { error } = await b.remove([path]);
      if (error) throw new Error(`remove ${path}: ${error.message}`);
    },
    async signedUrl(path, ttl) {
      const { data, error } = await b.createSignedUrl(path, ttl);
      if (error || !data) throw new Error(`sign ${path}: ${error?.message ?? "empty"}`);
      return data.signedUrl;
    },
  };
}
