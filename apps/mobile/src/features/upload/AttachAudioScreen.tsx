import { useEffect, useState } from "react";
import { Button, Pressable, Switch, Text, View } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import { listMyMeetings, type MeetingListRow } from "../meeting/api";
import { enqueue, type UploadItem } from "./queue";
import { loadQueue, loadSettings, runner, saveQueue, saveSettings, stashFile } from "./deps";
import { extOf } from "./queue";

export interface PickedFile { uri: string; name: string; mime: string; size: number }

export function AttachAudioScreen({ initialFile, meetingId, onDone }: { initialFile: PickedFile | null; meetingId: string | null; onDone: () => void }) {
  const [file, setFile] = useState<PickedFile | null>(initialFile);
  const [choices, setChoices] = useState<MeetingListRow[]>([]);
  const [target, setTarget] = useState<string | null>(meetingId);
  const [mobile, setMobile] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    void listMyMeetings().then((m) => setChoices(m.filter((x) => x.status === "logged")));
    void loadSettings().then((s) => setMobile(s.allowMobileData));
  }, []);

  async function pick() {
    const r = await DocumentPicker.getDocumentAsync({ type: ["audio/*", "video/mp4", "application/octet-stream"], copyToCacheDirectory: true });
    const a = r.assets?.[0];
    if (!r.canceled && a) setFile({ uri: a.uri, name: a.name, mime: a.mimeType ?? "", size: a.size ?? 0 });
  }

  async function attach() {
    const m = choices.find((c) => c.id === target);
    if (!file || !m) return;
    try {
      const id = `${m.id}-${Date.now()}`;
      const local = await stashFile(file.uri, id, extOf(file.name));
      const { items, duplicate } = enqueue(await loadQueue(), { id, meetingId: m.id, teamId: m.team_id, localUri: local, fileName: file.name, mime: file.mime, bytes: file.size }, Date.now());
      if (duplicate) { setMsg("This meeting already has audio queued."); return; }
      await saveQueue(items as UploadItem[]);
      void runner.tick();
      onDone();
    } catch (e) { setMsg(e instanceof Error ? e.message : "Failed"); }
  }

  return (
    <View style={{ padding: 16, gap: 10 }}>
      <Text style={{ fontWeight: "600" }}>Attach meeting audio</Text>
      <Text>{file ? `${file.name} (${Math.round(file.size / 1024)} KB)` : "No file selected"}</Text>
      <Button title={file ? "Choose a different file" : "Choose audio file"} onPress={pick} />
      <Text style={{ fontWeight: "600" }}>Which meeting?</Text>
      {choices.length === 0 && <Text>No meetings are waiting for audio.</Text>}
      {choices.map((c) => (
        <Pressable key={c.id} onPress={() => setTarget(c.id)} style={{ padding: 10, borderWidth: 1, backgroundColor: target === c.id ? "#dbeafe" : "white" }}>
          <Text>{c.clients?.name} · {c.projects?.name} · {new Date(c.started_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}</Text>
        </Pressable>
      ))}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Switch value={mobile} onValueChange={(v) => { setMobile(v); void saveSettings({ allowMobileData: v }); }} />
        <Text style={{ flex: 1 }}>Allow upload on mobile data (default: Wi-Fi only)</Text>
      </View>
      {msg && <Text style={{ color: "crimson" }}>{msg}</Text>}
      <Button title="Attach and upload" onPress={attach} disabled={!file || !target} />
      <Button title="Cancel" onPress={onDone} />
    </View>
  );
}
