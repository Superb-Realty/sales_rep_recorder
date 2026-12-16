import { useState } from "react";
import { Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../lib/supabase";
import { Button, Card, ErrorText, Field } from "../../ui/kit";
import { c } from "../../ui/theme";

export function LoginScreen() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit() {
    setBusy(true); setErr(null);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) setErr(error.message);
    setBusy(false);
  }
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.bg, justifyContent: "center", padding: 20 }}>
      <View style={{ alignItems: "center", marginBottom: 28 }}>
        <View style={{ width: 64, height: 64, borderRadius: 18, backgroundColor: c.primary, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ fontSize: 30 }}>🎙</Text>
        </View>
        <Text style={{ fontSize: 26, fontWeight: "700", marginTop: 14, color: c.text }}>Sales Recorder</Text>
        <Text style={{ color: c.muted, marginTop: 4 }}>Superb Realty</Text>
      </View>
      <Card style={{ gap: 14 }}>
        <Field label="Email" placeholder="you@company.com" autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={setEmail} />
        <Field label="Password" placeholder="••••••••" secureTextEntry value={password} onChangeText={setPassword} />
        <ErrorText>{err}</ErrorText>
        <Button title="Sign in" onPress={submit} busy={busy} disabled={!email || !password} />
      </Card>
    </SafeAreaView>
  );
}
