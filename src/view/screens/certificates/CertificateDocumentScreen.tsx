import MaterialIcons from '@expo/vector-icons/MaterialIcons';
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
import { AppButton, appLayoutStyles, appSurfaceStyles } from '@/components/ui/app-ui';
import {
  downloadCertificatePdf,
  getCurrentUser,
  getEvent,
  getMyEventCertificate,
  isAuthSessionError,
} from '@/src/lib/api/campus';
import type { CampusEvent, Certificate, CurrentUser } from '@/src/lib/api/schemas';
import { clearAuthToken } from '@/src/lib/auth/token';
import { colors, iconSizes } from '@/src/view/theme/tokens';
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
  const [certificate, setCertificate] = useState<Certificate | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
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
      // Nulo enquanto o professor ainda não lançou os certificados do evento.
      setCertificate(await getMyEventCertificate(eventId));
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

  const handleDownload = async () => {
    if (!certificate) return;
    setIsDownloading(true);
    setDownloadError(null);
    try {
      await downloadCertificatePdf(certificate.id, `certificado-${certificate.id}.pdf`);
    } catch (downloadFailure) {
      if (isAuthSessionError(downloadFailure)) {
        await clearAuthToken();
        router.replace('/login' as never);
        return;
      }
      setDownloadError(
        downloadFailure instanceof Error
          ? downloadFailure.message
          : 'Não foi possível baixar o certificado. Tente novamente.',
      );
    } finally {
      setIsDownloading(false);
    }
  };

  if (isLoading) {
    return (
      <SafeAreaView style={styles.loadingScreen}>
        <ActivityIndicator color={CERTIFICATE_COLORS.primary} size="large" />
      </SafeAreaView>
    );
  }

  const studentName = certificate
    ? `${certificate.student.name} ${certificate.student.last_name}`.trim()
    : student
      ? `${student.name} ${student.last_name ?? ''}`.trim()
      : 'Nome do participante';
  // Depois de emitido, o documento mostra os valores gravados no certificado,
  // que não mudam se o evento for editado.
  const workloadMinutes = certificate ? certificate.workload_minutes : event?.workload_minutes;
  const hoursGroup = certificate ? certificate.hours_group : event?.hours_group;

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
              workloadMinutes={workloadMinutes}
              hoursGroup={hoursGroup}
              eventDate={event.event_datetime}
              isDraft={!certificate}
              validationCode={certificate?.validation_code}
            />

            {certificate ? (
              <View style={styles.downloadBlock}>
              <AppButton
                label={isDownloading ? 'Gerando PDF...' : 'Baixar certificado em PDF'}
                variant="primary"
                size="md"
                fullWidth
                disabled={isDownloading}
                icon={<MaterialIcons name="file-download" size={iconSizes.md} color={colors.text.primary} />}
                onPress={() => void handleDownload()}
                style={styles.downloadButton}
              />
              {downloadError ? (
                <CertificateInfoBanner title="Não foi possível baixar" message={downloadError} tone="warning" />
              ) : null}
              </View>
            ) : null}

            <View style={styles.detailsCard}>
              <View style={styles.detailsHeader}>
                <Text style={styles.detailsTitle}>Detalhes do certificado</Text>
                <CertificateStatusPill
                  label={certificate ? 'Disponível' : 'Pendente'}
                  tone={certificate ? 'success' : 'warning'}
                />
              </View>
              <Text style={styles.detailEvent}>{event.name}</Text>
              <Text style={styles.detailDescription}>{formatHoursGroup(hoursGroup)}</Text>
              <Text style={styles.detailDate}>{formatDate(event.event_datetime)}</Text>
              {certificate ? (
                <>
                  <Text style={styles.detailDate}>Local: {event.event_location}</Text>
                  <Text style={styles.detailDate}>Emitido em {formatDate(certificate.issued_at)}</Text>
                  <Text selectable style={styles.detailDate}>Código de validação: {certificate.validation_code}</Text>
                </>
              ) : null}
            </View>

            {certificate ? (
              <CertificateInfoBanner
                title="Certificado emitido"
                message="Guarde o código de validação: quem receber o certificado pode usá-lo para conferir a autenticidade."
                tone="success"
              />
            ) : (
              <CertificateInfoBanner
                title="Certificado ainda não disponível"
                message="Ele é liberado depois que o evento termina e a sua presença é confirmada. Quando isso acontecer, ficará disponível nesta área."
                tone="info"
              />
            )}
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

function formatHoursGroup(value: CampusEvent['hours_group'] | undefined) {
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
  downloadBlock: { marginTop: 14 },
  downloadButton: { marginBottom: 4 },
  detailsCard: { ...appSurfaceStyles.card, marginBottom: 13, marginTop: 14, padding: 16 },
  detailsHeader: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  detailsTitle: { color: CERTIFICATE_COLORS.ink, fontSize: 13, fontWeight: '900' },
  detailEvent: { color: CERTIFICATE_COLORS.ink, fontSize: 13, fontWeight: '800', marginTop: 12 },
  detailDescription: { color: CERTIFICATE_COLORS.muted, fontSize: 11, marginTop: 7 },
  detailDate: { color: CERTIFICATE_COLORS.muted, fontSize: 11, marginTop: 5 },
});
