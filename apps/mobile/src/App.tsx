import { useEffect, useState } from "react";
import { Button, SafeAreaView } from "react-native";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./lib/supabase";
import { LoginScreen } from "./features/auth/LoginScreen";
import { MeetingListScreen } from "./features/meeting/MeetingListScreen";
import { NewMeetingScreen } from "./features/meeting/NewMeetingScreen";
import { PostMeetingScreen } from "./features/meeting/PostMeetingScreen";

type Screen = { name: "list" } | { name: "new" } | { name: "form"; id: string };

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

  if (!ready) return null;
  if (!session) return <SafeAreaView style={{ flex: 1 }}><LoginScreen /></SafeAreaView>;
  const home = () => { setRefresh((r) => r + 1); setScreen({ name: "list" }); };
  return (
    <SafeAreaView style={{ flex: 1 }}>
      {screen.name === "list" && <MeetingListScreen refreshKey={refresh} onNew={() => setScreen({ name: "new" })} onForm={(id) => setScreen({ name: "form", id })} />}
      {screen.name === "new" && <NewMeetingScreen onCancel={home} onLogged={(id) => setScreen({ name: "form", id })} />}
      {screen.name === "form" && <PostMeetingScreen meetingId={screen.id} onDone={home} />}
      {screen.name === "list" && <Button title="Sign out" onPress={() => void supabase.auth.signOut()} />}
    </SafeAreaView>
  );
}
