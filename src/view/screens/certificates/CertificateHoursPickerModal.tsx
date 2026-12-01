import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import type { NativeScrollEvent, NativeSyntheticEvent, ViewStyle } from 'react-native';

import { AppText as Text } from '@/components/ui/app-text';
import { colors, iconSizes } from '@/src/view/theme/tokens';

type CertificateHoursPickerModalProps = {
  visible: boolean;
  initialValue: number | null;
  onClose: () => void;
  onConfirm: (hours: number) => void;
};

type HoursWheelProps = {
  initialValue: number;
  visible: boolean;
  onChange: (hours: number) => void;
};

const MIN_HOURS = 1;
const MAX_HOURS = 100;
const ITEM_COUNT = MAX_HOURS - MIN_HOURS + 1;
const ITEM_HEIGHT = 44;
const VISIBLE_HEIGHT = ITEM_HEIGHT * 5;
const VERTICAL_PADDING = (VISIBLE_HEIGHT - ITEM_HEIGHT) / 2;
const WHEEL_CYCLES = 5;
const CENTER_CYCLE = Math.floor(WHEEL_CYCLES / 2);

const webScrollSnapStyle = Platform.OS === 'web'
  ? ({ scrollSnapType: 'y mandatory' } as unknown as ViewStyle)
  : undefined;
const webScrollSnapItemStyle = Platform.OS === 'web'
  ? ({ scrollSnapAlign: 'center' } as unknown as ViewStyle)
  : undefined;

function normalizeHours(value: number) {
  if (!Number.isFinite(value)) return MIN_HOURS;
  return Math.min(MAX_HOURS, Math.max(MIN_HOURS, Math.round(value)));
}

