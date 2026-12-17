import { useEffect, useState } from "react";
import { Button, ErrorText, Muted, Screen, SectionTitle } from "../../ui/kit";
import { listClientMeetings, type ClientRow, type MeetingListRow } from "./api";
import { MeetingCard } from "./MeetingCard";

export function ClientScreen({ client, onBack, onLog, onForm, onAttach }: { client: ClientRow; onBack: () => void; onLog: () => void; onForm: (id: string) => void; onAttach: (id: string) => void }) {
  const [rows, setRows] = useState<MeetingListRow[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { void listClientMeetings(client.id).then(setRows).catch((e: Error) => setErr(e.message)); }, [client.id]);
  return (
    <Screen title={client.name} subtitle={client.phone} onBack={onBack}>
      <Button title={`＋  Log new meeting with ${client.name.split(" ")[0]}`} variant="gold" onPress={onLog} />
      <SectionTitle>Previous meetings{rows ? ` (${rows.length})` : ""}</SectionTitle>
      <ErrorText>{err}</ErrorText>
      {rows === null && !err && <Muted>Loading…</Muted>}
      {rows?.length === 0 && <Muted>No meetings logged with this client yet.</Muted>}
      {rows?.map((m, i) => <MeetingCard key={m.id} label={`Meeting ${rows.length - i}`} m={m} onForm={onForm} onAttach={onAttach} />)}
    </Screen>
  );
}
