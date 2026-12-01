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
import { getCurrentUser, getEvent, isAuthSessionError } from '@/src/lib/api/campus';
import type { CampusEvent, CurrentUser } from '@/src/lib/api/schemas';
import { clearAuthToken } from '@/src/lib/auth/token';
import {
  CERTIFICATE_COLORS,
  CertificateInfoBanner,
  CertificateScreenHeading,
  CertificateStatusPill,
} from './CertificateUi';
import { CertificatePreview } from './CertificatePreview';

export default function CertificateDocumentScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ eventId?: string | string[] }>();
  const eventId = readId(params.eventId);
  const [event, setEvent] = useState<CampusEvent | null>(null);
  const [student, setStudent] = useState<CurrentUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!eventId) {
      setError('Evento inválido.');
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      const eventData = await getEvent(eventId);
      setEvent(eventData);
      try {
        const currentStudent = await getCurrentUser();
        setStudent(currentStudent);
      } catch {
        setStudent(null);
      }
    } catch (loadError) {
      if (isAuthSessionError(loadError)) {
        await clearAuthToken();
        router.replace('/login' as never);
        return;
      }
      setError(loadError instanceof Error ? loadError.message : 'Não foi possível carregar o certificado.');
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

  const studentName = student ? `${student.name} ${student.last_name ?? ''}`.trim() : 'Nome do participante';

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <CertificateScreenHeading
          title="Meu certificado"
          subtitle="Acompanhe a liberação do seu certificado"
          onBack={() => router.back()}
        />

        {error || !event ? (
          <CertificateInfoBanner
            title="Não foi possível abrir o documento"
            message={error ?? 'Evento não encontrado.'}
            tone="warning"
          />
        ) : (
          <>
            <CertificatePreview
              eventName={event.name}
              participantName={studentName}
              workloadHours={event.workload_hours}
              hoursGroup={event.hours_group}
              eventDate={event.event_datetime}
            />

            <View style={styles.detailsCard}>
              <View style={styles.detailsHeader}>
                <Text style={styles.detailsTitle}>Detalhes do certificado</Text>
                <CertificateStatusPill label="Pendente" tone="warning" />
              </View>
              <Text style={styles.detailEvent}>{event.name}</Text>
              <Text style={styles.detailDescription}>{formatHoursGroup(event.hours_group)}</Text>
              <Text style={styles.detailDate}>{formatDate(event.event_datetime)}</Text>
            </View>

            <CertificateInfoBanner
              title="Certificado ainda não disponível"
              message="Quando o certificado for liberado, ele ficará disponível nesta área para consulta."
              tone="info"
            />
          </>
        )}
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
  if (value === 'group_1') return 'Atividades de formação social, humana e cultural';
  if (value === 'group_2') return 'Atividades comunitárias e de interesse coletivo';
  if (value === 'group_3') return 'Iniciação científica e formação profissional';
  return 'Grupo de atividades não informado';
}

function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Data não informada';
  return new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' }).format(date);
}

const styles = StyleSheet.create({
  safeArea: { ...appLayoutStyles.screen, flex: 1 },
  loadingScreen: { alignItems: 'center', backgroundColor: CERTIFICATE_COLORS.background, flex: 1, justifyContent: 'center' },
  content: { ...appLayoutStyles.content, paddingBottom: 32 },
  detailsCard: { ...appSurfaceStyles.card, marginBottom: 13, marginTop: 14, padding: 16 },
  detailsHeader: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  detailsTitle: { color: CERTIFICATE_COLORS.ink, fontSize: 13, fontWeight: '900' },
  detailEvent: { color: CERTIFICATE_COLORS.ink, fontSize: 13, fontWeight: '800', marginTop: 12 },
  detailDescription: { color: CERTIFICATE_COLORS.muted, fontSize: 11, marginTop: 7 },
  detailDate: { color: CERTIFICATE_COLORS.muted, fontSize: 11, marginTop: 5 },
});
