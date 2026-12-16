import { useState } from "react";
import { Button, Pressable, Text, TextInput, View } from "react-native";
import { postMeetingForm, type PostMeetingForm } from "@sr/shared";
import { savePostMeetingForm } from "./api";

export function PostMeetingScreen({ meetingId, onDone }: { meetingId: string; onDone: () => void }) {
  const [interest, setInterest] = useState<PostMeetingForm["interest"] | null>(null);
  const [budget, setBudget] = useState("");
  const [nextStep, setNextStep] = useState("");
  const [notes, setNotes] = useState("");
  const [err, setErr] = useState<string | null>(null);

  async function save() {
    const b = budget.trim() ? Number(budget) : undefined;
    const parsed = postMeetingForm.safeParse({ interest, budget_lakhs: b, next_step: nextStep || undefined, notes: notes || undefined });
    if (!parsed.success) { setErr("Please choose interest level and check the budget"); return; }
    try { await savePostMeetingForm(meetingId, parsed.data); onDone(); }
    catch (e) { setErr(e instanceof Error ? e.message : "Failed"); }
  }
  return (
    <View style={{ padding: 16, gap: 10 }}>
      <Text style={{ fontWeight: "600" }}>How interested is the client?</Text>
      <View style={{ flexDirection: "row", gap: 6 }}>
        {(["hot", "warm", "cold"] as const).map((i) => (
          <Pressable key={i} onPress={() => setInterest(i)} style={{ padding: 10, borderWidth: 1, backgroundColor: interest === i ? "#dbeafe" : "white" }}><Text>{i}</Text></Pressable>
        ))}
      </View>
      <TextInput placeholder="Budget (lakhs)" keyboardType="numeric" value={budget} onChangeText={setBudget} style={{ borderWidth: 1, padding: 8 }} />
      <TextInput placeholder="Agreed next step" value={nextStep} onChangeText={setNextStep} style={{ borderWidth: 1, padding: 8 }} />
      <TextInput placeholder="Notes" multiline value={notes} onChangeText={setNotes} style={{ borderWidth: 1, padding: 8, minHeight: 80 }} />
      {err && <Text style={{ color: "crimson" }}>{err}</Text>}
      <Button title="Save" onPress={save} />
      <Button title="Skip for now" onPress={onDone} />
    </View>
  );
}
