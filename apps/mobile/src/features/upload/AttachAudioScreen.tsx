import { useEffect, useState } from "react";
import { Pressable, Switch, Text } from "react-native";
import { Button, Card, ErrorText, Muted, Row, Screen, SectionTitle } from "../../ui/kit";
import { c } from "../../ui/theme";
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
    <Screen title="Attach audio" subtitle="Upload the phone recording of this meeting" onBack={onDone}>
      <SectionTitle>Audio file</SectionTitle>
      <Card>
        <Text style={{ color: c.text, fontWeight: "600" }}>{file ? file.name : "No file selected"}</Text>
        {file && <Muted>{(file.size / 1024 / 1024).toFixed(1)} MB</Muted>}
        <Button title={file ? "Choose a different file" : "Choose audio file"} variant="secondary" onPress={pick} />
      </Card>
      {meetingId !== null ? (
        <>
          <SectionTitle>For this meeting</SectionTitle>
          {choices.filter((m) => m.id === meetingId).map((m) => (
            <Card key={m.id}>
              <Text style={{ fontWeight: "700", color: c.text, fontSize: 16 }}>{m.clients?.name}</Text>
              <Muted>{m.projects?.name} · {new Date(m.started_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</Muted>
            </Card>
          ))}
        </>
      ) : (<>
      <SectionTitle>Which meeting?</SectionTitle>
      {choices.length === 0 && <Muted>No meetings are waiting for audio.</Muted>}
      {choices.map((m) => {
        const on = target === m.id;
        return (
          <Pressable key={m.id} onPress={() => setTarget(m.id)} style={{ padding: 14, borderRadius: 14, borderWidth: 1, borderColor: on ? c.primary : c.line, backgroundColor: on ? c.primarySoft : "#fff" }}>
            <Text style={{ fontWeight: "600", color: c.text }}>{m.clients?.name}</Text>
            <Muted>{m.projects?.name} · {new Date(m.started_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</Muted>
          </Pressable>
        );
      })}
      </>)}
      <Card>
        <Row style={{ flexWrap: "nowrap" }}>
          <Switch value={mobile} onValueChange={(v) => { setMobile(v); void saveSettings({ allowMobileData: v }); }} />
          <Text style={{ flex: 1, color: c.text }}>Allow upload on mobile data (default: Wi-Fi only)</Text>
        </Row>
      </Card>
      <ErrorText>{msg}</ErrorText>
      <Button title="Attach and upload" onPress={attach} disabled={!file || !target} />
    </Screen>
  );
}
