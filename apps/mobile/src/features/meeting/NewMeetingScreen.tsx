import { useEffect, useState } from "react";
import { Pressable, Switch, Text, View } from "react-native";
import * as Location from "expo-location";
import { MEETING_TYPES, validateDraft, type MeetingDraft } from "@sr/shared";
import { Button, Card, Chip, ErrorText, Field, Muted, Row, Screen, SectionTitle } from "../../ui/kit";
import { c } from "../../ui/theme";
import { listClients, listProjects, logMeeting, type ClientRow, type ProjectRow } from "./api";

const TYPE_LABEL: Record<string, string> = { site_visit: "Site visit", sample_flat: "Sample flat", office: "Office" };

export function NewMeetingScreen({ onLogged, onCancel }: { onLogged: (id: string) => void; onCancel: () => void }) {
  const [clients, setClients] = useState<ClientRow[]>([]);
  const [projects, setProjects] = useState<ProjectRow[]>([]);
  const [draft, setDraft] = useState<MeetingDraft>({ clientId: null, newClient: null, projectId: null, type: null, consent: false });
  const [creating, setCreating] = useState(false);
  const [q, setQ] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void Promise.all([listClients(), listProjects()]).then(([cl, p]) => { setClients(cl); setProjects(p); }).catch((e: Error) => setErr(e.message));
  }, []);

  const errors = validateDraft(draft);
  const shown = clients.filter((x) => (x.name + x.phone).toLowerCase().includes(q.toLowerCase())).slice(0, 6);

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
    <Screen title="Log meeting" subtitle="Record who you are meeting" onBack={onCancel}>
      <SectionTitle>Client</SectionTitle>
      <Card>
        {creating ? (
          <>
            <Field label="Client name" placeholder="e.g. Asha Patil" onChangeText={(name) => setDraft((d) => ({ ...d, clientId: null, newClient: { name, phone: d.newClient?.phone ?? "" } }))} />
            <Field label="Mobile number" placeholder="98200 12345" keyboardType="phone-pad" onChangeText={(phone) => setDraft((d) => ({ ...d, clientId: null, newClient: { name: d.newClient?.name ?? "", phone } }))} />
            <Button title="Choose an existing client instead" variant="ghost" onPress={() => { setCreating(false); setDraft((d) => ({ ...d, newClient: null })); }} />
          </>
        ) : (
          <>
            <Field label="Search clients" placeholder="Name or phone" value={q} onChangeText={setQ} />
            {shown.map((x) => {
              const on = draft.clientId === x.id;
              return (
                <Pressable key={x.id} onPress={() => setDraft((d) => ({ ...d, clientId: x.id, newClient: null }))} style={{ padding: 12, borderRadius: 12, borderWidth: 1, borderColor: on ? c.primary : c.line, backgroundColor: on ? c.primarySoft : "#fff" }}>
                  <Text style={{ fontWeight: "600", color: c.text }}>{x.name}</Text>
                  <Muted>{x.phone}</Muted>
                </Pressable>
              );
            })}
            {shown.length === 0 && <Muted>No clients found.</Muted>}
            <Button title="＋  New client" variant="secondary" onPress={() => { setCreating(true); setDraft((d) => ({ ...d, clientId: null })); }} />
          </>
        )}
      </Card>

      <SectionTitle>Project</SectionTitle>
      <Row>{projects.map((p) => <Chip key={p.id} label={p.name} on={draft.projectId === p.id} onPress={() => setDraft((d) => ({ ...d, projectId: p.id }))} />)}</Row>

      <SectionTitle>Meeting type</SectionTitle>
      <Row>{MEETING_TYPES.map((t) => <Chip key={t} label={TYPE_LABEL[t] ?? t} on={draft.type === t} onPress={() => setDraft((d) => ({ ...d, type: t }))} />)}</Row>

      <Card style={{ backgroundColor: draft.consent ? c.okSoft : c.warnSoft }}>
        <Row style={{ flexWrap: "nowrap", alignItems: "flex-start" }}>
          <Switch value={draft.consent} onValueChange={(consent) => setDraft((d) => ({ ...d, consent }))} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: "700", color: c.text }}>Client consent</Text>
            <Text style={{ color: c.text, marginTop: 2 }}>I have told the client this meeting is recorded and they agree.</Text>
          </View>
        </Row>
      </Card>

      <ErrorText>{err}</ErrorText>
      <Button title="Log meeting" onPress={submit} busy={busy} disabled={errors.length > 0} />
      {errors.length > 0 && <Muted>{errors[0]}</Muted>}
    </Screen>
  );
}
