import type { ReactNode } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { c, space } from "./theme";

export function Screen({ title, subtitle, onBack, right, children, scroll = true }: { title: string; subtitle?: string; onBack?: () => void; right?: ReactNode; children: ReactNode; scroll?: boolean }) {
  const body = scroll
    ? <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>{children}</ScrollView>
    : <View style={s.body}>{children}</View>;
  return (
    <SafeAreaView style={s.safe} edges={["top", "bottom"]}>
      <View style={s.header}>
        {onBack && <Pressable onPress={onBack} hitSlop={12}><Text style={s.back}>‹ Back</Text></Pressable>}
        <View style={{ flex: 1 }}>
          <Text style={s.title}>{title}</Text>
          {subtitle ? <Text style={s.subtitle}>{subtitle}</Text> : null}
        </View>
        {right}
      </View>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>{body}</KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export const Card = ({ children, style }: { children: ReactNode; style?: object }) => <View style={[s.card, style]}>{children}</View>;
export const SectionTitle = ({ children }: { children: ReactNode }) => <Text style={s.section}>{children}</Text>;
export const Muted = ({ children }: { children: ReactNode }) => <Text style={{ color: c.muted, fontSize: 13 }}>{children}</Text>;
export const ErrorText = ({ children }: { children: ReactNode }) => (children ? <View style={s.error}><Text style={{ color: c.danger, fontSize: 13 }}>{children}</Text></View> : null);

export function Button({ title, onPress, variant = "primary", disabled, busy, small }: { title: string; onPress: () => void; variant?: "primary" | "secondary" | "ghost"; disabled?: boolean; busy?: boolean; small?: boolean }) {
  const off = disabled || busy;
  const bg = variant === "primary" ? c.primary : variant === "secondary" ? c.primarySoft : "transparent";
  const fg = variant === "primary" ? "#fff" : c.primary;
  return (
    <Pressable onPress={onPress} disabled={off} style={({ pressed }) => [s.btn, small && s.btnSmall, { backgroundColor: bg, opacity: off ? 0.45 : pressed ? 0.85 : 1 }]}>
      {busy ? <ActivityIndicator color={fg} /> : <Text style={{ color: fg, fontWeight: "600", fontSize: small ? 13 : 16 }}>{title}</Text>}
    </Pressable>
  );
}

export function Field({ label, ...p }: TextInputProps & { label: string }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={s.label}>{label}</Text>
      <TextInput placeholderTextColor="#9CA3AF" {...p} style={[s.input, p.multiline && { minHeight: 90, textAlignVertical: "top" }]} />
    </View>
  );
}

export function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[s.chip, on && { backgroundColor: c.primary, borderColor: c.primary }]}>
      <Text style={{ color: on ? "#fff" : c.text, fontWeight: "500" }}>{label}</Text>
    </Pressable>
  );
}

export function Badge({ label, bg, fg }: { label: string; bg: string; fg: string }) {
  return <View style={{ backgroundColor: bg, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 }}><Text style={{ color: fg, fontSize: 12, fontWeight: "600" }}>{label}</Text></View>;
}

export const Row = ({ children, style }: { children: ReactNode; style?: object }) => <View style={[{ flexDirection: "row", alignItems: "center", gap: space.sm, flexWrap: "wrap" }, style]}>{children}</View>;

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: c.bg },
  header: { flexDirection: "row", alignItems: "center", gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md },
  back: { color: c.primary, fontSize: 16, fontWeight: "600" },
  title: { fontSize: 24, fontWeight: "700", color: c.text },
  subtitle: { fontSize: 13, color: c.muted, marginTop: 2 },
  body: { padding: space.lg, gap: space.lg, paddingBottom: 48 },
  card: { backgroundColor: c.card, borderRadius: 16, padding: space.lg, gap: space.sm, shadowColor: "#000", shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  section: { fontSize: 13, fontWeight: "700", color: c.muted, textTransform: "uppercase", letterSpacing: 0.6 },
  btn: { borderRadius: 12, paddingVertical: 14, alignItems: "center", justifyContent: "center" },
  btnSmall: { paddingVertical: 8, paddingHorizontal: 14, alignSelf: "flex-start" },
  label: { fontSize: 13, fontWeight: "600", color: c.text },
  input: { borderWidth: 1, borderColor: c.line, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, backgroundColor: "#fff", color: c.text },
  chip: { borderWidth: 1, borderColor: c.line, backgroundColor: "#fff", borderRadius: 999, paddingHorizontal: 16, paddingVertical: 10 },
  error: { backgroundColor: c.dangerSoft, borderRadius: 10, padding: space.md },
});
