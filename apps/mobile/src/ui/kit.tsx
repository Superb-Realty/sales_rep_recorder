import type { ReactNode } from "react";
import { ActivityIndicator, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import lockupImg from "../../assets/lockup.png";
import markImg from "../../assets/mark.png";
import { c, space } from "./theme";

export const BrandMark = ({ size = 40 }: { size?: number }) => (
  <View style={{ width: size, height: size, borderRadius: size * 0.28, backgroundColor: c.brand, alignItems: "center", justifyContent: "center" }}>
    <Image source={markImg} style={{ width: size * 0.6, height: size * 0.6 }} resizeMode="contain" />
  </View>
);

export function Screen({ title, subtitle, onBack, right, children, scroll = true }: { title: string; subtitle?: string; onBack?: () => void; right?: ReactNode; children: ReactNode; scroll?: boolean }) {
  const body = scroll
    ? <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>{children}</ScrollView>
    : <View style={s.body}>{children}</View>;
  return (
    <SafeAreaView style={s.safe} edges={["top"]}>
      <View style={s.header}>
        <View style={s.headerTop}>
          {onBack ? <Pressable onPress={onBack} hitSlop={12}><Text style={s.back}>‹ Back</Text></Pressable> : <Image source={lockupImg} style={{ width: 150, height: 150 * 304 / 1184 }} resizeMode="contain" />}
          <View style={{ flex: 1 }} />
          {right}
        </View>
        <Text style={s.title}>{title}</Text>
        {subtitle ? <Text style={s.subtitle}>{subtitle}</Text> : null}
        <View style={s.goldRule} />
      </View>
      <KeyboardAvoidingView style={s.sheet} behavior={Platform.OS === "ios" ? "padding" : undefined}>{body}</KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export const Card = ({ children, style }: { children: ReactNode; style?: object }) => <View style={[s.card, style]}>{children}</View>;
export const SectionTitle = ({ children }: { children: ReactNode }) => <Text style={s.section}>{children}</Text>;
export const Muted = ({ children }: { children: ReactNode }) => <Text style={{ color: c.muted, fontSize: 13 }}>{children}</Text>;
export const ErrorText = ({ children }: { children: ReactNode }) => (children ? <View style={s.error}><Text style={{ color: c.danger, fontSize: 13 }}>{children}</Text></View> : null);

export function Button({ title, onPress, variant = "primary", disabled, busy, small }: { title: string; onPress: () => void; variant?: "primary" | "secondary" | "ghost" | "gold" | "onDark"; disabled?: boolean; busy?: boolean; small?: boolean }) {
  const off = disabled || busy;
  const bg = variant === "primary" ? c.primary : variant === "gold" ? c.gold : variant === "onDark" ? "rgba(255,255,255,0.16)" : variant === "secondary" ? c.primarySoft : "transparent";
  const fg = variant === "primary" || variant === "onDark" ? "#fff" : variant === "gold" ? c.brandDark : c.primary;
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
      <TextInput placeholderTextColor="#A39BB5" {...p} style={[s.input, p.multiline && { minHeight: 90, textAlignVertical: "top" }]} />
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
  safe: { flex: 1, backgroundColor: c.brand },
  header: { paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: space.xl + 4, gap: 2 },
  headerTop: { flexDirection: "row", alignItems: "center", marginBottom: space.md },
  sheet: { flex: 1, backgroundColor: c.bg, borderTopLeftRadius: 26, borderTopRightRadius: 26, marginTop: -16, overflow: "hidden" },
  goldRule: { height: 3, width: 40, borderRadius: 2, backgroundColor: c.gold, marginTop: 10 },
  back: { color: c.gold, fontSize: 16, fontWeight: "700" },
  title: { fontSize: 28, fontWeight: "800", color: "#fff", letterSpacing: -0.4 },
  subtitle: { fontSize: 13, color: "#d9cfeb", marginTop: 2 },
  body: { padding: space.lg, paddingTop: space.xl, gap: space.lg, paddingBottom: 56 },
  card: { backgroundColor: c.card, borderRadius: 16, padding: space.lg, gap: space.sm, borderWidth: 1, borderColor: c.line, shadowColor: "#29184a", shadowOpacity: 0.07, shadowRadius: 10, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  section: { fontSize: 12, fontWeight: "800", color: c.goldDark, textTransform: "uppercase", letterSpacing: 0.6 },
  btn: { borderRadius: 12, paddingVertical: 14, alignItems: "center", justifyContent: "center" },
  btnSmall: { paddingVertical: 8, paddingHorizontal: 14, alignSelf: "flex-start" },
  label: { fontSize: 13, fontWeight: "600", color: c.text },
  input: { borderWidth: 1, borderColor: c.line, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, backgroundColor: "#fff", color: c.text },
  chip: { borderWidth: 1, borderColor: c.line, backgroundColor: "#fff", borderRadius: 999, paddingHorizontal: 16, paddingVertical: 10 },
  error: { backgroundColor: c.dangerSoft, borderRadius: 10, padding: space.md },
});
