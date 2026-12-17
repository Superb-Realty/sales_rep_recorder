import { Pressable, Text, View } from "react-native";
import { isMissingAudio, meetingStatus } from "@sr/shared";
import { Badge, Button, Card, Muted, Row } from "../../ui/kit";
import { c, statusColors } from "../../ui/theme";
import type { ClientRow, MeetingListRow } from "./api";

const fmt = (iso: string) => new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export function MeetingCard({ m, onForm, onAttach, onClient, label }: { m: MeetingListRow; onForm: (id: string) => void; onAttach: (id: string) => void; onClient?: (c: ClientRow) => void; label?: string }) {
  const status = meetingStatus.parse(m.status);
  const missing = isMissingAudio({ status, started_at: new Date(m.started_at) });
  const sc = statusColors[status] ?? statusColors.logged!;
  return (
    <Pressable disabled={!onClient || !m.clients} onPress={() => m.clients && onClient?.(m.clients)}>
    <Card>
      <View style={{ gap: 4 }}>
        {label ? <Text style={{ color: c.goldDark, fontWeight: "700", fontSize: 12, letterSpacing: 1 }}>{label.toUpperCase()}</Text> : null}
        <Row style={{ justifyContent: "space-between", flexWrap: "nowrap" }}>
          <Text style={{ fontSize: 17, fontWeight: "700", color: c.text, flex: 1 }} numberOfLines={1}>{m.clients?.name ?? "Client"}</Text>
          <Badge label={missing ? "Audio missing" : sc.label} bg={missing ? c.dangerSoft : sc.bg} fg={missing ? c.danger : sc.fg} />
        </Row>
        <Muted>{m.projects?.name} · {m.type.replace("_", " ")} · {fmt(m.started_at)}</Muted>
        {m.start_place ? <Muted>📍 {m.start_place}</Muted> : null}
        {onClient && m.clients ? <Text style={{ color: c.brand, fontWeight: "600", fontSize: 13 }}>View all meetings with this client ›</Text> : null}
      </View>
      {(status === "logged" || !m.ended_at) && (
        <Row style={{ marginTop: 6 }}>
          {status === "logged" && <Button title="Attach audio" small onPress={() => onAttach(m.id)} />}
          {!m.ended_at && <Button title="Post-meeting form" small variant="secondary" onPress={() => onForm(m.id)} />}
        </Row>
      )}
    </Card>
    </Pressable>
  );
}
