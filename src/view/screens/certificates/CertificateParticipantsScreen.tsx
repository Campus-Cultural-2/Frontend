import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText as Text, AppTextInput as TextInput } from '@/components/ui/app-text';
import { AppButton, AppEmptyState, AppFilterChip, appLayoutStyles, appSurfaceStyles } from '@/components/ui/app-ui';
import { colors, iconSizes } from '@/src/view/theme/tokens';
import {
  getEvent,
  getValidAuthSession,
  isAuthSessionError,
  isPermissionDeniedError,
  issueEventCertificates,
  listParticipants,
} from '@/src/lib/api/campus';
import type { CampusEvent, CertificateIssueResult, Participant } from '@/src/lib/api/schemas';
import { clearAuthToken } from '@/src/lib/auth/token';
import {
  CERTIFICATE_COLORS,
  CertificateInfoBanner,
  CertificateScreenHeading,
  CertificateStatusPill,
  formatSubscriptionDate,
  getPersonInitials,
} from './CertificateUi';

type ParticipantFilter = 'all' | 'present' | 'pending';

export default function CertificateParticipantsScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ eventId?: string | string[] }>();
  const eventId = readId(params.eventId);
  const [event, setEvent] = useState<CampusEvent | null>(null);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<ParticipantFilter>('all');
  const [isLoadingEvent, setIsLoadingEvent] = useState(true);
  const [isLoadingParticipants, setIsLoadingParticipants] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [hasLoadedParticipants, setHasLoadedParticipants] = useState(false);
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [canEditCertificate, setCanEditCertificate] = useState(false);
  // O dono do evento e os administradores podem lançar os certificados.
  const [canIssueCertificates, setCanIssueCertificates] = useState(false);
  const [isIssuing, setIsIssuing] = useState(false);
  const [issueResult, setIssueResult] = useState<CertificateIssueResult | null>(null);
  const [issueError, setIssueError] = useState<string | null>(null);
  const [eventError, setEventError] = useState<string | null>(null);
  const [participantsError, setParticipantsError] = useState<string | null>(null);

  const loadParticipants = useCallback(async () => {
    if (!eventId) return;

    setIsLoadingParticipants(true);
    setParticipantsError(null);
    setPermissionDenied(false);

    try {
      const data = await listParticipants(eventId);
      setParticipants(data);
      setHasLoadedParticipants(true);
    } catch (loadError) {
      if (isAuthSessionError(loadError)) {
        await clearAuthToken();
        router.replace('/login' as never);
        return;
      }

      setParticipants([]);
      setHasLoadedParticipants(false);
      if (isPermissionDeniedError(loadError)) {
        setPermissionDenied(true);
        setParticipantsError(
          'Somente o professor responsável pelo evento ou um administrador pode consultar os participantes.',
        );
      } else {
        setParticipantsError(
          loadError instanceof Error
            ? loadError.message
            : 'Não foi possível carregar os participantes deste evento. Tente novamente.',
        );
      }
    } finally {
      setIsLoadingParticipants(false);
    }
  }, [eventId, router]);

  const loadData = useCallback(async (refreshing = false) => {
    if (!eventId) {
      setEventError('Evento inválido. Volte ao painel e selecione um evento.');
      setIsLoadingEvent(false);
      return;
    }

    if (refreshing) setIsRefreshing(true);
    else setIsLoadingEvent(true);
    setEventError(null);
    setCanEditCertificate(false);
    setCanIssueCertificates(false);

    try {
      const session = await getValidAuthSession();
      if (session.payload.role !== 'professor' && session.payload.role !== 'admin') {
        router.replace('/(tabs)/(main)/certificados' as never);
        return;
      }

      const eventData = await getEvent(eventId);
      setEvent(eventData);

      // A configuração só pode ser alterada pelo proprietário do evento.
      // Administradores podem consultar participantes, mas a API atual não
      // permite que alterem eventos de outros usuários.
      const currentUserId = Number(session.payload.sub);
      const isEventOwner = Number.isSafeInteger(currentUserId) && eventData.user_id === currentUserId;
      setCanEditCertificate(isEventOwner);
      setCanIssueCertificates(isEventOwner || session.payload.role === 'admin');

      // Evita iniciar uma consulta que a API recusará para professores de outros eventos.
      if (session.payload.role === 'professor' && !isEventOwner) {
        setPermissionDenied(true);
        setParticipantsError(
          'Somente o professor responsável pelo evento ou um administrador pode consultar os participantes.',
        );
        setParticipants([]);
        setHasLoadedParticipants(false);
        return;
      }

      await loadParticipants();
    } catch (loadError) {
      if (isAuthSessionError(loadError)) {
        await clearAuthToken();
        router.replace('/login' as never);
        return;
      }

      setEventError(
        loadError instanceof Error
          ? loadError.message
          : 'Não foi possível carregar os dados deste evento. Tente novamente.',
      );
    } finally {
      setIsLoadingEvent(false);
      setIsRefreshing(false);
    }
  }, [eventId, loadParticipants, router]);

  useFocusEffect(
    useCallback(() => {
      void loadData();
    }, [loadData]),
  );

  const filteredParticipants = useMemo(() => {
    const normalized = search.trim().toLocaleLowerCase('pt-BR');

    return participants.filter((participant) => {
      const fullName = `${participant.name} ${participant.last_name}`.toLocaleLowerCase('pt-BR');
      const matchesSearch =
        normalized.length === 0 ||
        fullName.includes(normalized) ||
        (participant.ra ?? '').toLocaleLowerCase('pt-BR').includes(normalized);
      const matchesFilter =
        filter === 'all' ||
        (filter === 'present' && participant.attended) ||
        (filter === 'pending' && !participant.attended);

      return matchesSearch && matchesFilter;
    });
  }, [filter, participants, search]);

  const handleIssueCertificates = useCallback(async () => {
    if (!eventId) return;

    setIsIssuing(true);
    setIssueError(null);
    setIssueResult(null);
    try {
      setIssueResult(await issueEventCertificates(eventId));
    } catch (issueFailure) {
      if (isAuthSessionError(issueFailure)) {
        await clearAuthToken();
        router.replace('/login' as never);
        return;
      }
      setIssueError(
        issueFailure instanceof Error
          ? issueFailure.message
          : 'Não foi possível lançar os certificados. Tente novamente.',
      );
    } finally {
      setIsIssuing(false);
    }
  }, [eventId, router]);

  const presentCount = participants.filter((participant) => participant.attended).length;
  const attendanceMode = event?.attendance_mode ?? 'none';

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            colors={[CERTIFICATE_COLORS.primary]}
            onRefresh={() => void loadData(true)}
            refreshing={isRefreshing}
            tintColor={CERTIFICATE_COLORS.primary}
          />
        }
        showsVerticalScrollIndicator={false}>
        <CertificateScreenHeading
          title="Participantes"
          subtitle={event ? event.name : 'Consulte os alunos inscritos'}
          onBack={() => router.back()}
        />

        {isLoadingEvent && !event ? (
          <View style={styles.loadingRow}>
            <ActivityIndicator color={CERTIFICATE_COLORS.primary} size="small" />
            <Text style={styles.loadingText}>Verificando acesso ao evento...</Text>
          </View>
        ) : null}

        {eventError ? (
          <CertificateInfoBanner title="Não foi possível carregar o evento" message={eventError} tone="error" />
        ) : null}

        {event ? (
          <>
            {permissionDenied ? (
              <CertificateInfoBanner
                title="Acesso restrito"
                message="Somente o professor responsável pelo evento ou um administrador pode consultar os participantes."
                tone="info"
              />
            ) : (
              <>
                <View style={styles.searchBox}>
                  <MaterialIcons name="search" size={iconSizes.lg} color={colors.text.muted} />
                  <TextInput
                    onChangeText={setSearch}
                    placeholder="Buscar por nome ou RA"
                    placeholderTextColor="#9AA0A8"
                    style={styles.searchInput}
                    value={search}
                  />
                  {search.length > 0 ? (
                    <Pressable accessibilityRole="button" accessibilityLabel="Limpar busca" onPress={() => setSearch('')}>
                      <MaterialIcons name="close" size={iconSizes.lg} color={colors.text.muted} />
                    </Pressable>
                  ) : null}
                </View>

                <View style={styles.filterRow}>
                  <AppFilterChip label="Todos" selected={filter === 'all'} onPress={() => setFilter('all')} />
                  <AppFilterChip label="Presentes" selected={filter === 'present'} onPress={() => setFilter('present')} />
                  <AppFilterChip label="Pendentes" selected={filter === 'pending'} onPress={() => setFilter('pending')} />
                </View>

                {!isLoadingParticipants && hasLoadedParticipants ? (
                  <View style={styles.summaryLine}>
                    <Text style={styles.summaryPrimary}>
                      {participants.length} {participants.length === 1 ? 'inscrito' : 'inscritos'}
                    </Text>
                    <Text style={styles.summarySeparator}>·</Text>
                    <Text style={styles.summaryText}>
                      {presentCount} {presentCount === 1 ? 'presente' : 'presentes'}
                    </Text>
                    <Text style={styles.summarySeparator}>·</Text>
                    <Text style={styles.summaryText}>
                      {participants.length - presentCount} {participants.length - presentCount === 1 ? 'pendente' : 'pendentes'}
                    </Text>
                  </View>
                ) : null}

                {participantsError ? (
                  <CertificateInfoBanner
                    title="Não foi possível carregar os participantes"
                    message={participantsError}
                    tone="warning"
                  />
                ) : null}

                {isLoadingParticipants ? (
                  <View style={styles.loadingRow}>
                    <ActivityIndicator color={CERTIFICATE_COLORS.primary} />
                    <Text style={styles.loadingText}>Carregando participantes...</Text>
                  </View>
                ) : null}

                {!isLoadingParticipants && !participantsError && hasLoadedParticipants && filteredParticipants.length === 0 ? (
                  <AppEmptyState
                    icon={<MaterialIcons name="person-search" size={iconSizes.xxl} color={colors.text.muted} />}
                    title={search
                      ? 'Nenhum resultado encontrado'
                      : filter === 'present'
                        ? 'Nenhum participante presente'
                        : filter === 'pending'
                          ? 'Nenhum participante pendente'
                          : 'Nenhum aluno inscrito'}
                    description={search
                      ? 'Tente pesquisar por outro nome ou RA.'
                      : 'Os alunos inscritos neste evento aparecerão aqui.'}
                    style={styles.emptyCard}
                  />
                ) : null}

                {!participantsError
                  ? filteredParticipants.map((participant) => (
                      <ParticipantCard
                        attendanceMode={attendanceMode}
                        key={participant.user_id}
                        participant={participant}
                      />
                    ))
                  : null}

                {hasLoadedParticipants ? (
                  <View style={styles.attendanceHint}>
                    <MaterialIcons name="info-outline" size={iconSizes.sm} color="#7B8490" />
                    <Text style={styles.attendanceHintText}>{getAttendanceModeDescription(attendanceMode)}</Text>
                  </View>
                ) : null}

                {canIssueCertificates && event.has_certificate === true && hasLoadedParticipants ? (
                  <View style={styles.issueBlock}>
                    {issueResult ? (
                      <CertificateInfoBanner
                        title={issueResult.issued > 0 ? 'Certificados lançados' : 'Nenhum certificado novo'}
                        message={describeIssueResult(issueResult)}
                        tone={issueResult.issued > 0 ? 'success' : 'info'}
                      />
                    ) : null}
                    {issueError ? (
                      <CertificateInfoBanner title="Não foi possível lançar" message={issueError} tone="warning" />
                    ) : null}
                    <Text style={styles.issueHint}>
                      Só recebem o certificado os inscritos com presença confirmada, depois que o evento terminar. Você
                      pode lançar de novo para incluir quem confirmar a presença depois.
                    </Text>
                    <AppButton
                      label={isIssuing ? 'Lançando...' : 'Lançar certificados'}
                      variant="primary"
                      size="md"
                      fullWidth
                      disabled={isIssuing}
                      icon={<MaterialIcons name="workspace-premium" size={iconSizes.md} color={colors.text.primary} />}
                      onPress={() => void handleIssueCertificates()}
                    />
                  </View>
                ) : null}

                {canEditCertificate ? (
                  <AppButton
                    label={event.has_certificate === true ? 'Configurar certificado' : 'Habilitar certificado'}
                    variant="primary"
                    size="md"
                    fullWidth
                    icon={<MaterialIcons name="arrow-forward" size={iconSizes.md} color={colors.text.primary} />}
                    onPress={() => router.push({ pathname: '/certificados-editar', params: { eventId: String(event.id) } } as never)}
                  />
                ) : null}

                {participantsError ? (
                  <AppButton
                    label="Tentar carregar os participantes novamente"
                    variant="outline"
                    size="md"
                    onPress={() => void loadParticipants()}
                    style={styles.retryLink}
                  />
                ) : null}
              </>
            )}
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function ParticipantCard({
  participant,
  attendanceMode,
}: {
  participant: Participant;
  attendanceMode: CampusEvent['attendance_mode'];
}) {
  const fullName = `${participant.name} ${participant.last_name}`.trim();
  const automaticPresence = attendanceMode === 'none' && participant.attended;
  const statusLabel = participant.attended
    ? automaticPresence
      ? 'Presença automática'
      : 'Presente'
    : 'Pendente';

  return (
    <View style={styles.participantCard}>
      <View style={styles.participantTop}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{getPersonInitials(participant.name, participant.last_name)}</Text>
        </View>
        <View style={styles.identity}>
          <Text numberOfLines={2} style={styles.participantName}>{fullName}</Text>
          <Text style={styles.participantRa}>{participant.ra ? `RA ${participant.ra}` : 'RA não informado'}</Text>
        </View>
        <CertificateStatusPill
          label={statusLabel}
          tone={participant.attended ? 'success' : 'warning'}
        />
      </View>
      {participant.checked_in_at ? (
        <View style={styles.participantMeta}>
          <Text style={styles.presenceDetail}>
            Presença confirmada em {formatSubscriptionDate(participant.checked_in_at)}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

function describeIssueResult(result: CertificateIssueResult) {
  const parts = [
    `${result.issued} ${result.issued === 1 ? 'certificado emitido' : 'certificados emitidos'}`,
  ];
  if (result.already_issued > 0) {
    parts.push(`${result.already_issued} já ${result.already_issued === 1 ? 'tinha' : 'tinham'} o certificado`);
  }
  if (result.not_eligible > 0) {
    parts.push(`${result.not_eligible} sem presença confirmada`);
  }
  return `${parts.join(' · ')}.`;
}

function getAttendanceModeDescription(mode: CampusEvent['attendance_mode']) {
  if (mode === 'professor') {
    return 'Presença registrada pelo professor durante o evento.';
  }
  if (mode === 'student') {
    return 'Presença confirmada pelo aluno usando código ou QR Code.';
  }
  return 'Presença automática: todos os inscritos contam como presentes.';
}

function readId(value: string | string[] | undefined) {
  const raw = Array.isArray(value) ? value[0] : value;
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

const styles = StyleSheet.create({
  safeArea: {
    ...appLayoutStyles.screen, flex: 1 },
  content: {
    ...appLayoutStyles.content, paddingBottom: 36 },
  searchBox: { ...appSurfaceStyles.input, alignItems: 'center', flexDirection: 'row', gap: 9, height: 48, minHeight: 48, marginTop: 5 },
  searchInput: { color: colors.text.heading, flex: 1, fontSize: 14, height: '100%' },
  filterRow: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10, marginTop: 11 },
  summaryLine: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginBottom: 12, paddingHorizontal: 2 },
  summaryPrimary: { color: colors.text.heading, fontSize: 11, fontWeight: '700' },
  summaryText: { color: colors.text.muted, fontSize: 11 },
  summarySeparator: { color: '#A4AAB1', fontSize: 12 },
  loadingRow: { alignItems: 'center', flexDirection: 'row', gap: 9, justifyContent: 'center', paddingVertical: 24 },
  loadingText: { color: '#727A84', fontSize: 12 },
  participantCard: { ...appSurfaceStyles.card, marginBottom: 10, padding: 14 },
  participantTop: { alignItems: 'center', flexDirection: 'row', gap: 11 },
  avatar: { alignItems: 'center', backgroundColor: CERTIFICATE_COLORS.primary, borderRadius: 20, height: 40, justifyContent: 'center', width: 40 },
  avatarText: { color: colors.text.primary, fontSize: 12, fontWeight: '900' },
  identity: { flex: 1, gap: 4 },
  participantName: { color: colors.text.heading, fontSize: 13, fontWeight: '600', lineHeight: 18 },
  participantRa: { color: colors.text.muted, fontSize: 11 },
  participantMeta: { borderTopColor: colors.border.default, borderTopWidth: 1, marginTop: 10, paddingTop: 8 },
  presenceDetail: { color: '#707982', fontSize: 11, lineHeight: 16 },
  attendanceHint: { alignItems: 'flex-start', flexDirection: 'row', gap: 7, marginBottom: 14, marginTop: 2, paddingHorizontal: 3 },
  attendanceHintText: { color: colors.text.muted, flex: 1, fontSize: 11, lineHeight: 16 },
  issueBlock: { gap: 10, marginBottom: 12 },
  issueHint: { color: colors.text.muted, fontSize: 11, lineHeight: 16 },
  emptyCard: { ...appSurfaceStyles.card, marginTop: 8 },
  retryLink: { alignSelf: 'center', marginTop: 8 },
  retryText: { color: '#6C5600', fontSize: 11, fontWeight: '800' },
});
