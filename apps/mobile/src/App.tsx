import { useEffect, useState } from "react";
import { AppState, Button, SafeAreaView } from "react-native";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./lib/supabase";
import { LoginScreen } from "./features/auth/LoginScreen";
import { MeetingListScreen } from "./features/meeting/MeetingListScreen";
import { NewMeetingScreen } from "./features/meeting/NewMeetingScreen";
import { AttachAudioScreen, type PickedFile } from "./features/upload/AttachAudioScreen";
import { runner } from "./features/upload/deps";
import { useSharedAudio } from "./features/upload/shareIntent";
import { PostMeetingScreen } from "./features/meeting/PostMeetingScreen";

type Screen = { name: "list" } | { name: "new" } | { name: "form"; id: string } | { name: "attach"; id: string | null; file: PickedFile | null };

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [screen, setScreen] = useState<Screen>({ name: "list" });
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true); });
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  // Drain the persisted upload queue on start, on foreground, and periodically while open.
  useEffect(() => {
    if (!session) return;
    void runner.tick();
    const t = setInterval(() => void runner.tick(), 15_000);
    const sub = AppState.addEventListener("change", (st) => { if (st === "active") void runner.tick(); });
    return () => { clearInterval(t); sub.remove(); };
  }, [session]);
  useSharedAudio((f) => setScreen({ name: "attach", id: null, file: { uri: f.path, name: f.fileName, mime: f.mimeType, size: f.size ?? 0 } }));

  if (!ready) return null;
  if (!session) return <SafeAreaView style={{ flex: 1 }}><LoginScreen /></SafeAreaView>;
  const home = () => { setRefresh((r) => r + 1); setScreen({ name: "list" }); };
  return (
    <SafeAreaView style={{ flex: 1 }}>
      {screen.name === "list" && <MeetingListScreen refreshKey={refresh} onNew={() => setScreen({ name: "new" })} onForm={(id) => setScreen({ name: "form", id })} onAttach={(id) => setScreen({ name: "attach", id, file: null })} />}
      {screen.name === "attach" && <AttachAudioScreen initialFile={screen.file} meetingId={screen.id} onDone={home} />}
      {screen.name === "new" && <NewMeetingScreen onCancel={home} onLogged={(id) => setScreen({ name: "form", id })} />}
      {screen.name === "form" && <PostMeetingScreen meetingId={screen.id} onDone={home} />}
      {screen.name === "list" && <Button title="Sign out" onPress={() => void supabase.auth.signOut()} />}
    </SafeAreaView>
  );
}
