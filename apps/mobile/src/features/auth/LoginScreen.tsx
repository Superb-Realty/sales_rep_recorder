import { useState } from "react";
import { Image, KeyboardAvoidingView, Platform, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import lockupImg from "../../../assets/lockup.png";
import { supabase } from "../../lib/supabase";
import { Button, ErrorText, Field } from "../../ui/kit";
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
    <SafeAreaView style={{ flex: 1, backgroundColor: c.brand }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <View style={{ alignItems: "center", justifyContent: "center", paddingTop: 56, paddingBottom: 48, paddingHorizontal: 32 }}>
            <Image source={lockupImg} style={{ width: "100%", maxWidth: 320, aspectRatio: 1184 / 304 }} resizeMode="contain" />
            <View style={{ height: 3, width: 40, borderRadius: 2, backgroundColor: c.gold, marginTop: 28 }} />
            <Text style={{ color: "#d9cfeb", marginTop: 14, fontSize: 14, letterSpacing: 0.4 }}>Sales Meeting Recorder</Text>
          </View>
          <View style={{ flex: 1, backgroundColor: c.bg, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 24, paddingTop: 30, gap: 16 }}>
            <View>
              <Text style={{ fontSize: 24, fontWeight: "800", color: c.text, letterSpacing: -0.3 }}>Welcome back</Text>
              <Text style={{ color: c.muted, marginTop: 4 }}>Sign in with the login your sales head gave you.</Text>
            </View>
            <Field label="Email" placeholder="you@company.com" autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={setEmail} />
            <Field label="Password" placeholder="••••••••" secureTextEntry value={password} onChangeText={setPassword} />
            <ErrorText>{err}</ErrorText>
            <Button title="Sign in" onPress={submit} busy={busy} disabled={!email || !password} />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
