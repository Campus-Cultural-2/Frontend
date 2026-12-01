import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { iconSizes } from '@/src/view/theme/tokens';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText as Text } from '@/components/ui/app-text';

import {
  getCurrentUser,
  getEvent,
  getValidAuthSession,
  isAuthSessionError,
  isPermissionDeniedError,
  updateEvent,
} from '@/src/lib/api/campus';
import type { CampusEvent, CurrentUser, HoursGroup } from '@/src/lib/api/schemas';
import { clearAuthToken } from '@/src/lib/auth/token';

import {
  CERTIFICATE_COLORS,
  CertificateInfoBanner,
  CertificatePrimaryButton,
  CertificateScreenHeading,
} from './CertificateUi';
import { CertificatePreview } from './CertificatePreview';
import { CertificateHoursPickerModal } from './CertificateHoursPickerModal';

const HOURS_GROUPS: { value: HoursGroup; label: string; shortLabel: string }[] = [
  { value: 'group_1', label: 'Formação social, humana e cultural', shortLabel: 'Grupo 1' },
  { value: 'group_2', label: 'Atividades comunitárias e coletivas', shortLabel: 'Grupo 2' },
  { value: 'group_3', label: 'Iniciação científica e formação profissional', shortLabel: 'Grupo 3' },
];

