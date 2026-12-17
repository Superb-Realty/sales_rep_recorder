import { useCallback, useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { BrandMark, Button, Card, ErrorText, Field, Muted, Screen } from "../../ui/kit";
import { c } from "../../ui/theme";
import { loadQueue, runner, saveQueue } from "../upload/deps";
import { retryFailed, type UploadItem } from "../upload/queue";
import { listClients, listMyMeetings, type ClientRow, type MeetingListRow } from "./api";
import { MeetingCard } from "./MeetingCard";

export function MeetingListScreen({ onNew, onClient, onForm, onAttach, onSignOut, refreshKey }: { onNew: () => void; onClient: (c: ClientRow) => void; onForm: (id: string) => void; onAttach: (id: string) => void; onSignOut: () => void; refreshKey: number }) {
  const [rows, setRows] = useState<MeetingListRow[] | null>(null);
  const [queue, setQueue] = useState<UploadItem[]>([]);
  const [clients, setClients] = useState<ClientRow[]>([]);
  const [q, setQ] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    try { setRows(await listMyMeetings()); setErr(null); } catch (e) { setErr(e instanceof Error ? e.message : "Failed to load"); }
    setRefreshing(false);
  }, []);
  useEffect(() => { void load(); }, [load, refreshKey]);
  useEffect(() => { void listClients().then(setClients).catch(() => undefined); }, [refreshKey]);
  const term = q.trim().toLowerCase();
  const searching = term.length > 0;
  const results = clients.filter((x) => (x.name + " " + x.phone).toLowerCase().includes(term)).slice(0, 20);
  useEffect(() => {
    const t = setInterval(() => void loadQueue().then(setQueue), 3000);
    void loadQueue().then(setQueue);
    return () => clearInterval(t);
  }, []);

  const active = queue.filter((q) => q.state !== "done" && q.state !== "failed");
  const failed = queue.filter((q) => q.state === "failed");

  return (
    <Screen title="Meetings" subtitle="Your logged client meetings" right={<Button title="Sign out" variant="onDark" small onPress={onSignOut} />}>
      <Field label="Search client" placeholder="Client name or phone" value={q} onChangeText={setQ} autoCorrect={false} />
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
      {!searching && rows === null && !err && <Muted>Loading…</Muted>}
      {!searching && rows?.length === 0 && (
        <Card style={{ alignItems: "center", paddingVertical: 32 }}>
          <BrandMark size={52} />
          <Text style={{ fontWeight: "600", color: c.text }}>No meetings yet</Text>
          <Muted>Tap “Log new meeting” after you meet a client.</Muted>
        </Card>
      )}
      {searching ? (
        <>
          {results.map((x) => (
            <Pressable key={x.id} onPress={() => onClient(x)}>
              <Card>
                <Text style={{ fontSize: 17, fontWeight: "700", color: c.text }}>{x.name}</Text>
                <Muted>{x.phone} · tap to see meetings</Muted>
              </Card>
            </Pressable>
          ))}
          {results.length === 0 && <Muted>No client matches “{q.trim()}”. Use “Log new meeting” to add a new client.</Muted>}
        </>
      ) : (
        <>
          {rows?.map((m) => <MeetingCard key={m.id} m={m} onForm={onForm} onAttach={onAttach} onClient={onClient} />)}
        </>
      )}
      <View style={{ height: 1 }} />
      <Button title="Refresh" variant="ghost" onPress={() => void load()} busy={refreshing} />
    </Screen>
  );
}
