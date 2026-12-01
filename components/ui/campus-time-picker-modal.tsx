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

type CampusTimePickerModalProps = {
  visible: boolean;
  title: string;
  initialValue: string;
  onClose: () => void;
  onConfirm: (hours: number, minutes: number) => void;
};

type TimeWheelColumnProps = {
  label: string;
  itemCount: number;
  initialIndex: number;
  visible: boolean;
  onChange: (value: number) => void;
};

const WHEEL_ITEM_HEIGHT = 44;
const WHEEL_VISIBLE_HEIGHT = WHEEL_ITEM_HEIGHT * 5;
const WHEEL_VERTICAL_PADDING = (WHEEL_VISIBLE_HEIGHT - WHEEL_ITEM_HEIGHT) / 2;
const WHEEL_CYCLES = 5;
const WHEEL_CENTER_CYCLE = Math.floor(WHEEL_CYCLES / 2);

// React Native nativo usa snapToInterval. No Web, scroll-snap mantém o mesmo
// comportamento sem depender de teclado ou de bibliotecas adicionais.
const webScrollSnapStyle = Platform.OS === 'web'
  ? ({ scrollSnapType: 'y mandatory' } as unknown as ViewStyle)
  : undefined;
const webScrollSnapItemStyle = Platform.OS === 'web'
  ? ({ scrollSnapAlign: 'center' } as unknown as ViewStyle)
  : undefined;