export default function CertificateEditorScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ eventId?: string | string[] }>();
  const eventId = readId(params.eventId);
  const [event, setEvent] = useState<CampusEvent | null>(null);
  const [responsible, setResponsible] = useState<CurrentUser | null>(null);
  const [workload, setWorkload] = useState('');
  const [hoursGroup, setHoursGroup] = useState<HoursGroup | null>(null);
  const [isHoursPickerVisible, setIsHoursPickerVisible] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);
  const [isDisableDialogVisible, setIsDisableDialogVisible] = useState(false);

  const loadData = useCallback(async () => {
    if (!eventId) {
      setError('Evento inválido. Volte ao painel e selecione um evento.');
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setError(null);
    setPermissionDenied(false);
    try {
      const session = await getValidAuthSession();
      if (session.payload.role !== 'professor' && session.payload.role !== 'admin') {
        router.replace('/(tabs)/(main)/certificados' as never);
        return;
      }

      const eventData = await getEvent(eventId);
      const currentUserId = Number(session.payload.sub);
      if (!Number.isSafeInteger(currentUserId) || eventData.user_id !== currentUserId) {
        setPermissionDenied(true);
        setError('Somente o responsável pelo evento pode editar este certificado.');
        setEvent(null);
        return;
      }
      setEvent(eventData);
      setWorkload(eventData.workload_hours === null ? '' : String(eventData.workload_hours ?? ''));
      setHoursGroup(eventData.hours_group ?? null);

      // O nome do responsável é complementar. Se a consulta de perfil falhar,
      // a configuração e a navegação continuam disponíveis usando o nome alternativo.
      try {
        const currentUser = await getCurrentUser();
        setResponsible(currentUser);
      } catch {
        setResponsible(null);
      }
    } catch (loadError) {
      if (isAuthSessionError(loadError)) {
        await clearAuthToken();
        router.replace('/login' as never);
        return;
      }
      if (isPermissionDeniedError(loadError)) {
        setPermissionDenied(true);
        setError('Somente o responsável pelo evento pode consultar as configurações do certificado.');
      } else {
        setError(loadError instanceof Error ? loadError.message : 'Não foi possível carregar a configuração.');
      }
    } finally {
      setIsLoading(false);
    }
  }, [eventId, router]);

  useFocusEffect(
    useCallback(() => {
      void loadData();
    }, [loadData]),
  );

  async function enableCertificate() {
    if (!event) return;
    const hours = Number(workload);
    if (!Number.isInteger(hours) || hours <= 0) {
      setError('Informe uma carga horária inteira maior que zero.');
      return;
    }
    if (!hoursGroup) {
      setError('Selecione o grupo de atividades complementares.');
      return;
    }

    setIsSaving(true);
    setError(null);
    setPermissionDenied(false);
    setSuccess(null);
    try {
      const updated = await updateEvent(event.id, {
        has_certificate: true,
        workload_hours: hours,
        hours_group: hoursGroup,
      });
      setEvent(updated);
      setSuccess(event.has_certificate === true
        ? 'Carga horária e grupo de atividades atualizados com sucesso.'
        : 'Certificado habilitado e informações salvas no evento.');
    } catch (saveError) {
      if (isAuthSessionError(saveError)) {
        await clearAuthToken();
        router.replace('/login' as never);
        return;
      }
      if (isPermissionDeniedError(saveError)) {
        setPermissionDenied(true);
        setError('Somente o responsável pelo evento pode alterar as configurações do certificado.');
      } else {
        setError(
          saveError instanceof Error
            ? saveError.message
            : 'Não foi possível salvar as informações do certificado. Tente novamente.',
        );
      }
    } finally {
      setIsSaving(false);
    }
  }

  async function disableCertificate() {
    if (!event || event.has_certificate !== true) return;

    setIsSaving(true);
    setError(null);
    setPermissionDenied(false);
    setSuccess(null);
    try {
      const updated = await updateEvent(event.id, {
        has_certificate: false,
        workload_hours: null,
        hours_group: null,
      });
      setEvent(updated);
      setWorkload('');
      setHoursGroup(null);
      setIsDisableDialogVisible(false);
      setSuccess('Certificado desabilitado. A carga horária e o grupo de atividades foram removidos do evento.');
    } catch (saveError) {
      if (isAuthSessionError(saveError)) {
        await clearAuthToken();
        router.replace('/login' as never);
        return;
      }
      if (isPermissionDeniedError(saveError)) {
        setPermissionDenied(true);
        setError('Somente o responsável pelo evento pode alterar as configurações do certificado.');
      } else {
        setError(
          saveError instanceof Error
            ? saveError.message
            : 'Não foi possível desabilitar o certificado. Tente novamente.',
        );
      }
    } finally {
      setIsSaving(false);
    }
  }

  if (isLoading) {
    return (
      <SafeAreaView style={styles.loadingScreen}>
        <ActivityIndicator color={CERTIFICATE_COLORS.primary} size="large" />
      </SafeAreaView>
    );
  }

  const responsibleName = responsible
    ? `${responsible.name} ${responsible.last_name ?? ''}`.trim()
    : 'Responsável não identificado';
  const certificateEnabled = event?.has_certificate === true;

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <CertificateScreenHeading
          title={certificateEnabled ? 'Editar certificado' : 'Configurar certificado'}
          subtitle="Edite e confira a prévia"
          onBack={() => router.back()}
        />

        {permissionDenied ? (
          <CertificateInfoBanner title="Acesso restrito" message={error ?? 'Somente o responsável pelo evento pode alterar as configurações do certificado.'} tone="info" />
        ) : (
          <>
            {error ? <CertificateInfoBanner title="Não foi possível concluir a configuração" message={error} tone="error" /> : null}
            {success ? <CertificateInfoBanner title="Dados salvos" message={success} tone="success" /> : null}

            {!event ? (
              <CertificateInfoBanner title="Evento não encontrado" message="Volte ao painel e selecione outro evento." tone="warning" />
            ) : (
              <>
                <View style={styles.previewSpacing}>
                  <CertificatePreview
                    eventName={event.name}
                    eventDate={event.event_datetime}
                    workloadHours={workload.trim() ? Number(workload) : null}
                    hoursGroup={hoursGroup}
                  />
                </View>

                {!certificateEnabled ? (
                  <View style={styles.enableCard}>
                    <Text style={styles.enableTitle}>Habilitar certificado neste evento</Text>
                    <Text style={styles.enableDescription}>
                      Defina a carga horária e o grupo de atividades para habilitar o certificado.
                    </Text>
                    <Text style={styles.fieldLabel}>CARGA HORÁRIA</Text>
                    <HoursPickerField
                      value={workload}
                      onPress={() => setIsHoursPickerVisible(true)}
                    />
                    <Text style={styles.fieldLabel}>GRUPO DE ATIVIDADES COMPLEMENTARES</Text>
                    <View style={styles.groupOptions}>
                      {HOURS_GROUPS.map((group) => (
                        <Pressable
                          accessibilityRole="radio"
                          accessibilityState={{ checked: hoursGroup === group.value }}
                          key={group.value}
                          onPress={() => setHoursGroup(group.value)}
                          style={[styles.groupOption, hoursGroup === group.value && styles.groupOptionSelected]}>
                          <Text style={[styles.groupOptionTitle, hoursGroup === group.value && styles.groupOptionTitleSelected]}>{group.shortLabel}</Text>
                          <Text style={[styles.groupOptionDescription, hoursGroup === group.value && styles.groupOptionDescriptionSelected]}>{group.label}</Text>
                        </Pressable>
                      ))}
                    </View>
                    <CertificatePrimaryButton
                      label={isSaving ? 'Salvando...' : 'Salvar e habilitar certificado'}
                      onPress={() => void enableCertificate()}
                      disabled={isSaving}
                      icon="save"
                      size="md"
                      fullWidth
                      textSize={12}
                    />
                  </View>
                ) : (
                  <>
                    <View style={styles.configInfo}>
                      <View style={styles.infoRow}>
                        <Text style={styles.fieldLabel}>RESPONSÁVEL PELO EVENTO</Text>
                        <Text numberOfLines={1} style={styles.fieldValue}>{responsibleName}</Text>
                      </View>
                      <View style={styles.infoRow}>
                        <Text style={styles.fieldLabel}>PARTICIPANTES INSCRITOS</Text>
                        <Text style={styles.fieldValue}>{event.subscribers_count ?? '—'}</Text>
                      </View>
                    </View>

                    <View style={styles.enableCard}>
                      <Text style={styles.enableTitle}>Informações do certificado</Text>
                      <Text style={styles.enableDescription}>
                        A alteração será salva nas configurações do evento. A prévia acima acompanha os dados informados.
                      </Text>
                      <Text style={styles.fieldLabel}>CARGA HORÁRIA</Text>
                      <HoursPickerField
                        value={workload}
                        onPress={() => setIsHoursPickerVisible(true)}
                      />
                      <Text style={styles.fieldLabel}>GRUPO DE ATIVIDADES COMPLEMENTARES</Text>
                      <View style={styles.groupOptions}>
                        {HOURS_GROUPS.map((group) => (
                          <Pressable
                            accessibilityRole="radio"
                            accessibilityState={{ checked: hoursGroup === group.value }}
                            key={group.value}
                            onPress={() => setHoursGroup(group.value)}
                            style={[styles.groupOption, hoursGroup === group.value && styles.groupOptionSelected]}>
                            <Text style={[styles.groupOptionTitle, hoursGroup === group.value && styles.groupOptionTitleSelected]}>{group.shortLabel}</Text>
                            <Text style={[styles.groupOptionDescription, hoursGroup === group.value && styles.groupOptionDescriptionSelected]}>{group.label}</Text>
                          </Pressable>
                        ))}
                      </View>
                      <CertificatePrimaryButton
                        label={isSaving ? 'Salvando...' : 'Salvar alterações'}
                        onPress={() => void enableCertificate()}
                        disabled={isSaving}
                        icon="save"
                        size="md"
                        fullWidth
                        textSize={12}
                      />
                      <Pressable
                        accessibilityRole="button"
                        disabled={isSaving}
                        onPress={() => setIsDisableDialogVisible(true)}
                        style={[styles.disableButton, isSaving && styles.disableButtonDisabled]}>
                        <MaterialIcons name="block" size={iconSizes.md} color="#B42318" />
                        <Text style={styles.disableButtonText}>Desabilitar certificado</Text>
                      </Pressable>
                    </View>

                  </>
                )}
              </>
            )}
          </>
        )}
      </ScrollView>

      <CertificateHoursPickerModal
        visible={isHoursPickerVisible}
        initialValue={workload.trim() ? Number(workload) : null}
        onClose={() => setIsHoursPickerVisible(false)}
        onConfirm={(hours) => {
          setWorkload(String(hours));
          setIsHoursPickerVisible(false);
          setError(null);
        }}
      />

      <Modal
        animationType="fade"
        transparent
        visible={isDisableDialogVisible}
        onRequestClose={() => setIsDisableDialogVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.confirmDialog}>
            <Text style={styles.confirmDialogTitle}>Desabilitar certificado?</Text>
            <Text style={styles.confirmDialogMessage}>
              O evento deixará de oferecer certificado. A carga horária e o grupo de atividades também serão removidos. Essa ação pode ser revertida habilitando o certificado novamente.
            </Text>
            <View style={styles.confirmDialogActions}>
              <Pressable
                accessibilityRole="button"
                disabled={isSaving}
                onPress={() => setIsDisableDialogVisible(false)}
                style={styles.cancelDisableButton}>
                <Text style={styles.cancelDisableButtonText}>Cancelar</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={isSaving}
                onPress={() => void disableCertificate()}
                style={[styles.confirmDisableButton, isSaving && styles.disableButtonDisabled]}>
                {isSaving ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <Text style={styles.confirmDisableButtonText}>Desabilitar</Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}


function HoursPickerField({ value, onPress }: { value: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={value ? `Carga horária: ${value} horas` : 'Selecionar carga horária'}
      onPress={onPress}
      style={styles.inputShell}>
      <MaterialIcons name="schedule" size={iconSizes.md} color="#7B838C" />
      <Text style={[styles.input, !value && styles.inputPlaceholder]}>
        {value || 'Selecionar horas'}
      </Text>
      <Text style={styles.inputSuffix}>horas</Text>
      <MaterialIcons name="unfold-more" size={iconSizes.lg} color="#7B838C" />
    </Pressable>
  );
}

function readId(value: string | string[] | undefined) {
  const raw = Array.isArray(value) ? value[0] : value;
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

const styles = StyleSheet.create({
  safeArea: { backgroundColor: CERTIFICATE_COLORS.background, flex: 1 },
  loadingScreen: { alignItems: 'center', backgroundColor: CERTIFICATE_COLORS.background, flex: 1, justifyContent: 'center' },
  content: { paddingBottom: 38, paddingHorizontal: 20, paddingTop: 18 },
  previewSpacing: { marginBottom: 14 },
  enableCard: { backgroundColor: '#FFFFFF', borderColor: '#E5E7E9', borderRadius: 14, borderWidth: 1, marginBottom: 15, padding: 18 },
  enableTitle: { color: '#343A40', fontSize: 17, fontWeight: '900' },
  enableDescription: { color: '#727A84', fontSize: 13, lineHeight: 19, marginBottom: 16, marginTop: 7 },
  fieldLabel: { color: '#535B64', fontSize: 11, fontWeight: '900', marginBottom: 7, marginTop: 13 },
  inputShell: { alignItems: 'center', borderColor: '#E2E5E7', borderRadius: 10, borderWidth: 1, flexDirection: 'row', minHeight: 50, paddingHorizontal: 13 },
  input: { color: '#343A40', flex: 1, fontSize: 14, fontWeight: '700', marginLeft: 10 },
  inputSuffix: { color: '#7B838C', fontSize: 12 },
  inputPlaceholder: { color: '#969DA5', fontWeight: '500' },
  groupOptions: { gap: 9, marginBottom: 17 },
  groupOption: { borderColor: '#E1E3E5', borderRadius: 10, borderWidth: 1, paddingHorizontal: 13, paddingVertical: 12 },
  groupOptionSelected: { backgroundColor: '#FFF8D6', borderColor: CERTIFICATE_COLORS.primary },
  groupOptionTitle: { color: '#565E67', fontSize: 12, fontWeight: '900' },
  groupOptionTitleSelected: { color: '#171717' },
  groupOptionDescription: { color: '#89919A', fontSize: 11, lineHeight: 16, marginTop: 4 },
  groupOptionDescriptionSelected: { color: '#655311' },
  configInfo: { backgroundColor: '#FFFFFF', borderColor: '#E5E7E9', borderRadius: 12, borderWidth: 1, marginBottom: 14, paddingHorizontal: 15 },
  infoRow: { borderBottomColor: '#EEF0F1', borderBottomWidth: 1, paddingVertical: 12 },
  fieldValue: { color: '#343A40', fontSize: 13, fontWeight: '700' },
  disableButton: { alignItems: 'center', alignSelf: 'stretch', borderColor: '#F2B8B5', borderRadius: 12, borderWidth: 1, flexDirection: 'row', gap: 8, justifyContent: 'center', marginTop: 12, minHeight: 44, paddingHorizontal: 14 },
  disableButtonDisabled: { opacity: 0.55 },
  disableButtonText: { color: '#B42318', fontSize: 12, fontWeight: '800' },
  modalOverlay: { alignItems: 'center', backgroundColor: 'rgba(17, 17, 17, 0.45)', flex: 1, justifyContent: 'center', padding: 22 },
  confirmDialog: { backgroundColor: '#FFFFFF', borderRadius: 14, maxWidth: 420, padding: 20, width: '100%' },
  confirmDialogTitle: { color: '#24282D', fontSize: 18, fontWeight: '900' },
  confirmDialogMessage: { color: '#626B75', fontSize: 13, lineHeight: 20, marginTop: 10 },
  confirmDialogActions: { flexDirection: 'row', gap: 10, justifyContent: 'flex-end', marginTop: 22 },
  cancelDisableButton: { alignItems: 'center', backgroundColor: '#F0F1F2', borderRadius: 12, justifyContent: 'center', minHeight: 44, paddingHorizontal: 16 },
  cancelDisableButtonText: { color: '#4F5862', fontSize: 12, fontWeight: '800' },
  confirmDisableButton: { alignItems: 'center', backgroundColor: '#B42318', borderRadius: 12, justifyContent: 'center', minHeight: 44, minWidth: 112, paddingHorizontal: 16 },
  confirmDisableButtonText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
});
