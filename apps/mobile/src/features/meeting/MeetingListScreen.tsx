import { useCallback, useEffect, useState } from "react";
import { Button, FlatList, Text, View } from "react-native";
import { isMissingAudio, meetingStatus } from "@sr/shared";
import { listMyMeetings, type MeetingListRow } from "./api";

export function MeetingListScreen({ onNew, onForm, onAttach, refreshKey }: { onNew: () => void; onForm: (id: string) => void; onAttach: (id: string) => void; refreshKey: number }) {
  const [rows, setRows] = useState<MeetingListRow[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(() => { listMyMeetings().then(setRows).catch((e: Error) => setErr(e.message)); }, []);
  useEffect(load, [load, refreshKey]);
  return (
    <View style={{ flex: 1, padding: 16, gap: 8 }}>
      <Button title="Log new meeting" onPress={onNew} />
      {err && <Text style={{ color: "crimson" }}>{err}</Text>}
      <FlatList data={rows} keyExtractor={(m) => m.id} onRefresh={load} refreshing={false} renderItem={({ item }) => {
        const status = meetingStatus.parse(item.status);
        const missing = isMissingAudio({ status, started_at: new Date(item.started_at) });
        return (
          <View style={{ paddingVertical: 8, borderBottomWidth: 1 }}>
            <Text style={{ fontWeight: "600" }}>{item.clients?.name} · {item.projects?.name}</Text>
            <Text>{item.type.replace("_", " ")} · {new Date(item.started_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}</Text>
            <Text>{status}{missing ? " · ⚠ audio missing" : ""}</Text>
            {status === "logged" && <Button title="Attach audio" onPress={() => onAttach(item.id)} />}
            {!item.ended_at && <Button title="Add post-meeting form" onPress={() => onForm(item.id)} />}
          </View>
        );
      }} />
    </View>
  );
}
