import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { iconSizes } from '@/src/view/theme/tokens';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText as Text } from '@/components/ui/app-text';
import { appLayoutStyles, appSurfaceStyles } from '@/components/ui/app-ui';
import { getEvent, getValidAuthSession, isAuthSessionError } from '@/src/lib/api/campus';
import type { CampusEvent } from '@/src/lib/api/schemas';
import { formatWorkload } from '@/src/lib/workload';
import { clearAuthToken } from '@/src/lib/auth/token';
import {
  CERTIFICATE_COLORS,
  CertificateInfoBanner,
  CertificateScreenHeading,
  CertificateSecondaryButton,
} from './CertificateUi';

export default function CertificateResultScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ eventId?: string | string[] }>();
  const eventId = readId(params.eventId);
  const [event, setEvent] = useState<CampusEvent | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!eventId) {
      setError('Evento inválido. Volte e selecione um evento.');
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setError(null);
    try {
      const session = await getValidAuthSession();
      if (session.payload.role !== 'professor' && session.payload.role !== 'admin') {
        router.replace('/(tabs)/(main)/certificados' as never);
        return;
      }
      const eventData = await getEvent(eventId);
      setEvent(eventData);
    } catch (loadError) {
      if (isAuthSessionError(loadError)) {
        await clearAuthToken();
        router.replace('/login' as never);
        return;
      }
      setError(loadError instanceof Error ? loadError.message : 'Não foi possível carregar as informações do evento.');
    } finally {
      setIsLoading(false);
    }
  }, [eventId, router]);

  useFocusEffect(
    useCallback(() => {
      void loadData();
    }, [loadData]),
  );

  if (isLoading) {
    return (
      <SafeAreaView style={styles.loadingScreen}>
        <ActivityIndicator color={CERTIFICATE_COLORS.primary} size="large" />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <CertificateScreenHeading
          title="Certificado configurado"
          subtitle="As informações foram salvas para este evento."
          onBack={() => router.back()}
        />

        {error || !event ? (
          <CertificateInfoBanner
            title="Não foi possível carregar o evento"
            message={error ?? 'Evento não encontrado.'}
            tone="warning"
          />
        ) : (
          <>
            <View style={styles.confirmationRow}>
              <MaterialIcons name="check-circle" size={iconSizes.xl} color="#278052" />
              <View style={styles.confirmationCopy}>
                <Text style={styles.confirmationTitle}>Configuração salva</Text>
                <Text style={styles.confirmationDescription}>Os dados do certificado foram atualizados.</Text>
              </View>
            </View>

            <View style={styles.eventSummaryCard}>
              <Text style={styles.eventName}>{event.name}</Text>
              <View style={styles.eventMetadata}>
                <Text style={styles.metadataText}>
                  {typeof event.workload_minutes === 'number' ? formatWorkload(event.workload_minutes) : 'Carga horária não definida'}
                </Text>
                <View style={styles.metadataDivider} />
                <Text style={styles.metadataText}>{formatHoursGroup(event.hours_group)}</Text>
              </View>
            </View>
          </>
        )}

        <CertificateSecondaryButton
          label="Voltar aos participantes"
          onPress={() => router.replace({ pathname: '/certificados-participantes', params: { eventId: String(eventId ?? '') } } as never)}
          icon="arrow-back"
        />
      </ScrollView>
    </SafeAreaView>
  );
}

function readId(value: string | string[] | undefined) {
  const raw = Array.isArray(value) ? value[0] : value;
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function formatHoursGroup(value: CampusEvent['hours_group']) {
  if (value === 'group_1') return 'Grupo 1 · Formação social e humana';
  if (value === 'group_2') return 'Grupo 2 · Interesse coletivo';
  if (value === 'group_3') return 'Grupo 3 · Formação profissional';
  return 'Grupo não informado';
}

const styles = StyleSheet.create({
  safeArea: { ...appLayoutStyles.screen, flex: 1 },
  loadingScreen: { alignItems: 'center', backgroundColor: CERTIFICATE_COLORS.background, flex: 1, justifyContent: 'center' },
  content: { ...appLayoutStyles.content, paddingBottom: 32 },
  confirmationRow: { alignItems: 'center', backgroundColor: '#EAF5EF', borderRadius: 12, flexDirection: 'row', gap: 12, marginBottom: 14, paddingHorizontal: 15, paddingVertical: 16 },
  confirmationCopy: { flex: 1, gap: 3 },
  confirmationTitle: { color: '#246D4C', fontSize: 14, fontWeight: '800' },
  confirmationDescription: { color: '#557665', fontSize: 11, lineHeight: 16 },
  eventSummaryCard: { ...appSurfaceStyles.card, marginBottom: 16, padding: 16 },
  eventName: { color: '#30363D', fontSize: 15, fontWeight: '800', lineHeight: 21 },
  eventMetadata: { alignItems: 'center', borderTopColor: '#ECEDEF', borderTopWidth: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 9, marginTop: 12, paddingTop: 10 },
  metadataText: { color: '#59616B', fontSize: 11 },
  metadataDivider: { backgroundColor: '#C7CCD1', height: 13, width: 1 },
});
