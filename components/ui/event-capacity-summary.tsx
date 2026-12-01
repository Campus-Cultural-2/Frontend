import { StyleSheet, View } from 'react-native';

import { AppText as Text } from '@/components/ui/app-text';
import type { CampusEvent } from '@/src/lib/api/schemas';
import { colors } from '@/src/view/theme/tokens';

type EventCapacitySummaryProps = {
  event: CampusEvent;
  compact?: boolean;
};

export function EventCapacitySummary({ event, compact = false }: EventCapacitySummaryProps) {
  const hasCapacityData =
    event.subscribers_count !== undefined ||
    event.max_participants !== undefined ||
    event.available_spots !== undefined;

  if (!hasCapacityData) return null;

  const isEnded = new Date(event.event_end_datetime).getTime() <= Date.now();
  const availableSpots = event.max_participants == null
    ? null
    : event.available_spots ?? Math.max(event.max_participants - (event.subscribers_count ?? 0), 0);
  const isFull = !isEnded && (event.is_full === true || availableSpots === 0);
  const statusLabel = isEnded ? 'Encerrado' : isFull ? 'Lotado' : 'Com vagas';
  const statusStyle = isEnded ? styles.statusEnded : isFull ? styles.statusFull : styles.statusAvailable;
  const dotStyle = isEnded ? styles.dotEnded : isFull ? styles.dotFull : styles.dotAvailable;

  return (
    <View style={[styles.container, compact ? styles.containerCompact : null]}>
      <View style={[styles.status, statusStyle]}>
        <View style={[styles.statusDot, dotStyle]} />
        <Text style={styles.statusText}>{statusLabel}</Text>
      </View>
      {event.subscribers_count !== undefined ? (
        <Text style={[styles.metric, compact ? styles.metricCompact : null]}>
          {event.subscribers_count ?? 0} inscritos
        </Text>
      ) : null}
      {event.max_participants !== undefined ? (
        <Text style={[styles.metric, compact ? styles.metricCompact : null]}>
          {availableSpots === null ? 'Sem limite' : `${availableSpots} vagas`}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 11 },
  containerCompact: { gap: 6, marginTop: 9 },
  status: { alignItems: 'center', borderRadius: 12, flexDirection: 'row', gap: 5, paddingHorizontal: 8, paddingVertical: 4 },
  statusAvailable: { backgroundColor: colors.status.successSoft },
  statusFull: { backgroundColor: colors.status.dangerSoft },
  statusEnded: { backgroundColor: colors.surface.subtle },
  statusDot: { borderRadius: 4, height: 6, width: 6 },
  dotAvailable: { backgroundColor: colors.status.success },
  dotFull: { backgroundColor: colors.status.danger },
  dotEnded: { backgroundColor: colors.text.muted },
  statusText: { color: colors.text.heading, fontSize: 9, fontWeight: '800' },
  metric: { color: colors.text.secondary, fontSize: 10, fontWeight: '600' },
  metricCompact: { fontSize: 9 },
});
