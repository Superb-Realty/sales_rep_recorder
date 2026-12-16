import { useState } from "react";
import { postMeetingForm, type PostMeetingForm } from "@sr/shared";
import { Button, Card, Chip, ErrorText, Field, Row, Screen, SectionTitle } from "../../ui/kit";
import { savePostMeetingForm } from "./api";

export function PostMeetingScreen({ meetingId, onDone }: { meetingId: string; onDone: () => void }) {
  const [interest, setInterest] = useState<PostMeetingForm["interest"] | null>(null);
  const [budget, setBudget] = useState("");
  const [nextStep, setNextStep] = useState("");
  const [notes, setNotes] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    const b = budget.trim() ? Number(budget) : undefined;
    const parsed = postMeetingForm.safeParse({ interest, budget_lakhs: b, next_step: nextStep || undefined, notes: notes || undefined });
    if (!parsed.success) { setErr("Choose an interest level and check the budget is a number."); return; }
    setBusy(true);
    try { await savePostMeetingForm(meetingId, parsed.data); onDone(); }
    catch (e) { setErr(e instanceof Error ? e.message : "Failed"); }
    setBusy(false);
  }
  return (
    <Screen title="After the meeting" subtitle="Takes 30 seconds" onBack={onDone}>
      <SectionTitle>Interest level</SectionTitle>
      <Row>{(["hot", "warm", "cold"] as const).map((i) => <Chip key={i} label={i[0]!.toUpperCase() + i.slice(1)} on={interest === i} onPress={() => setInterest(i)} />)}</Row>
      <Card style={{ gap: 14 }}>
        <Field label="Budget (₹ lakhs)" placeholder="e.g. 120" keyboardType="numeric" value={budget} onChangeText={setBudget} />
        <Field label="Agreed next step" placeholder="e.g. Site visit on Saturday" value={nextStep} onChangeText={setNextStep} />
        <Field label="Notes" placeholder="Anything worth remembering" multiline value={notes} onChangeText={setNotes} />
      </Card>
      <ErrorText>{err}</ErrorText>
      <Button title="Save" onPress={save} busy={busy} />
      <Button title="Skip for now" variant="ghost" onPress={onDone} />
    </Screen>
  );
}
