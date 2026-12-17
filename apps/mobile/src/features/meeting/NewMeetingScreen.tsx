import { useEffect, useState } from "react";
import { Pressable, Switch, Text, View } from "react-native";
import * as Location from "expo-location";
import { MEETING_TYPES, validateDraft, type MeetingDraft } from "@sr/shared";
import { Button, Card, Chip, ErrorText, Field, Muted, Row, Screen, SectionTitle } from "../../ui/kit";
import { c } from "../../ui/theme";
import { chooseLocationName, formatPlace } from "./place";
import { listClients, listProjects, logMeeting, type ClientRow, type ProjectRow } from "./api";

const TYPE_LABEL: Record<string, string> = { site_visit: "Site visit", sample_flat: "Sample flat", office: "Office" };

export function NewMeetingScreen({ onLogged, onCancel, presetClient }: { onLogged: (id: string) => void; onCancel: () => void; presetClient?: ClientRow }) {
  const [clients, setClients] = useState<ClientRow[]>([]);
  const [projects, setProjects] = useState<ProjectRow[]>([]);
  const [draft, setDraft] = useState<MeetingDraft>({ clientId: presetClient?.id ?? null, newClient: null, projectId: null, type: null, consent: false });
  const [creating, setCreating] = useState(false);
  const [q, setQ] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [placeName, setPlaceName] = useState("");
  const [loc, setLoc] = useState<{ state: "loading" | "ok" | "denied" | "error"; lat?: number; lng?: number; place?: string | null }>({ state: "loading" });

  // Location is asked for as soon as the screen opens, so the rep sees whether it worked before pressing "Log meeting".
  async function locate() {
    setLoc({ state: "loading" });
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) { setLoc({ state: "denied" }); return; }
      const p = (await Location.getLastKnownPositionAsync({ maxAge: 60_000, requiredAccuracy: 200 }))
        ?? await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const { latitude: lat, longitude: lng } = p.coords;
      setLoc({ state: "ok", lat, lng, place: null });
      // The address lookup needs internet; if it fails the coordinates are still saved.
      const geo = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lng }).catch(() => []);
      setLoc({ state: "ok", lat, lng, place: formatPlace(geo[0]) });
    } catch { setLoc({ state: "error" }); }
  }
  useEffect(() => { void locate(); }, []);

  useEffect(() => {
    void Promise.all([listClients(), listProjects()]).then(([cl, p]) => { setClients(cl); setProjects(p); }).catch((e: Error) => setErr(e.message));
  }, []);

  const errors = validateDraft(draft);
  const shown = clients.filter((x) => (x.name + x.phone).toLowerCase().includes(q.toLowerCase())).slice(0, 6);

  async function submit() {
    setBusy(true); setErr(null);
    try {
      if (loc.state !== "ok" || loc.lat === undefined || loc.lng === undefined) throw new Error("Location is needed to log a meeting.");
      onLogged(await logMeeting(draft, { lat: loc.lat, lng: loc.lng, place: chooseLocationName(placeName, loc.place) }));
    } catch (e) { setErr(e instanceof Error ? e.message : "Failed"); }
    setBusy(false);
  }

  return (
    <Screen title="Log meeting" subtitle="Record who you are meeting" onBack={onCancel}>
      <SectionTitle>Client</SectionTitle>
      <Card>
        {presetClient ? (
          <>
            <Text style={{ fontWeight: "700", color: c.text, fontSize: 16 }}>{presetClient.name}</Text>
            <Muted>{presetClient.phone}</Muted>
          </>
        ) : creating ? (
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

      <SectionTitle>Where is the meeting?</SectionTitle>
      <Card style={{ backgroundColor: loc.state === "ok" ? c.okSoft : loc.state === "loading" ? c.card : c.dangerSoft }}>
        {loc.state === "loading" && <Text style={{ color: c.text }}>Getting your location…</Text>}
        {loc.state === "ok" && (<>
          <Text style={{ color: c.ok, fontWeight: "700" }}>Location captured</Text>
          <Text style={{ color: c.text }}>{loc.place ?? "Place name not found"}</Text>
          <Field label="Location name (optional)" placeholder={loc.place ?? "e.g. Sample flat, Tower B"} value={placeName} onChangeText={setPlaceName} maxLength={120} />
          <Muted>{placeName.trim() ? "Your name will be shown to your sales head, linked to the map point captured by this phone." : "Leave empty to use the detected place. The map point is always saved."}</Muted>
        </>)}
        {loc.state === "denied" && (<>
          <Text style={{ color: c.danger, fontWeight: "700" }}>Location permission is off</Text>
          <Muted>Allow location for this app in your phone settings, then try again. It records where the meeting was held.</Muted>
        </>)}
        {loc.state === "error" && (<>
          <Text style={{ color: c.danger, fontWeight: "700" }}>Could not get your location</Text>
          <Muted>Turn on GPS / Location and step outside or near a window, then try again.</Muted>
        </>)}
        {(loc.state === "denied" || loc.state === "error") && <Button title="Try again" small variant="secondary" onPress={() => void locate()} />}
      </Card>

      <ErrorText>{err}</ErrorText>
      <Button title="Log meeting" onPress={submit} busy={busy} disabled={errors.length > 0 || loc.state !== "ok"} />
      {errors.length > 0 && <Muted>{errors[0]}</Muted>}
    </Screen>
  );
}
