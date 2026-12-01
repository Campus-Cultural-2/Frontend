import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText as Text } from '@/components/ui/app-text';
import { colors, iconSizes, radii, spacing, typography } from '@/src/view/theme/tokens';
import type { AttendanceMode } from '@/src/lib/api/schemas';

export const ATTENDANCE_MODE_OPTIONS: {
  description: string;
  label: string;
  value: AttendanceMode;
}[] = [
  {
    description: 'Todos os inscritos contam como presentes, sem confirmação manual.',
    label: 'Sem confirmação',
    value: 'none',
  },
  {
    description: 'O professor confirma pela lista ou lendo o QR code de cada aluno.',
    label: 'Pelo professor',
    value: 'professor',
  },
  {
    description: 'Cada aluno lê o QR code do evento para confirmar a própria presença.',
    label: 'Pelo aluno',
    value: 'student',
  },
];

export function getAttendanceModeLabel(mode: AttendanceMode) {
  return ATTENDANCE_MODE_OPTIONS.find((option) => option.value === mode)?.label ?? 'Sem confirmação';
}

type AttendanceModeSelectorProps = {
  value: AttendanceMode;
  onChange: (mode: AttendanceMode) => void;
  disabled?: boolean;
};

export function AttendanceModeSelector({
  value,
  onChange,
  disabled = false,
}: AttendanceModeSelectorProps) {
  return (
    <View
      accessibilityLabel="Confirmação de presença"
      accessibilityRole="radiogroup"
      style={styles.options}>
      {ATTENDANCE_MODE_OPTIONS.map((option) => {
        const selected = option.value === value;

        return (
          <Pressable
            accessibilityLabel={`${option.label}. ${option.description}`}
            accessibilityRole="radio"
            accessibilityState={{ disabled, selected }}
            disabled={disabled}
            key={option.value}
            onPress={() => onChange(option.value)}
            style={[
              styles.option,
              selected ? styles.optionSelected : null,
              disabled ? styles.optionDisabled : null,
            ]}>
            <View style={styles.copy}>
              <Text style={styles.optionLabel}>{option.label}</Text>
              <Text style={styles.optionDescription}>{option.description}</Text>
            </View>
            <MaterialIcons
              color={selected ? colors.brand.emphasis : colors.text.muted}
              name={selected ? 'radio-button-checked' : 'radio-button-unchecked'}
              size={iconSizes.xl}
            />
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  options: { gap: 8 },
  option: {
    alignItems: 'center',
    backgroundColor: colors.surface.card,
    borderColor: colors.border.default,
    borderRadius: radii.md,
    borderWidth: 1,
    flexDirection: 'row',
    gap: spacing.md,
    minHeight: 68,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  optionSelected: {
    backgroundColor: colors.surface.brandSoft,
    borderColor: colors.brand.primary,
  },
  optionDisabled: { opacity: 0.55 },
  copy: { flex: 1, gap: 4 },
  optionLabel: { color: colors.text.heading, fontSize: typography.size.body, fontWeight: '700' },
  optionDescription: { color: colors.text.secondary, fontSize: typography.size.xs, lineHeight: 16 },
});