function TimeWheelColumn({
  label,
  itemCount,
  initialIndex,
  visible,
  onChange,
}: TimeWheelColumnProps) {
  const scrollRef = useRef<ScrollView>(null);
  const lastReportedIndex = useRef(initialIndex);
  const [highlightedIndex, setHighlightedIndex] = useState(initialIndex);

  useEffect(() => {
    if (!visible) return;

    const safeInitialIndex = Math.min(itemCount - 1, Math.max(0, initialIndex));
    lastReportedIndex.current = safeInitialIndex;
    setHighlightedIndex(safeInitialIndex);

    const frame = requestAnimationFrame(() => {
      scrollRef.current?.scrollTo({
        y: (WHEEL_CENTER_CYCLE * itemCount + safeInitialIndex) * WHEEL_ITEM_HEIGHT,
        animated: false,
      });
    });

    return () => cancelAnimationFrame(frame);
  }, [initialIndex, itemCount, visible]);

  const reportIndex = useCallback((nextIndex: number) => {
    const safeIndex = Math.min(itemCount - 1, Math.max(0, nextIndex));
    setHighlightedIndex((current) => current === safeIndex ? current : safeIndex);

    if (lastReportedIndex.current !== safeIndex) {
      lastReportedIndex.current = safeIndex;
      onChange(safeIndex);
    }
  }, [itemCount, onChange]);

  const getAbsoluteIndex = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const offset = Math.max(0, event.nativeEvent.contentOffset.y);
    return Math.max(0, Math.min(itemCount * WHEEL_CYCLES - 1,
      Math.round(offset / WHEEL_ITEM_HEIGHT)));
  }, [itemCount]);

  const handleScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    reportIndex(getAbsoluteIndex(event) % itemCount);
  }, [getAbsoluteIndex, itemCount, reportIndex]);

  // A lista contém vários ciclos. Ao terminar uma rolagem fora do ciclo central,
  // reposicionamos para o mesmo número no centro sem animação: visualmente a roda
  // nunca chega ao início ou ao fim.
  const recenterWheel = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const absoluteIndex = getAbsoluteIndex(event);
    const selectedValue = absoluteIndex % itemCount;
    const currentCycle = Math.floor(absoluteIndex / itemCount);

    reportIndex(selectedValue);

    if (currentCycle !== WHEEL_CENTER_CYCLE) {
      scrollRef.current?.scrollTo({
        y: (WHEEL_CENTER_CYCLE * itemCount + selectedValue) * WHEEL_ITEM_HEIGHT,
        animated: false,
      });
    }
  }, [getAbsoluteIndex, itemCount, reportIndex]);

  const handleScrollEndDrag = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const absoluteIndex = getAbsoluteIndex(event);
    const currentCycle = Math.floor(absoluteIndex / itemCount);
    // Fallback para rolagens lentas sem evento de momentum (especialmente Web).
    if (currentCycle === 0 || currentCycle === WHEEL_CYCLES - 1) {
      recenterWheel(event);
    }
  }, [getAbsoluteIndex, itemCount, recenterWheel]);

  const selectItem = useCallback((absoluteIndex: number) => {
    const selectedValue = absoluteIndex % itemCount;
    reportIndex(selectedValue);
    scrollRef.current?.scrollTo({
      y: absoluteIndex * WHEEL_ITEM_HEIGHT,
      animated: true,
    });
  }, [itemCount, reportIndex]);

  return (
    <View style={styles.wheelColumn}>
      <Text style={styles.wheelLabel}>{label}</Text>
      <View style={styles.wheelViewport}>
        <ScrollView
          ref={scrollRef}
          bounces={false}
          decelerationRate="fast"
          disableIntervalMomentum={false}
          nestedScrollEnabled
          onScroll={handleScroll}
          onMomentumScrollEnd={recenterWheel}
          onScrollEndDrag={handleScrollEndDrag}
          scrollEventThrottle={16}
          showsVerticalScrollIndicator={false}
          snapToAlignment="start"
          snapToInterval={WHEEL_ITEM_HEIGHT}
          style={[styles.wheelScroll, webScrollSnapStyle]}
          contentContainerStyle={styles.wheelContent}>
          {Array.from({ length: itemCount * WHEEL_CYCLES }, (_, absoluteIndex) => {
            const value = absoluteIndex % itemCount;
            const isSelected = value === highlightedIndex;
            const directDistance = Math.abs(value - highlightedIndex);
            const distance = Math.min(directDistance, itemCount - directDistance);
            const formattedValue = String(value).padStart(2, '0');

            return (
              <Pressable
                key={absoluteIndex}
                accessibilityRole="button"
                accessibilityLabel={`${label}: ${formattedValue}`}
                onPress={() => selectItem(absoluteIndex)}
                style={[styles.wheelItem, webScrollSnapItemStyle]}>
                <Text
                  style={[
                    styles.wheelItemText,
                    isSelected ? styles.wheelItemTextSelected : null,
                    distance === 1 ? styles.wheelItemTextNear : null,
                    distance > 1 ? styles.wheelItemTextFar : null,
                  ]}>
                  {formattedValue}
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

function parseTime(value: string) {
  const [rawHours = '09', rawMinutes = '00'] = value.split(':');
  const parsedHours = Number(rawHours);
  const parsedMinutes = Number(rawMinutes);

  return {
    hours: Number.isInteger(parsedHours) ? Math.min(23, Math.max(0, parsedHours)) : 9,
    minutes: Number.isInteger(parsedMinutes) ? Math.min(59, Math.max(0, parsedMinutes)) : 0,
  };
}

export function CampusTimePickerModal({
  visible,
  title,
  initialValue,
  onClose,
  onConfirm,
}: CampusTimePickerModalProps) {
  const initialTime = parseTime(initialValue);
  const [hours, setHours] = useState(initialTime.hours);
  const [minutes, setMinutes] = useState(initialTime.minutes);

  useEffect(() => {
    if (!visible) return;
    const nextTime = parseTime(initialValue);
    setHours(nextTime.hours);
    setMinutes(nextTime.minutes);
  }, [initialValue, visible]);

  return (
    <Modal animationType="fade" transparent visible={visible} onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.card}>
          <View style={styles.header}>
            <Text style={styles.title}>{title}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Fechar seletor de horário"
              hitSlop={10}
              onPress={onClose}
              style={styles.closeButton}>
              <MaterialIcons name="close" size={iconSizes.lg} color={colors.text.secondary} />
            </Pressable>
          </View>

          <Text style={styles.description}>Deslize as rodas para escolher o horário.</Text>

          <View style={styles.timeWheels}>
            <TimeWheelColumn
              initialIndex={initialTime.hours}
              itemCount={24}
              label="HORA"
              onChange={setHours}
              visible={visible}
            />
            <Text accessibilityElementsHidden style={styles.separator}>:</Text>
            <TimeWheelColumn
              initialIndex={initialTime.minutes}
              itemCount={60}
              label="MINUTO"
              onChange={setMinutes}
              visible={visible}
            />
          </View>

          <Text accessibilityLiveRegion="polite" style={styles.selectedTime}>
            {String(hours).padStart(2, '0')}:{String(minutes).padStart(2, '0')}
          </Text>

          <View style={styles.actions}>
            <Pressable accessibilityRole="button" onPress={onClose} style={styles.cancelButton}>
              <Text style={styles.cancelText}>Cancelar</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => onConfirm(hours, minutes)}
              style={styles.confirmButton}>
              <Text style={styles.confirmText}>Confirmar horário</Text>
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
  title: { color: colors.text.heading, fontSize: 17, fontWeight: '800' },
  closeButton: { alignItems: 'center', justifyContent: 'center', minHeight: 32, minWidth: 32 },
  description: { color: colors.text.secondary, fontSize: 12, marginTop: 5 },
  timeWheels: { alignItems: 'center', flexDirection: 'row', gap: 8, marginTop: 18 },
  wheelColumn: { flex: 1, minWidth: 0 },
  wheelLabel: {
    color: colors.text.secondary,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.9,
    marginBottom: 8,
    textAlign: 'center',
  },
  wheelViewport: {
    backgroundColor: colors.surface.subtle,
    borderRadius: 12,
    height: WHEEL_VISIBLE_HEIGHT,
    overflow: 'hidden',
    position: 'relative',
  },
  wheelScroll: { height: WHEEL_VISIBLE_HEIGHT, width: '100%' },
  wheelContent: { paddingVertical: WHEEL_VERTICAL_PADDING },
  wheelItem: {
    alignItems: 'center',
    height: WHEEL_ITEM_HEIGHT,
    justifyContent: 'center',
  },
  wheelItemText: { color: colors.text.secondary, fontSize: 19, fontWeight: '500', fontVariant: ['tabular-nums'] },
  wheelItemTextSelected: { color: colors.text.heading, fontSize: 25, fontWeight: '900' },
  wheelItemTextNear: { opacity: 0.72 },
  wheelItemTextFar: { opacity: 0.38 },
  wheelSelectionHighlight: {
    backgroundColor: 'rgba(255, 204, 0, 0.09)',
    borderBottomColor: colors.brand.primary,
    borderBottomWidth: 1,
    borderRadius: 9,
    borderTopColor: colors.brand.primary,
    borderTopWidth: 1,
    height: WHEEL_ITEM_HEIGHT,
    left: 7,
    position: 'absolute',
    right: 7,
    top: WHEEL_VERTICAL_PADDING,
  },
  separator: { color: colors.text.heading, fontSize: 26, fontWeight: '900', marginTop: 18 },
  selectedTime: {
    color: colors.text.heading,
    fontSize: 13,
    fontWeight: '800',
    marginTop: 13,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  actions: { flexDirection: 'row', gap: 10, justifyContent: 'flex-end', marginTop: 20 },
  cancelButton: {
    alignItems: 'center',
    backgroundColor: colors.surface.subtle,
    borderRadius: 12,
    justifyContent: 'center',
    minHeight: 44,
    paddingHorizontal: 15,
  },
  cancelText: { color: colors.text.secondary, fontSize: 12, fontWeight: '800' },
  confirmButton: {
    alignItems: 'center',
    backgroundColor: colors.brand.primary,
    borderRadius: 12,
    justifyContent: 'center',
    minHeight: 44,
    paddingHorizontal: 16,
  },
  confirmText: { color: colors.text.primary, fontSize: 12, fontWeight: '900' },
});