function HoursWheel({ initialValue, visible, onChange }: HoursWheelProps) {
  const scrollRef = useRef<ScrollView>(null);
  const lastReportedValue = useRef(initialValue);
  const [highlightedValue, setHighlightedValue] = useState(initialValue);

  useEffect(() => {
    if (!visible) return;

    const safeValue = normalizeHours(initialValue);
    const index = safeValue - MIN_HOURS;
    lastReportedValue.current = safeValue;
    setHighlightedValue(safeValue);

    const frame = requestAnimationFrame(() => {
      scrollRef.current?.scrollTo({
        y: (CENTER_CYCLE * ITEM_COUNT + index) * ITEM_HEIGHT,
        animated: false,
      });
    });

    return () => cancelAnimationFrame(frame);
  }, [initialValue, visible]);

  const reportValue = useCallback((index: number) => {
    const safeIndex = Math.min(ITEM_COUNT - 1, Math.max(0, index));
    const nextValue = safeIndex + MIN_HOURS;
    setHighlightedValue((current) => current === nextValue ? current : nextValue);

    if (lastReportedValue.current !== nextValue) {
      lastReportedValue.current = nextValue;
      onChange(nextValue);
    }
  }, [onChange]);

  const getAbsoluteIndex = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const offset = Math.max(0, event.nativeEvent.contentOffset.y);
    return Math.max(0, Math.min(ITEM_COUNT * WHEEL_CYCLES - 1,
      Math.round(offset / ITEM_HEIGHT)));
  }, []);

  const handleScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    reportValue(getAbsoluteIndex(event) % ITEM_COUNT);
  }, [getAbsoluteIndex, reportValue]);

  const recenterWheel = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const absoluteIndex = getAbsoluteIndex(event);
    const currentCycle = Math.floor(absoluteIndex / ITEM_COUNT);
    reportValue(absoluteIndex % ITEM_COUNT);

    if (currentCycle !== CENTER_CYCLE) {
      scrollRef.current?.scrollTo({
        y: (CENTER_CYCLE * ITEM_COUNT + (absoluteIndex % ITEM_COUNT)) * ITEM_HEIGHT,
        animated: false,
      });
    }
  }, [getAbsoluteIndex, reportValue]);

  const handleScrollEndDrag = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const currentCycle = Math.floor(getAbsoluteIndex(event) / ITEM_COUNT);
    if (currentCycle === 0 || currentCycle === WHEEL_CYCLES - 1) {
      recenterWheel(event);
    }
  }, [getAbsoluteIndex, recenterWheel]);

  const selectItem = useCallback((absoluteIndex: number) => {
    reportValue(absoluteIndex % ITEM_COUNT);
    scrollRef.current?.scrollTo({ y: absoluteIndex * ITEM_HEIGHT, animated: true });
  }, [reportValue]);

  return (
    <View style={styles.wheelColumn}>
      <Text style={styles.wheelLabel}>HORAS</Text>
      <View style={styles.wheelViewport}>
        <ScrollView
          ref={scrollRef}
          bounces={false}
          decelerationRate="fast"
          nestedScrollEnabled
          onScroll={handleScroll}
          onMomentumScrollEnd={recenterWheel}
          onScrollEndDrag={handleScrollEndDrag}
          scrollEventThrottle={16}
          showsVerticalScrollIndicator={false}
          snapToAlignment="start"
          snapToInterval={ITEM_HEIGHT}
          style={[styles.wheelScroll, webScrollSnapStyle]}
          contentContainerStyle={styles.wheelContent}>
          {Array.from({ length: ITEM_COUNT * WHEEL_CYCLES }, (_, absoluteIndex) => {
            const value = (absoluteIndex % ITEM_COUNT) + MIN_HOURS;
            const isSelected = value === highlightedValue;
            const directDistance = Math.abs(value - highlightedValue);
            const distance = Math.min(directDistance, ITEM_COUNT - directDistance);

            return (
              <Pressable
                key={absoluteIndex}
                accessibilityRole="button"
                accessibilityLabel={`${value} ${value === 1 ? 'hora' : 'horas'}`}
                onPress={() => selectItem(absoluteIndex)}
                style={[styles.wheelItem, webScrollSnapItemStyle]}>
                <Text
                  style={[
                    styles.wheelItemText,
                    isSelected ? styles.wheelItemTextSelected : null,
                    distance === 1 ? styles.wheelItemTextNear : null,
                    distance > 1 ? styles.wheelItemTextFar : null,
                  ]}>
                  {value}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
        <View style={[styles.wheelSelectionHighlight, { pointerEvents: 'none' }]} />
      </View>
    </View>
  );
}

export function CertificateHoursPickerModal({
  visible,
  initialValue,
  onClose,
  onConfirm,
}: CertificateHoursPickerModalProps) {
  const [hours, setHours] = useState(normalizeHours(initialValue ?? 1));

  useEffect(() => {
    if (!visible) return;
    setHours(normalizeHours(initialValue ?? 1));
  }, [initialValue, visible]);

  return (
    <Modal animationType="fade" transparent visible={visible} onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.card}>
          <View style={styles.header}>
            <Text style={styles.title}>Carga horária</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Fechar seletor de carga horária"
              hitSlop={10}
              onPress={onClose}
              style={styles.closeButton}>
              <MaterialIcons name="close" size={iconSizes.lg} color={colors.text.secondary} />
            </Pressable>
          </View>

          <Text style={styles.description}>Deslize para escolher a quantidade de horas.</Text>

          <HoursWheel
            initialValue={normalizeHours(initialValue ?? 1)}
            onChange={setHours}
            visible={visible}
          />

          <Text accessibilityLiveRegion="polite" style={styles.selectedHours}>
            {hours} {hours === 1 ? 'hora' : 'horas'}
          </Text>

          <View style={styles.actions}>
            <Pressable accessibilityRole="button" onPress={onClose} style={styles.cancelButton}>
              <Text style={styles.cancelText}>Cancelar</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => onConfirm(hours)}
              style={styles.confirmButton}>
              <Text style={styles.confirmText}>Confirmar</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    alignItems: 'center',
    backgroundColor: 'rgba(17, 17, 17, 0.48)',
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 16,
    paddingVertical: 20,
  },
  card: {
    backgroundColor: colors.neutral.white,
    borderRadius: 16,
    maxHeight: '90%',
    maxWidth: 380,
    padding: 18,
    width: '100%',
  },
  header: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  title: { color: colors.text.heading, fontSize: 18, fontWeight: '800' },
  closeButton: { alignItems: 'center', height: 32, justifyContent: 'center', width: 32 },
  description: { color: colors.text.secondary, fontSize: 12, lineHeight: 18, marginTop: 5 },
  wheelColumn: { alignItems: 'center', flex: 1, marginTop: 18, minWidth: 112 },
  wheelLabel: { color: colors.text.muted, fontSize: 10, fontWeight: '800', letterSpacing: 0.8, marginBottom: 8 },
  wheelViewport: { height: VISIBLE_HEIGHT, maxWidth: 130, overflow: 'hidden', position: 'relative', width: '100%' },
  wheelScroll: { flex: 1, width: '100%' },
  wheelContent: { paddingVertical: VERTICAL_PADDING },
  wheelItem: { alignItems: 'center', height: ITEM_HEIGHT, justifyContent: 'center' },
  wheelItemText: { color: colors.text.heading, fontSize: 21, fontVariant: ['tabular-nums'], fontWeight: '600' },
  wheelItemTextSelected: { color: colors.text.heading, fontSize: 25, fontWeight: '900' },
  wheelItemTextNear: { color: colors.text.secondary, opacity: 0.72 },
  wheelItemTextFar: { color: colors.text.muted, opacity: 0.32 },
  wheelSelectionHighlight: {
    backgroundColor: 'rgba(255, 204, 0, 0.09)',
    borderBottomColor: colors.brand.primary,
    borderBottomWidth: 1,
    borderRadius: 9,
    borderTopColor: colors.brand.primary,
    borderTopWidth: 1,
    height: ITEM_HEIGHT,
    left: 7,
    position: 'absolute',
    right: 7,
    top: VERTICAL_PADDING,
  },
  selectedHours: { color: colors.text.heading, fontSize: 13, fontWeight: '800', marginTop: 13, textAlign: 'center' },
  actions: { flexDirection: 'row', gap: 10, justifyContent: 'flex-end', marginTop: 20 },
  cancelButton: { alignItems: 'center', backgroundColor: colors.surface.subtle, borderRadius: 12, justifyContent: 'center', minHeight: 44, paddingHorizontal: 15 },
  cancelText: { color: colors.text.secondary, fontSize: 12, fontWeight: '800' },
  confirmButton: { alignItems: 'center', backgroundColor: colors.brand.primary, borderRadius: 12, justifyContent: 'center', minHeight: 44, paddingHorizontal: 16 },
  confirmText: { color: colors.text.primary, fontSize: 12, fontWeight: '900' },
});
