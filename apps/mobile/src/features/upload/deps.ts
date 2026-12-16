import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Network from "expo-network";
import * as FileSystem from "expo-file-system/legacy";
import * as tus from "tus-js-client";
import { supabase } from "../../lib/supabase";
import { PermanentError, type NetType, type UploadItem, type UploadSettings } from "./queue";
import { createRunner, type RunnerPorts } from "./runner";

const QUEUE_KEY = "sr.upload.queue.v1";
const SETTINGS_KEY = "sr.upload.settings.v1";
const TUS_URLS_KEY = "sr.upload.tusurls.v1";
export const UPLOAD_DIR = `${FileSystem.documentDirectory ?? ""}uploads/`;

export async function loadQueue(): Promise<UploadItem[]> {
  const raw = await AsyncStorage.getItem(QUEUE_KEY);
  return raw ? (JSON.parse(raw) as UploadItem[]) : [];
}
export const saveQueue = (items: UploadItem[]): Promise<void> => AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(items));

export async function loadSettings(): Promise<UploadSettings> {
  const raw = await AsyncStorage.getItem(SETTINGS_KEY);
  return raw ? (JSON.parse(raw) as UploadSettings) : { allowMobileData: false };
}
export const saveSettings = (s: UploadSettings): Promise<void> => AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(s));

/** Copy the picked/shared file into app storage so it survives revoked URIs and app restarts. */
export async function stashFile(srcUri: string, id: string, ext: string): Promise<string> {
  await FileSystem.makeDirectoryAsync(UPLOAD_DIR, { intermediates: true }).catch(() => undefined);
  const dest = `${UPLOAD_DIR}${id}.${ext}`;
  await FileSystem.copyAsync({ from: srcUri, to: dest });
  return dest;
}

async function network(): Promise<NetType> {
  const s = await Network.getNetworkStateAsync();
  if (!s.isConnected || s.isInternetReachable === false) return "none";
  return s.type === Network.NetworkStateType.WIFI || s.type === Network.NetworkStateType.ETHERNET ? "wifi" : "cellular";
}

// Persist TUS upload URLs so a killed app resumes the same upload instead of starting over.
type Stored = Record<string, { urlStorageKey: string; fingerprint: string; uploadUrl: string }>;
const urlStorage = {
  async findAllUploads() { return Object.values(JSON.parse((await AsyncStorage.getItem(TUS_URLS_KEY)) ?? "{}") as Stored); },
  async findUploadsByFingerprint(fp: string) { return (await this.findAllUploads()).filter((u) => u.fingerprint === fp); },
  async removeUpload(key: string) { const m = JSON.parse((await AsyncStorage.getItem(TUS_URLS_KEY)) ?? "{}") as Stored; delete m[key]; await AsyncStorage.setItem(TUS_URLS_KEY, JSON.stringify(m)); },
  async addUpload(fp: string, upload: { uploadUrl?: string }) {
    const m = JSON.parse((await AsyncStorage.getItem(TUS_URLS_KEY)) ?? "{}") as Stored;
    const key = `tus::${fp}`; m[key] = { urlStorageKey: key, fingerprint: fp, uploadUrl: upload.uploadUrl ?? "" };
    await AsyncStorage.setItem(TUS_URLS_KEY, JSON.stringify(m)); return key;
  },
};

async function tusUpload(item: UploadItem): Promise<void> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Not signed in");
  const blob = await (await fetch(item.localUri)).blob();
  await new Promise<void>((resolve, reject) => {
    const up = new tus.Upload(blob, {
      endpoint: `${process.env.EXPO_PUBLIC_SUPABASE_URL}/storage/v1/upload/resumable`,
      headers: { authorization: `Bearer ${token}`, "x-upsert": "false" },
      uploadDataDuringCreation: true,
      removeFingerprintOnSuccess: true,
      retryDelays: [0, 3000, 5000, 10000, 20000],
      chunkSize: 6 * 1024 * 1024,
      metadata: { bucketName: "meeting-audio", objectName: item.objectPath, contentType: item.mime, cacheControl: "3600" },
      fingerprint: async () => `sr-${item.id}`,
      urlStorage: urlStorage as unknown as tus.UrlStorage,
      onError: (e) => reject(e instanceof Error ? e : new Error(String(e))),
      onSuccess: () => resolve(),
    });
    void up.findPreviousUploads().then((prev) => { if (prev[0]) up.resumeFromPreviousUpload(prev[0]); up.start(); });
  });
}

async function complete(item: UploadItem): Promise<void> {
  const { error } = await supabase.rpc("complete_upload", { p_meeting: item.meetingId, p_path: item.objectPath, p_format: item.ext, p_bytes: item.bytes });
  if (!error) return;
  // 42501 (not yours / no consent) and 22023 (bad path) can never succeed on retry.
  if (error.code === "42501" || error.code === "22023") throw new PermanentError(error.message);
  throw new Error(error.message);
}

const ports: RunnerPorts = {
  load: loadQueue, save: saveQueue, upload: tusUpload, complete,
  cleanup: async (i) => { await FileSystem.deleteAsync(i.localUri, { idempotent: true }); },
  network, settings: loadSettings, now: () => Date.now(),
};
export const runner = createRunner(ports);
