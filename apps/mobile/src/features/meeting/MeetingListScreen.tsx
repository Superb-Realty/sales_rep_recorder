import { useCallback, useEffect, useState } from "react";
import { Text, View } from "react-native";
import { isMissingAudio, meetingStatus } from "@sr/shared";
import { Badge, BrandMark, Button, Card, ErrorText, Muted, Row, Screen } from "../../ui/kit";
import { c, statusColors } from "../../ui/theme";
import { loadQueue, runner, saveQueue } from "../upload/deps";
import { retryFailed, type UploadItem } from "../upload/queue";
import { listMyMeetings, type MeetingListRow } from "./api";

const fmt = (iso: string) => new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export function MeetingListScreen({ onNew, onForm, onAttach, onSignOut, refreshKey }: { onNew: () => void; onForm: (id: string) => void; onAttach: (id: string) => void; onSignOut: () => void; refreshKey: number }) {
  const [rows, setRows] = useState<MeetingListRow[] | null>(null);
  const [queue, setQueue] = useState<UploadItem[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    try { setRows(await listMyMeetings()); setErr(null); } catch (e) { setErr(e instanceof Error ? e.message : "Failed to load"); }
    setRefreshing(false);
  }, []);
  useEffect(() => { void load(); }, [load, refreshKey]);
  useEffect(() => {
    const t = setInterval(() => void loadQueue().then(setQueue), 3000);
    void loadQueue().then(setQueue);
    return () => clearInterval(t);
  }, []);

  const active = queue.filter((q) => q.state !== "done" && q.state !== "failed");
  const failed = queue.filter((q) => q.state === "failed");

  return (
    <Screen title="Meetings" subtitle="Your logged client meetings" right={<Button title="Sign out" variant="onDark" small onPress={onSignOut} />}>
      <Button title="＋  Log new meeting" variant="gold" onPress={onNew} />
      {active.length > 0 && (
        <Card style={{ backgroundColor: c.infoSoft }}>
          <Text style={{ color: c.info, fontWeight: "600" }}>Uploading {active.length} file{active.length > 1 ? "s" : ""}…</Text>
          {active.map((q) => (
            <Muted key={q.id}>{q.fileName}: {q.state}{q.attempts > 0 ? ` (attempt ${q.attempts})` : ""}{q.error ? ` — ${q.error}` : ""}</Muted>
          ))}
          <Muted>Wi-Fi only unless you allowed mobile data. Keep the app open.</Muted>
          <Button title="Upload now" small variant="secondary" onPress={() => void loadQueue().then((q) => saveQueue(q.map((x) => ({ ...x, nextAttemptAt: 0 })))).then(() => runner.tick())} />
        </Card>
      )}
      {failed.length > 0 && (
        <Card style={{ backgroundColor: c.dangerSoft }}>
          <Text style={{ color: c.danger, fontWeight: "600" }}>{failed.length} upload{failed.length > 1 ? "s" : ""} failed</Text>
          <Muted>{failed[0]?.error ?? ""}</Muted>
          <Button title="Retry" small variant="secondary" onPress={() => void loadQueue().then((q) => saveQueue(retryFailed(q, Date.now()))).then(() => runner.tick())} />
        </Card>
      )}
      <ErrorText>{err}</ErrorText>
      {rows === null && !err && <Muted>Loading…</Muted>}
      {rows?.length === 0 && (
        <Card style={{ alignItems: "center", paddingVertical: 32 }}>
          <BrandMark size={52} />
          <Text style={{ fontWeight: "600", color: c.text }}>No meetings yet</Text>
          <Muted>Tap “Log new meeting” after you meet a client.</Muted>
        </Card>
      )}
      {rows?.map((m) => {
        const status = meetingStatus.parse(m.status);
        const missing = isMissingAudio({ status, started_at: new Date(m.started_at) });
        const sc = statusColors[status] ?? statusColors.logged!;
        return (
          <Card key={m.id}>
            <Row style={{ justifyContent: "space-between", flexWrap: "nowrap" }}>
              <Text style={{ fontSize: 17, fontWeight: "700", color: c.text, flex: 1 }} numberOfLines={1}>{m.clients?.name ?? "Client"}</Text>
              <Badge label={missing ? "Audio missing" : sc.label} bg={missing ? c.dangerSoft : sc.bg} fg={missing ? c.danger : sc.fg} />
            </Row>
            <Muted>{m.projects?.name} · {m.type.replace("_", " ")} · {fmt(m.started_at)}</Muted>
            {m.start_place ? <Muted>📍 {m.start_place}</Muted> : null}
            {(status === "logged" || !m.ended_at) && (
              <Row style={{ marginTop: 6 }}>
                {status === "logged" && <Button title="Attach audio" small onPress={() => onAttach(m.id)} />}
                {!m.ended_at && <Button title="Post-meeting form" small variant="secondary" onPress={() => onForm(m.id)} />}
              </Row>
            )}
          </Card>
        );
      })}
      <View style={{ height: 1 }} />
      <Button title="Refresh" variant="ghost" onPress={() => void load()} busy={refreshing} />
    </Screen>
  );
}
