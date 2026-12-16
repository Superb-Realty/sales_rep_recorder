import { useEffect, useState } from "react";
import { Button, FlatList, Pressable, Switch, Text, TextInput, View } from "react-native";
import * as Location from "expo-location";
import { MEETING_TYPES, validateDraft, type MeetingDraft } from "@sr/shared";
import { listClients, listProjects, logMeeting, type ClientRow, type ProjectRow } from "./api";

const sel = (on: boolean) => ({ padding: 10, borderWidth: 1, backgroundColor: on ? "#dbeafe" : "white" });

export function NewMeetingScreen({ onLogged, onCancel }: { onLogged: (id: string) => void; onCancel: () => void }) {
  const [clients, setClients] = useState<ClientRow[]>([]);
  const [projects, setProjects] = useState<ProjectRow[]>([]);
  const [draft, setDraft] = useState<MeetingDraft>({ clientId: null, newClient: null, projectId: null, type: null, consent: false });
  const [creating, setCreating] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void Promise.all([listClients(), listProjects()]).then(([c, p]) => { setClients(c); setProjects(p); }).catch((e: Error) => setErr(e.message));
  }, []);

  const errors = validateDraft(draft);

  async function submit() {
    setBusy(true); setErr(null);
    try {
      let gps: { lat: number; lng: number } | null = null;
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.granted) {
        const p = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        gps = { lat: p.coords.latitude, lng: p.coords.longitude };
      }
      onLogged(await logMeeting(draft, gps));
    } catch (e) { setErr(e instanceof Error ? e.message : "Failed"); }
    setBusy(false);
  }

  return (
    <View style={{ padding: 16, gap: 10, flex: 1 }}>
      <Text style={{ fontWeight: "600" }}>Client</Text>
      {creating ? (
        <View style={{ gap: 6 }}>
          <TextInput placeholder="Name" style={{ borderWidth: 1, padding: 8 }} onChangeText={(name) => setDraft((d) => ({ ...d, clientId: null, newClient: { name, phone: d.newClient?.phone ?? "" } }))} />
          <TextInput placeholder="Mobile" keyboardType="phone-pad" style={{ borderWidth: 1, padding: 8 }} onChangeText={(phone) => setDraft((d) => ({ ...d, clientId: null, newClient: { name: d.newClient?.name ?? "", phone } }))} />
          <Button title="Pick existing instead" onPress={() => { setCreating(false); setDraft((d) => ({ ...d, newClient: null })); }} />
        </View>
      ) : (
        <>
          <FlatList style={{ maxHeight: 160 }} data={clients} keyExtractor={(c) => c.id} renderItem={({ item }) => (
            <Pressable onPress={() => setDraft((d) => ({ ...d, clientId: item.id, newClient: null }))} style={sel(draft.clientId === item.id)}>
              <Text>{item.name} · {item.phone}</Text>
            </Pressable>)} />
          <Button title="+ New client" onPress={() => { setCreating(true); setDraft((d) => ({ ...d, clientId: null })); }} />
        </>
      )}
      <Text style={{ fontWeight: "600" }}>Project</Text>
      {projects.map((p) => (
        <Pressable key={p.id} onPress={() => setDraft((d) => ({ ...d, projectId: p.id }))} style={sel(draft.projectId === p.id)}><Text>{p.name}</Text></Pressable>
      ))}
      <Text style={{ fontWeight: "600" }}>Meeting type</Text>
      <View style={{ flexDirection: "row", gap: 6 }}>
        {MEETING_TYPES.map((t) => (
          <Pressable key={t} onPress={() => setDraft((d) => ({ ...d, type: t }))} style={sel(draft.type === t)}><Text>{t.replace("_", " ")}</Text></Pressable>
        ))}
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Switch value={draft.consent} onValueChange={(consent) => setDraft((d) => ({ ...d, consent }))} />
        <Text style={{ flex: 1 }}>I have told the client this meeting is recorded and they agree.</Text>
      </View>
      {err && <Text style={{ color: "crimson" }}>{err}</Text>}
      <Button title={busy ? "Logging…" : "Log meeting"} onPress={submit} disabled={busy || errors.length > 0} />
      <Button title="Cancel" onPress={onCancel} />
    </View>
  );
}
