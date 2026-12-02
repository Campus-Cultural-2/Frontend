import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { iconSizes } from '@/src/view/theme/tokens';
import type { HoursGroup } from '@/src/lib/api/schemas';
import { formatWorkload } from '@/src/lib/workload';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';

import { AppText as Text } from '@/components/ui/app-text';

type CertificatePreviewProps = {
  eventName: string;
  participantName?: string;
  workloadMinutes?: number | null;
  hoursGroup?: HoursGroup | null;
  eventDate?: string | null;
  isDraft?: boolean;
  // Código público para conferir a autenticidade; só existe em certificados emitidos.
  validationCode?: string | null;
  onEdit?: () => void;
};

const TEXTURE_LINES = ['12%', '24%', '36%', '48%', '60%', '72%', '84%'] as const;

export function CertificatePreview({
  eventName,
  participantName = 'NOME DO PARTICIPANTE',
  workloadMinutes,
  hoursGroup,
  eventDate,
  isDraft = true,
  validationCode,
  onEdit,
}: CertificatePreviewProps) {
  const { width: viewportWidth } = useWindowDimensions();
  const scale = Math.min(1.65, Math.max(0.82, viewportWidth / 390));

  return (
    <View style={styles.paper}>
      <View style={[styles.textureLayer, { pointerEvents: 'none' }]}>
        {TEXTURE_LINES.map((top) => (
          <View key={top} style={[styles.textureLine, { top }]} />
        ))}
        <View style={styles.watermarkOuter} />
        <View style={styles.watermarkInner} />
      </View>

      <View style={styles.outerFrame}>
        <View style={styles.innerFrame}>
          <View style={[styles.cornerTopLeft, { pointerEvents: 'none' }]} />
          <View style={[styles.cornerTopRight, { pointerEvents: 'none' }]} />
          <View style={[styles.cornerBottomLeft, { pointerEvents: 'none' }]} />
          <View style={[styles.cornerBottomRight, { pointerEvents: 'none' }]} />

          <View style={styles.institutionBlock}>
            <Text style={[styles.institutionName, { fontSize: 8.5 * scale, letterSpacing: 0.7 * scale }]} numberOfLines={1} adjustsFontSizeToFit>
              UNIVERSIDADE TECNOLÓGICA FEDERAL DO PARANÁ
            </Text>
            <Text style={[styles.institutionUnit, { fontSize: 7.2 * scale, letterSpacing: 0.65 * scale }]}>COORDENAÇÃO UTFPR · CAMPUS CULTURAL</Text>
            <View style={styles.institutionDivider} />
          </View>

          <View style={styles.documentBody}>
            <Text style={[styles.documentTitle, { fontSize: 18 * scale, letterSpacing: 2.4 * scale }]}>CERTIFICADO</Text>
            <Text style={[styles.documentSubtitle, { fontSize: 8.2 * scale, letterSpacing: 1.5 * scale }]}>DE PARTICIPAÇÃO</Text>
            <Text style={[styles.introText, { fontSize: 8.2 * scale }]}>Certificamos que</Text>
            <Text style={[styles.participantName, { fontSize: 15 * scale, letterSpacing: 0.6 * scale }]} numberOfLines={1} adjustsFontSizeToFit>
              {participantName.trim() || 'NOME DO PARTICIPANTE'}
            </Text>
            <Text style={[styles.bodyText, { fontSize: 8.2 * scale }]}>participou do evento</Text>
            <Text style={[styles.eventName, { fontSize: 10.5 * scale, lineHeight: 13.5 * scale }]} numberOfLines={2} adjustsFontSizeToFit>
              {eventName}
            </Text>
            <Text style={[styles.workloadText, { fontSize: 7.6 * scale }]} numberOfLines={1}>
              {typeof workloadMinutes === 'number' ? formatWorkload(workloadMinutes) : 'Carga horária a definir'}
              {hoursGroup ? ` · ${formatHoursGroup(hoursGroup)}` : ''}
            </Text>
            {eventDate ? <Text style={[styles.eventDate, { fontSize: 7.2 * scale }]}>Realizado em {formatDate(eventDate)}</Text> : null}
          </View>

          <View style={styles.documentFooter}>
            <View style={styles.signatureLine} />
            <Text style={[styles.signatureLabel, { fontSize: 7.5 * scale }]}>Coordenação UTFPR</Text>
            {isDraft ? <Text style={[styles.draftLabel, { fontSize: 6.2 * scale, letterSpacing: 0.8 * scale }]}>PRÉ-VISUALIZAÇÃO · DOCUMENTO NÃO EMITIDO</Text> : null}
            {validationCode ? <Text style={[styles.validationLabel, { fontSize: 6 * scale }]} numberOfLines={1} adjustsFontSizeToFit>Código de validação: {validationCode}</Text> : null}
          </View>
        </View>
      </View>

      {onEdit ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Editar certificado"
          hitSlop={8}
          onPress={onEdit}
          style={({ pressed }) => [styles.editButton, pressed && styles.editButtonPressed]}>
          <MaterialIcons name="edit" size={iconSizes.md} color="#55451F" />
        </Pressable>
      ) : null}
    </View>
  );
}

function formatHoursGroup(value: HoursGroup) {
  if (value === 'group_1') return 'Formação social, humana e cultural';
  if (value === 'group_2') return 'Atividades comunitárias e coletivas';
  return 'Formação profissional';
}

function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'data não informada';
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

