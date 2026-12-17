import { Text } from "react-native";
import { isMissingAudio, meetingStatus } from "@sr/shared";
import { Badge, Button, Card, Muted, Row } from "../../ui/kit";
import { c, statusColors } from "../../ui/theme";
import type { MeetingListRow } from "./api";

const fmt = (iso: string) => new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export function MeetingCard({ m, onForm, onAttach }: { m: MeetingListRow; onForm: (id: string) => void; onAttach: (id: string) => void }) {
  const status = meetingStatus.parse(m.status);
  const missing = isMissingAudio({ status, started_at: new Date(m.started_at) });
  const sc = statusColors[status] ?? statusColors.logged!;
  return (
    <Card>
      <Row style={{ justifyContent: "space-between", flexWrap: "nowrap" }}>
        <Text style={{ fontSize: 17, fontWeight: "700", color: c.text, flex: 1 }} numberOfLines={1}>{m.clients?.name ?? "Client"}</Text>
        <Badge label={missing ? "Audio missing" : sc.label} bg={missing ? c.dangerSoft : sc.bg} fg={missing ? c.danger : sc.fg} />
      </Row>
      <Muted>{m.projects?.name} · {m.type.replace("_", " ")} · {fmt(m.started_at)}</Muted>
      {m.start_place ? <Muted>📍 {m.start_place}</Muted> : null}
      {(status === "logged" || !m.ended_at) && (
        <Row style={{ marginTop: 6 }}>
          {status === "logged" && <Button title="Attach audio" small onPress={() => onAttach(m.id)} />}
          {!m.ended_at && <Button title="Post-meeting form" small variant="secondary" onPress={() => onForm(m.id)} />}
        </Row>
      )}
    </Card>
  );
}