const styles = StyleSheet.create({
  paper: {
    alignSelf: 'center',
    aspectRatio: 297 / 210,
    backgroundColor: '#F5EEDC',
    borderColor: '#A68B50',
    borderRadius: 3,
    borderWidth: 1.5,
    maxWidth: 900,
    overflow: 'hidden',
    padding: 6,
    position: 'relative',
    width: '100%',
  },
  textureLayer: {
    ...StyleSheet.absoluteFillObject,
    overflow: 'hidden',
  },
  textureLine: {
    backgroundColor: '#B6A477',
    height: 1,
    left: '4%',
    opacity: 0.13,
    position: 'absolute',
    right: '4%',
  },
  watermarkOuter: {
    alignSelf: 'center',
    borderColor: '#AA976B',
    borderRadius: 180,
    borderWidth: 1,
    height: '74%',
    opacity: 0.08,
    position: 'absolute',
    top: '13%',
    width: '48%',
  },
  watermarkInner: {
    alignSelf: 'center',
    borderColor: '#AA976B',
    borderRadius: 180,
    borderWidth: 1,
    height: '66%',
    opacity: 0.07,
    position: 'absolute',
    top: '17%',
    width: '42%',
  },
  outerFrame: {
    borderColor: '#907845',
    borderWidth: 1.2,
    flex: 1,
    padding: 3,
  },
  innerFrame: {
    alignItems: 'center',
    borderColor: '#C2AC76',
    borderWidth: 0.8,
    flex: 1,
    justifyContent: 'space-between',
    overflow: 'hidden',
    paddingHorizontal: '5%',
    paddingVertical: '2.2%',
  },
  cornerTopLeft: {
    borderLeftColor: '#8E7644',
    borderLeftWidth: 1.6,
    borderTopColor: '#8E7644',
    borderTopWidth: 1.6,
    height: 12,
    left: 4,
    position: 'absolute',
    top: 4,
    width: 12,
  },
  cornerTopRight: {
    borderRightColor: '#8E7644',
    borderRightWidth: 1.6,
    borderTopColor: '#8E7644',
    borderTopWidth: 1.6,
    height: 12,
    position: 'absolute',
    right: 4,
    top: 4,
    width: 12,
  },
  cornerBottomLeft: {
    borderBottomColor: '#8E7644',
    borderBottomWidth: 1.6,
    borderLeftColor: '#8E7644',
    borderLeftWidth: 1.6,
    bottom: 4,
    height: 12,
    left: 4,
    position: 'absolute',
    width: 12,
  },
  cornerBottomRight: {
    borderBottomColor: '#8E7644',
    borderBottomWidth: 1.6,
    borderRightColor: '#8E7644',
    borderRightWidth: 1.6,
    bottom: 4,
    height: 12,
    position: 'absolute',
    right: 4,
    width: 12,
  },
  institutionBlock: {
    alignItems: 'center',
    paddingTop: '1.2%',
    width: '100%',
  },
  institutionName: {
    color: '#41351F',
    fontSize: 8.5,
    fontWeight: '900',
    letterSpacing: 0.65,
    textAlign: 'center',
  },
  institutionUnit: {
    color: '#665128',
    fontSize: 8.2,
    fontWeight: '800',
    letterSpacing: 0.65,
    marginTop: 2,
    textAlign: 'center',
  },
  institutionDivider: {
    backgroundColor: '#B69B61',
    height: 1,
    marginTop: 5,
    opacity: 0.8,
    width: '34%',
  },
  documentBody: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
    maxWidth: '92%',
    paddingVertical: 2,
  },
  documentTitle: {
    color: '#493819',
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: 2.2,
  },
  documentSubtitle: {
    color: '#6A5329',
    fontSize: 8.2,
    fontWeight: '800',
    letterSpacing: 1.5,
    marginTop: 1,
  },
  introText: {
    color: '#4D4433',
    fontSize: 8.2,
    marginTop: 5,
  },
  participantName: {
    color: '#292214',
    fontSize: 15,
    fontWeight: '900',
    letterSpacing: 0.55,
    marginTop: 3,
    maxWidth: '100%',
    textAlign: 'center',
  },
  bodyText: {
    color: '#4D4433',
    fontSize: 8.2,
    marginTop: 3,
  },
  eventName: {
    color: '#332714',
    fontSize: 10.5,
    fontWeight: '900',
    lineHeight: 13.5,
    marginTop: 2,
    maxWidth: '100%',
    textAlign: 'center',
  },
  workloadText: {
    color: '#5E4B29',
    fontSize: 7.6,
    marginTop: 4,
    textAlign: 'center',
  },
  eventDate: {
    color: '#6B5B3D',
    fontSize: 7.2,
    marginTop: 2,
  },
  documentFooter: {
    alignItems: 'center',
    paddingBottom: '0.5%',
    width: '100%',
  },
  signatureLine: {
    backgroundColor: '#9A895F',
    height: 0.8,
    marginBottom: 3,
    opacity: 0.8,
    width: '24%',
  },
  signatureLabel: {
    color: '#4D3E20',
    fontSize: 7.6,
    fontWeight: '700',
  },
  draftLabel: {
    color: '#755A25',
    fontSize: 6.2,
    fontWeight: '800',
    letterSpacing: 0.8,
    marginTop: 3,
  },
  validationLabel: {
    color: '#755A25',
    fontSize: 6,
    fontWeight: '700',
    marginTop: 3,
  },
  editButton: {
    alignItems: 'center',
    backgroundColor: '#FFFCF4',
    borderColor: '#C7B27E',
    borderRadius: 18,
    borderWidth: 1,
    elevation: 3,
    height: 34,
    justifyContent: 'center',
    position: 'absolute',
    right: 14,
    boxShadow: '0px 2px 3px rgba(62, 50, 30, 0.18)',
    top: 14,
    width: 34,
    zIndex: 5,
  },
  editButtonPressed: {
    opacity: 0.75,
    transform: [{ scale: 0.96 }],
  },
});
