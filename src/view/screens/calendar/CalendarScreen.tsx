import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import {
  useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  Platform,
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import * as Animatable from 'react-native-animatable';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText as Text } from '@/components/ui/app-text';
import { AppToast } from '@/components/ui/app-toast';
import { EventCapacitySummary } from '@/components/ui/event-capacity-summary';
import { useAppToast } from '@/src/view/hooks/useAppToast';
import { AppButton, AppFilterChip, AppPageHeader, appLayoutStyles, appSurfaceStyles } from '@/components/ui/app-ui';
import { colors, iconSizes } from '@/src/view/theme/tokens';
import {
  getMySubscription,
  getValidAuthSession,
  isAuthSessionError,
  listEvents,
  listSubscribedEvents,
  subscribeToEvent,
  unsubscribeFromEvent,
} from '@/src/lib/api/campus';
import type { CampusEvent, UserRole } from '@/src/lib/api/schemas';
import {
  formatCampusDateTimeLabel,
  formatCampusTimeRange,
  parseCampusApiDateTime,
  getCampusDateKey,
} from '@/src/lib/datetime/campusTime';

const AnimatedText = Animatable.createAnimatableComponent(Text);

const PRIMARY_COLOR = colors.brand.primary;
const EVENT_STATUS_COLORS = {
  available: colors.status.success,
  full: colors.status.danger,
  ended: colors.text.muted,
} as const;
const weekDays = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];

type EventFilter = 'all' | 'subscribed' | 'mine';

export default function CalendarScreen() {
  const router = useRouter();
  const { showToast, toast } = useAppToast();
  const { newEventDate } = useLocalSearchParams<{ newEventDate?: string }>();
  const { width } = useWindowDimensions();
  const [events, setEvents] = useState<CampusEvent[]>([]);
  const [role, setRole] = useState<UserRole | null>(null);
  const [currentUserId, setCurrentUserId] = useState<number | null>(null);
  const [filter, setFilter] = useState<EventFilter>('all');
  const [monthDate, setMonthDate] = useState(() => startOfMonth(new Date()));
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [enrolledEventIds, setEnrolledEventIds] = useState<Set<number>>(new Set());
  const [subscriptionCheckIns, setSubscriptionCheckIns] = useState<
    Record<number, string | null | undefined>
  >({});
  const [isLoadingPresence, setIsLoadingPresence] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const compactMode = width < 360;
  const canManageEvents = role === 'professor' || role === 'admin';
  const monthDays = useMemo(() => getVisibleMonthDays(monthDate), [monthDate]);
  const visibleEvents = useMemo(() => (
    filter === 'all'
      ? events
      : filter === 'subscribed'
        ? events.filter((event) => enrolledEventIds.has(event.id))
        : events.filter((event) => currentUserId !== null && event.user_id === currentUserId)
  ), [currentUserId, enrolledEventIds, events, filter]);
  const filteredEventsByDay = useMemo(() => groupEventsByDay(visibleEvents), [visibleEvents]);
  const selectedDayEvents = useMemo(() => {
    if (!selectedDate) {
      return [];
    }

    return filteredEventsByDay.get(getCampusDateKey(selectedDate)) ?? [];
  }, [filteredEventsByDay, selectedDate]);
  const timelineEvents = useMemo(() => (filter === 'all' ? [] : visibleEvents), [filter, visibleEvents]);
  const timelineSections = useMemo(() => {
    const now = Date.now();
    const upcoming = timelineEvents
      .filter((event) => !isEventConcluded(event, now))
      .sort((left, right) => new Date(left.event_datetime).getTime() - new Date(right.event_datetime).getTime());
    const completed = timelineEvents
      .filter((event) => isEventConcluded(event, now))
      .sort((left, right) => new Date(right.event_end_datetime).getTime() - new Date(left.event_end_datetime).getTime());

    return { upcoming, completed };
  }, [timelineEvents]);

  const loadEvents = useCallback(
    async (options?: { refreshing?: boolean }) => {
      if (options?.refreshing) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }
      setError(null);

      try {
        const session = await getValidAuthSession();
        setRole(session.payload.role);
        setCurrentUserId(Number(session.payload.sub));

        const [apiEvents, subscribedEvents] = await Promise.all([
          listEvents(),
          listSubscribedEvents(),
        ]);
        const sortedEvents = [...apiEvents].sort(
          (left, right) =>
            new Date(left.event_datetime).getTime() - new Date(right.event_datetime).getTime(),
        );
        const initialEvent = sortedEvents.find((event) => !isEventConcluded(event));
        const initialDate = initialEvent ? new Date(initialEvent.event_datetime) : new Date();

        setEvents(sortedEvents);
        setEnrolledEventIds(new Set(subscribedEvents.map((event) => event.id)));
        // checked_in_at e consultado sob demanda, apenas quando Inscritos e aberto.
        setSubscriptionCheckIns({});
        setMonthDate(startOfMonth(initialDate));
        setSelectedDate((currentSelectedDate) => currentSelectedDate ?? initialDate);
      } catch (calendarError) {
        if (isAuthSessionError(calendarError)) {
          router.replace('/login' as never);
          return;
        }

        setEvents([]);
        setRole(null);
        setCurrentUserId(null);
        setError(
          calendarError instanceof Error
            ? calendarError.message
            : 'Não foi possível carregar os eventos.',
        );
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [router],
  );

  useFocusEffect(
    useCallback(() => {
      void loadEvents();
    }, [loadEvents]),
  );

  useEffect(() => {
    if (filter !== 'subscribed') return;

    const pendingEvents = timelineEvents.filter(
      (event) =>
        event.attendance_mode !== 'none' &&
        !Object.prototype.hasOwnProperty.call(subscriptionCheckIns, event.id),
    );
    if (pendingEvents.length === 0) return;

    let isActive = true;
    setIsLoadingPresence(true);

    async function loadPresenceStatus() {
      try {
        const results = await Promise.all(
          pendingEvents.map(async (event) => {
            try {
              const subscription = await getMySubscription(event.id);
              return { eventId: event.id, checkedInAt: subscription.checked_in_at ?? null };
            } catch (subscriptionError) {
              if (isAuthSessionError(subscriptionError)) throw subscriptionError;
              return { eventId: event.id, checkedInAt: undefined };
            }
          }),
        );

        if (!isActive) return;
        setSubscriptionCheckIns((current) => {
          const next = { ...current };
          results.forEach((result) => {
            next[result.eventId] = result.checkedInAt;
          });
          return next;
        });
      } catch (presenceError) {
        if (isActive && isAuthSessionError(presenceError)) {
          router.replace('/login' as never);
        }
      } finally {
        if (isActive) setIsLoadingPresence(false);
      }
    }

    void loadPresenceStatus();
    return () => {
      isActive = false;
    };
  }, [filter, router, subscriptionCheckIns, timelineEvents]);

  useEffect(() => {
    if (typeof newEventDate !== 'string') return;

    const createdDate = new Date(newEventDate);
    if (Number.isNaN(createdDate.getTime())) return;

    setMonthDate(startOfMonth(createdDate));
    setSelectedDate(createdDate);
    setFilter('all');
  }, [newEventDate]);

  function goToPreviousMonth() {
    setMonthDate((current) => startOfMonth(new Date(current.getFullYear(), current.getMonth() - 1, 1)));
    setSelectedDate(null);
  }

  function goToNextMonth() {
    setMonthDate((current) => startOfMonth(new Date(current.getFullYear(), current.getMonth() + 1, 1)));
    setSelectedDate(null);
  }

  const toggleEnrollment = useCallback(
    async (eventId: number) => {
      const wasEnrolled = enrolledEventIds.has(eventId);
      const targetEvent = events.find((event) => event.id === eventId);
      if (!wasEnrolled && targetEvent && isEventConcluded(targetEvent)) {
        showToast({
          message: 'As inscrições para este evento já foram encerradas.',
          type: 'warning',
        });
        return;
      }

      setEnrolledEventIds((current) => toggleId(current, eventId, !wasEnrolled));
      setEvents((current) => adjustEventCounts(current, eventId, wasEnrolled ? -1 : 1));

      try {
        if (wasEnrolled) {
          await unsubscribeFromEvent(eventId);
          setSubscriptionCheckIns((current) => {
            const next = { ...current };
            delete next[eventId];
            return next;
          });
        } else {
          const subscription = await subscribeToEvent(eventId);
          setSubscriptionCheckIns((current) => ({
            ...current,
            [eventId]: subscription.checked_in_at ?? null,
          }));
        }
      } catch (enrollError) {
        if (isAuthSessionError(enrollError)) {
          router.replace('/login' as never);
          return;
        }

        // Rollback both the subscription state and the calendar capacity marker.
        setEnrolledEventIds((current) => toggleId(current, eventId, wasEnrolled));
        setEvents((current) => adjustEventCounts(current, eventId, wasEnrolled ? 1 : -1));
        showToast({
          message: enrollError instanceof Error
            ? enrollError.message
            : 'Não foi possível atualizar sua inscrição.',
          type: 'error',
        });
      }
    },
    [enrolledEventIds, events, router, showToast],
  );

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={[styles.content, compactMode ? styles.contentCompact : null]}
        refreshControl={
          <RefreshControl
            colors={[PRIMARY_COLOR]}
            onRefresh={() => void loadEvents({ refreshing: true })}
            refreshing={isRefreshing}
            tintColor={PRIMARY_COLOR}
          />
        }
        showsVerticalScrollIndicator={false}>
        <Animatable.View animation="fadeInDown" duration={360} useNativeDriver={Platform.OS !== 'web'}>
          <AppPageHeader title="Calendário de Eventos" />
        </Animatable.View>

        {filter === 'all' ? (
          <Animatable.View
            animation="fadeInLeft"
            delay={80}
            duration={360}
            style={styles.monthRow}
            useNativeDriver={Platform.OS !== 'web'}>
            <Text style={styles.monthTitle}>{formatMonthTitle(monthDate)}</Text>
            <View style={styles.monthActions}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Mês anterior"
                hitSlop={12}
                onPress={goToPreviousMonth}
                style={styles.monthButton}>
                <MaterialIcons name="chevron-left" size={iconSizes.lg} color="#505761" />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Próximo mês"
                hitSlop={12}
                onPress={goToNextMonth}
                style={styles.monthButton}>
                <MaterialIcons name="chevron-right" size={iconSizes.lg} color="#505761" />
              </Pressable>
            </View>
          </Animatable.View>
        ) : null}

        <Animatable.View
          animation="fadeIn"
          delay={140}
          duration={360}
          style={styles.filters}
          useNativeDriver={Platform.OS !== 'web'}>
          <AppFilterChip label="Todos" selected={filter === 'all'} onPress={() => setFilter('all')} />
          <AppFilterChip label="Inscritos" selected={filter === 'subscribed'} onPress={() => setFilter('subscribed')} />
          {canManageEvents ? (
            <AppFilterChip label="Meus eventos" selected={filter === 'mine'} onPress={() => setFilter('mine')} />
          ) : null}
        </Animatable.View>

        {isLoading ? (
          <Animatable.View
            animation="pulse"
            iterationCount="infinite"
            style={styles.loadingRow}
            useNativeDriver={Platform.OS !== 'web'}>
            <ActivityIndicator color={colors.text.primary} />
            <Text style={styles.loadingText}>Atualizando eventos...</Text>
          </Animatable.View>
        ) : null}

        {error ? (
          <AnimatedText animation="fadeIn" duration={320} style={styles.errorText} useNativeDriver={Platform.OS !== 'web'}>
            {error}
          </AnimatedText>
        ) : null}

        {filter === 'all' ? (
          <>
            <Animatable.View
              animation="fadeInUp"
              delay={180}
              duration={420}
              style={styles.calendarCard}
              useNativeDriver={Platform.OS !== 'web'}>
              <View style={styles.weekRow}>
                {weekDays.map((day, index) => (
                  <Text key={`${day}-${index}`} style={styles.weekDay}>
                    {day}
                  </Text>
                ))}
              </View>

              <View style={styles.daysGrid}>
                {monthDays.map((calendarDay) => {
                  if (!calendarDay.day) {
                    return <View key={calendarDay.key} style={styles.dayCell} />;
                  }

                  const dayDate = new Date(
                    monthDate.getFullYear(),
                    monthDate.getMonth(),
                    calendarDay.day,
                  );
                  const dateKey = getCampusDateKey(dayDate);
                  const dayEvents = filteredEventsByDay.get(dateKey) ?? [];
                  const isSelected = selectedDate
                    ? getCampusDateKey(selectedDate) === dateKey
                    : false;

                  return (
                    <View key={calendarDay.key} style={styles.dayCell}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Selecionar dia ${calendarDay.day}, ${dayEvents.length} eventos`}
                        accessibilityState={{ selected: isSelected }}
                        onPress={() => setSelectedDate(dayDate)}
                        style={[styles.dayCircle, isSelected ? styles.dayCircleActive : null]}>
                        <Text style={[styles.dayText, isSelected ? styles.dayTextActive : null]}>
                          {calendarDay.day}
                        </Text>
                      </Pressable>
                      {dayEvents.length > 0 ? (
                        <View style={styles.eventDots} accessibilityLabel={`${dayEvents.length} eventos`}>
                          {dayEvents.map((event) => (
                            <View
                              key={event.id}
                              style={[styles.eventDot, { backgroundColor: getEventIndicatorColor(event) }]}
                            />
                          ))}
                        </View>
                      ) : null}
                    </View>
                  );
                })}
              </View>
            </Animatable.View>

            <View style={styles.calendarLegend}>
              <LegendItem color={EVENT_STATUS_COLORS.available} label="Com vagas" />
              <LegendItem color={EVENT_STATUS_COLORS.full} label="Lotado" />
              <LegendItem color={EVENT_STATUS_COLORS.ended} label="Encerrado" />
            </View>
          </>
        ) : null}

        {canManageEvents && filter !== 'subscribed' ? (
          <AppButton
            accessibilityLabel="Cadastrar evento"
            label="Cadastrar evento"
            variant="primary"
            size="md"
            fullWidth
            icon={<MaterialIcons name="add-circle-outline" size={iconSizes.md} color={colors.text.primary} />}
            onPress={() => router.push('/novo-evento' as never)}
            style={styles.createEventButton}
          />
        ) : null}

        {filter === 'all' ? (
          <>
            <AnimatedText
              animation="fadeIn"
              delay={260}
              duration={360}
              style={styles.dayTitle}
              useNativeDriver={Platform.OS !== 'web'}>
              {selectedDate ? formatSelectedDayTitle(selectedDate) : 'Selecione um dia'}
            </AnimatedText>

            <View style={styles.eventList}>
              {selectedDayEvents.map((event, index) => (
                <AgendaCard
                  enrolled={enrolledEventIds.has(event.id)}
                  event={event}
                  index={index}
                  key={event.id}
                  onToggleEnrollment={() => void toggleEnrollment(event.id)}
                  onEdit={
                    canManageEvents && currentUserId !== null && event.user_id === currentUserId
                      ? () => router.push({ pathname: '/novo-evento', params: { eventId: String(event.id) } } as never)
                      : undefined
                  }
                  onAttendance={
                    role === 'admin' ||
                    (canManageEvents && currentUserId !== null && event.user_id === currentUserId)
                      ? () => router.push({ pathname: '/presenca', params: { eventId: String(event.id) } } as never)
                      : undefined
                  }
                  onDetails={
                    role === 'student'
                      ? () => router.push({ pathname: '/evento-detalhe', params: { eventId: String(event.id) } } as never)
                      : undefined
                  }
                />
              ))}

              {!isLoading && selectedDate && selectedDayEvents.length === 0 ? (
                <AnimatedText
                  animation="fadeIn"
                  duration={320}
                  style={styles.emptyText}
                  useNativeDriver={Platform.OS !== 'web'}>
                  Nenhum evento para este dia.
                </AnimatedText>
              ) : null}
            </View>
          </>
        ) : (
          <View style={styles.timelineContainer}>
            <TimelineSectionHeader title="Próximos eventos" count={timelineSections.upcoming.length} />
            {timelineSections.upcoming.length > 0 ? (
              <View style={styles.timelineList}>
                {timelineSections.upcoming.map((event, index) => (
                  <TimelineItem key={event.id} event={event} isLast={index === timelineSections.upcoming.length - 1}>
                    <AgendaCard
                      enrolled={filter === 'subscribed'}
                      event={event}
                      index={index}
                      statusLabel={filter === 'mine' ? 'Responsável' : 'Inscrito'}
                      presenceLabel={filter === 'subscribed' ? getPresenceLabel(event, subscriptionCheckIns, isLoadingPresence) : undefined}
                      presenceTone={filter === 'subscribed' ? getPresenceTone(event, subscriptionCheckIns) : undefined}
                      onToggleEnrollment={
                        filter === 'subscribed'
                          ? () => void toggleEnrollment(event.id)
                          : undefined
                      }
                      onEdit={
                        filter === 'mine' && canManageEvents
                          ? () => router.push({ pathname: '/novo-evento', params: { eventId: String(event.id) } } as never)
                          : undefined
                      }
                      onAttendance={
                        filter === 'mine' && canManageEvents
                          ? () => router.push({ pathname: '/presenca', params: { eventId: String(event.id) } } as never)
                          : undefined
                      }
                      onDetails={
                        filter === 'subscribed' && role === 'student'
                          ? () => router.push({ pathname: '/evento-detalhe', params: { eventId: String(event.id) } } as never)
                          : undefined
                      }
                    />
                  </TimelineItem>
                ))}
              </View>
            ) : !isLoading ? (
              <Text style={styles.timelineEmpty}>Nenhum próximo evento.</Text>
            ) : null}

            <TimelineSectionHeader title="Eventos concluídos" count={timelineSections.completed.length} />
            {timelineSections.completed.length > 0 ? (
              <View style={styles.timelineList}>
                {timelineSections.completed.map((event, index) => (
                  <TimelineItem key={event.id} event={event} isLast={index === timelineSections.completed.length - 1} completed>
                    <AgendaCard
                      enrolled={filter === 'subscribed'}
                      event={event}
                      index={index}
                      statusLabel={filter === 'mine' ? 'Responsável' : 'Inscrito'}
                      presenceLabel={filter === 'subscribed' ? getPresenceLabel(event, subscriptionCheckIns, isLoadingPresence) : undefined}
                      presenceTone={filter === 'subscribed' ? getPresenceTone(event, subscriptionCheckIns) : undefined}
                      onEdit={
                        filter === 'mine' && canManageEvents
                          ? () => router.push({ pathname: '/novo-evento', params: { eventId: String(event.id) } } as never)
                          : undefined
                      }
                      onAttendance={
                        filter === 'mine' && canManageEvents
                          ? () => router.push({ pathname: '/presenca', params: { eventId: String(event.id) } } as never)
                          : undefined
                      }
                      onDetails={
                        filter === 'subscribed' && role === 'student'
                          ? () => router.push({ pathname: '/evento-detalhe', params: { eventId: String(event.id) } } as never)
                          : undefined
                      }
                    />
                  </TimelineItem>
                ))}
              </View>
            ) : !isLoading ? (
              <Text style={styles.timelineEmpty}>Nenhum evento concluído.</Text>
            ) : null}
          </View>
        )}
      </ScrollView>
      <AppToast visible={Boolean(toast)} message={toast?.message ?? ''} type={toast?.type} />
    </SafeAreaView>
  );
}

function AgendaCard({
  enrolled,
  event,
  index,
  onToggleEnrollment,
  onEdit,
  onAttendance,
  onDetails,
  statusLabel,
  presenceLabel,
  presenceTone = 'neutral',
}: {
  enrolled: boolean;
  event: CampusEvent;
  index: number;
  onToggleEnrollment?: () => void;
  onEdit?: () => void;
  onAttendance?: () => void;
  onDetails?: () => void;
  statusLabel?: string;
  presenceLabel?: string;
  presenceTone?: 'success' | 'warning' | 'neutral';
}) {
  const router = useRouter();

  return (
    <Animatable.View
      animation="fadeInUp"
      delay={320 + index * 90}
      duration={420}
      style={styles.agendaCard}
      useNativeDriver={Platform.OS !== 'web'}>
      <View style={styles.agendaAccent} />
      <View style={styles.agendaContent}>
        <View style={styles.agendaTop}>
          <Text numberOfLines={2} style={styles.agendaTitle}>
            {event.name}
          </Text>
          <View style={styles.agendaActions}>
            {onEdit ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Editar evento ${event.name}`}
                onPress={onEdit}
                style={styles.editEventButton}>
                <MaterialIcons name="edit" size={iconSizes.sm} color="#555B64" />
              </Pressable>
            ) : null}
            {onToggleEnrollment && (enrolled || !isEventConcluded(event)) ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={enrolled ? 'Cancelar inscrição' : 'Inscrever-se no evento'}
                onPress={onToggleEnrollment}
                style={[styles.statusPill, enrolled ? styles.statusPillEnrolled : null]}>
                <Text style={[styles.statusText, enrolled ? styles.statusTextEnrolled : null]}>
                  {enrolled ? 'Inscrito' : 'Inscrever-se'}
                </Text>
              </Pressable>
            ) : statusLabel ? (
              <View style={[styles.statusPill, enrolled ? styles.statusPillEnrolled : null]}>
                <Text style={[styles.statusText, enrolled ? styles.statusTextEnrolled : null]}>
                  {statusLabel}
                </Text>
              </View>
            ) : null}
          </View>
        </View>

        <View style={styles.agendaMeta}>
          <View style={styles.metaItem}>
            <MaterialIcons name="schedule" size={iconSizes.xs} color={colors.text.secondary} />
            <Text style={styles.agendaMetaText}>{formatCampusTimeRange(event.event_datetime, event.event_end_datetime)}</Text>
          </View>
          <View style={styles.metaItem}>
            <MaterialIcons name="place" size={iconSizes.xs} color={colors.text.secondary} />
            <Text numberOfLines={1} style={styles.agendaMetaText}>
              {event.event_location}
            </Text>
          </View>
        </View>
        <EventCapacitySummary event={event} />
        {presenceLabel ? (
          <View
            style={[
              styles.presenceStatus,
              presenceTone === 'success'
                ? styles.presenceStatus_success
                : presenceTone === 'warning'
                  ? styles.presenceStatus_warning
                  : styles.presenceStatus_neutral,
            ]}>
            <MaterialIcons
              name={presenceTone === 'success' ? 'check-circle' : presenceTone === 'warning' ? 'schedule' : 'info-outline'}
              size={iconSizes.xs}
              color={presenceTone === 'success' ? colors.status.success : presenceTone === 'warning' ? colors.status.warning : colors.text.secondary}
            />
            <Text
              style={[
                styles.presenceStatusText,
                presenceTone === 'success'
                  ? styles.presenceStatusText_success
                  : presenceTone === 'warning'
                    ? styles.presenceStatusText_warning
                    : styles.presenceStatusText_neutral,
              ]}>
              {presenceLabel}
            </Text>
          </View>
        ) : null}
        {onDetails || onAttendance || (enrolled && event.attendance_mode !== 'none') ? (
          <View style={styles.agendaFooterActions}>
            {onDetails ? (
              <AppButton
                label="Detalhes"
                variant="outline"
                size="sm"
                equalWidth
                icon={<MaterialIcons name="arrow-forward" size={iconSizes.sm} color={colors.text.heading} />}
                onPress={onDetails}
                style={styles.agendaFooterButton}
              />
            ) : null}
            {onAttendance ? (
              <AppButton
                label="Gerenciar presença"
                variant="outline"
                size="sm"
                equalWidth
                icon={<MaterialIcons name="how-to-reg" size={iconSizes.sm} color={colors.text.heading} />}
                onPress={onAttendance}
                style={styles.agendaFooterButton}
              />
            ) : null}
            {enrolled && event.attendance_mode !== 'none' && !isEventConcluded(event) ? (
              <AppButton
                label="Confirmar presença"
                variant="primary"
                size="sm"
                equalWidth
                icon={<MaterialIcons name="qr-code-scanner" size={iconSizes.sm} color={colors.text.primary} />}
                onPress={() => router.push({ pathname: '/meu-ingresso', params: { eventId: String(event.id) } } as never)}
                style={styles.agendaFooterButton}
              />
            ) : null}
          </View>
        ) : null}
      </View>
    </Animatable.View>
  );
}

function toggleId(current: Set<number>, eventId: number, shouldContain: boolean) {
  const next = new Set(current);

  if (shouldContain) {
    next.add(eventId);
  } else {
    next.delete(eventId);
  }

  return next;
}

function startOfMonth(value: Date) {
  return new Date(value.getFullYear(), value.getMonth(), 1);
}

function getVisibleMonthDays(monthDate: Date) {
  const daysInMonth = new Date(monthDate.getFullYear(), monthDate.getMonth() + 1, 0).getDate();
  const firstWeekDay = new Date(monthDate.getFullYear(), monthDate.getMonth(), 1).getDay();
  const totalCalendarCells = Math.ceil((firstWeekDay + daysInMonth) / 7) * 7;

  return Array.from({ length: totalCalendarCells }, (_, index) => {
    const day = index - firstWeekDay + 1;

    if (day < 1 || day > daysInMonth) {
      return { key: `empty-${monthDate.getFullYear()}-${monthDate.getMonth()}-${index}`, day: null };
    }

    return { key: `day-${monthDate.getFullYear()}-${monthDate.getMonth()}-${day}`, day };
  });
}

function groupEventsByDay(events: CampusEvent[]) {
  return events.reduce((groupedEvents, event) => {
    const dateKey = getCampusDateKey(event.event_datetime);
    const currentEvents = groupedEvents.get(dateKey) ?? [];
    groupedEvents.set(dateKey, [...currentEvents, event]);
    return groupedEvents;
  }, new Map<string, CampusEvent[]>());
}

function formatMonthTitle(value: Date) {
  return new Intl.DateTimeFormat('pt-BR', {
    month: 'long',
    year: 'numeric',
  })
    .format(value)
    .replace(/^[\p{L}]/u, (letter) => letter.toUpperCase());
}

function formatSelectedDayTitle(value: Date) {
  return new Intl.DateTimeFormat('pt-BR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
    .format(value)
    .replace(/^[\p{L}]/u, (letter) => letter.toUpperCase());
}

function isEventConcluded(event: CampusEvent, now = Date.now()) {
  return new Date(event.event_end_datetime).getTime() <= now;
}

function getEventIndicatorColor(event: CampusEvent) {
  // O encerramento tem prioridade sobre a lotacao, conforme a regra definida.
  if (isEventConcluded(event)) return EVENT_STATUS_COLORS.ended;
  if (event.is_full === true || event.available_spots === 0) return EVENT_STATUS_COLORS.full;
  return EVENT_STATUS_COLORS.available;
}

function getPresenceLabel(
  event: CampusEvent,
  checkIns: Record<number, string | null | undefined>,
  isLoadingPresence: boolean,
) {
  if (event.attendance_mode === 'none') {
    return isEventConcluded(event)
      ? 'Presença contabilizada automaticamente'
      : 'Sem confirmação manual de presença';
  }

  if (!Object.prototype.hasOwnProperty.call(checkIns, event.id)) {
    return isLoadingPresence ? 'Verificando presença...' : 'Presença indisponível';
  }

  const checkedInAt = checkIns[event.id];
  if (checkedInAt === undefined) return 'Presença indisponível';
  if (checkedInAt) {
    return `Presença confirmada em ${formatCampusDateTimeLabel(parseCampusApiDateTime(checkedInAt))}`;
  }

  return isEventConcluded(event) ? 'Presença não confirmada' : 'Presença pendente';
}

function getPresenceTone(
  event: CampusEvent,
  checkIns: Record<number, string | null | undefined>,
): 'success' | 'warning' | 'neutral' {
  if (event.attendance_mode === 'none') return isEventConcluded(event) ? 'success' : 'neutral';
  if (!Object.prototype.hasOwnProperty.call(checkIns, event.id) || checkIns[event.id] === undefined) return 'neutral';
  if (checkIns[event.id]) return 'success';
  return 'warning';
}

function adjustEventCounts(events: CampusEvent[], eventId: number, difference: number) {
  return events.map((event) => {
    if (event.id !== eventId) return event;

    const subscribersCount = Math.max(0, (event.subscribers_count ?? 0) + difference);
    const availableSpots = event.max_participants == null
      ? null
      : Math.max(event.max_participants - subscribersCount, 0);

    return {
      ...event,
      subscribers_count: subscribersCount,
      available_spots: availableSpots,
      is_full: availableSpots === 0,
    };
  });
}

function LegendItem({ color, label }: { color: string; label: string }) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.legendDot, { backgroundColor: color }]} />
      <Text style={styles.legendText}>{label}</Text>
    </View>
  );
}

function TimelineSectionHeader({ title, count }: { title: string; count: number }) {
  return (
    <View style={styles.timelineSectionHeader}>
      <Text style={styles.timelineSectionTitle}>{title}</Text>
      <View style={styles.timelineCount}>
        <Text style={styles.timelineCountText}>{count}</Text>
      </View>
    </View>
  );
}

function TimelineItem({
  children,
  event,
  isLast,
  completed = false,
}: {
  children: ReactNode;
  event: CampusEvent;
  isLast: boolean;
  completed?: boolean;
}) {
  return (
    <View style={styles.timelineItem}>
      <View style={styles.timelineRail}>
        <View style={[styles.timelineNode, completed ? styles.timelineNodeCompleted : null]} />
        {!isLast ? <View style={styles.timelineConnector} /> : null}
      </View>
      <View style={styles.timelineItemContent}>
        <Text style={styles.timelineDate}>{formatCampusDateTimeLabel(new Date(event.event_datetime))}</Text>
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    ...appLayoutStyles.screen,
    flex: 1,
  },
  content: {
    ...appLayoutStyles.content,
    paddingBottom: 112,
    paddingHorizontal: 16,
  },
  contentCompact: {
    paddingHorizontal: 14,
  },
  monthRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  monthTitle: {
    color: colors.text.heading,
    fontSize: 18,
    fontWeight: '900',
  },
  monthActions: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
  },
  monthButton: {
    alignItems: 'center',
    height: 28,
    justifyContent: 'center',
    width: 28,
  },
  filters: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 18,
  },
  loadingRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    marginTop: 16,
  },
  loadingText: {
    color: '#6B7280',
    fontSize: 12,
    fontWeight: '800',
  },
  errorText: {
    color: colors.status.danger,
    fontSize: 12,
    fontWeight: '800',
    lineHeight: 18,
    marginTop: 16,
    textAlign: 'center',
  },
  calendarCard: {
    ...appSurfaceStyles.card,
    borderRadius: 16,
    marginTop: 18,
    paddingHorizontal: 16,
    paddingVertical: 16,
    boxShadow: '0px 6px 14px rgba(17, 17, 17, 0.03)',
  },
  weekRow: {
    flexDirection: 'row',
  },
  weekDay: {
    color: '#3E444C',
    flex: 1,
    fontSize: 11,
    fontWeight: '700',
    textAlign: 'center',
  },
  daysGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: 12,
    rowGap: 10,
  },
  dayCell: {
    alignItems: 'center',
    minHeight: 42,
    width: `${100 / 7}%`,
  },
  dayCircle: {
    alignItems: 'center',
    borderRadius: 16,
    height: 32,
    justifyContent: 'center',
    width: 32,
  },
  dayCircleActive: {
    backgroundColor: PRIMARY_COLOR,
  },
  dayText: {
    color: colors.text.heading,
    fontSize: 12,
    fontWeight: '700',
  },
  dayTextActive: {
    color: colors.neutral.white,
    fontWeight: '900',
  },
  eventDots: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    marginTop: 3,
    maxWidth: '100%',
    rowGap: 2,
    columnGap: 2,
  },
  eventDot: {
    borderRadius: 3,
    height: 5,
    width: 5,
  },
  calendarLegend: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 14,
    justifyContent: 'center',
    marginTop: 12,
  },
  legendItem: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 5,
  },
  legendDot: {
    borderRadius: 4,
    height: 7,
    width: 7,
  },
  legendText: {
    color: colors.text.secondary,
    fontSize: 11,
    fontWeight: '600',
  },
  createEventButton: {
    marginTop: 16,
  },
  dayTitle: {
    color: '#2A2E35',
    fontSize: 16,
    fontWeight: '900',
    marginTop: 26,
  },
  eventList: {
    gap: 12,
    marginTop: 14,
  },
  emptyText: {
    color: '#7A7F87',
    fontSize: 12,
    fontWeight: '800',
    paddingTop: 12,
    textAlign: 'center',
  },
  agendaCard: {
    ...appSurfaceStyles.card,
    borderRadius: 16,
    flexDirection: 'row',
    minHeight: 84,
    overflow: 'hidden',
    boxShadow: '0px 5px 14px rgba(17, 17, 17, 0.03)',
  },
  agendaAccent: {
    backgroundColor: PRIMARY_COLOR,
    width: 4,
  },
  agendaContent: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  editEventButton: {
    alignItems: 'center',
    backgroundColor: colors.surface.subtle,
    borderRadius: 14,
    height: 28,
    justifyContent: 'center',
    width: 28,
  },
  agendaTop: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: 10,
    justifyContent: 'space-between',
  },
  agendaActions: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    justifyContent: 'flex-end',
    maxWidth: '48%',
  },
  agendaTitle: {
    color: colors.text.heading,
    flex: 1,
    minWidth: 0,
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 20,
  },
  statusPill: {
    backgroundColor: '#ECEEF1',
    borderRadius: 13,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  statusPillEnrolled: {
    backgroundColor: '#FFF1B7',
  },
  statusText: {
    color: '#333333',
    fontSize: 10,
    fontWeight: '800',
  },
  statusTextEnrolled: {
    color: '#3A3100',
    textTransform: 'uppercase',
  },
  agendaMeta: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: 12,
    rowGap: 6,
    marginTop: 10,
  },
  metaItem: {
    alignItems: 'center',
    flexDirection: 'row',
    flexShrink: 1,
    gap: 3,
    maxWidth: '100%',
  },
  detailsLink: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    flexDirection: 'row',
    gap: 5,
    marginTop: 10,
  },
  detailsLinkText: {
    color: '#454B53',
    fontSize: 10,
    fontWeight: '800',
  },
  agendaMetaText: {
    color: colors.text.secondary,
    fontSize: 12,
    fontWeight: '500',
  },
  agendaFooterActions: {
    alignItems: 'stretch',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12,
  },
  agendaFooterButton: {
    flexBasis: '46%',
    minWidth: '46%',
  },
  presenceStatus: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    borderRadius: 8,
    flexDirection: 'row',
    gap: 6,
    marginTop: 9,
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  presenceStatus_success: { backgroundColor: colors.status.successSoft },
  presenceStatus_warning: { backgroundColor: colors.status.warningSoft },
  presenceStatus_neutral: { backgroundColor: colors.surface.subtle },
  presenceStatusText: { fontSize: 11, fontWeight: '700' },
  presenceStatusText_success: { color: colors.status.success },
  presenceStatusText_warning: { color: colors.status.warning },
  presenceStatusText_neutral: { color: colors.text.secondary },
  timelineContainer: {
    gap: 22,
    marginTop: 24,
  },
  timelineSectionHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 9,
    marginBottom: 14,
  },
  timelineSectionTitle: {
    color: colors.text.heading,
    fontSize: 16,
    fontWeight: '900',
  },
  timelineCount: {
    alignItems: 'center',
    backgroundColor: colors.surface.subtle,
    borderRadius: 10,
    minWidth: 22,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  timelineCountText: {
    color: colors.text.secondary,
    fontSize: 10,
    fontWeight: '800',
  },
  timelineList: {
    gap: 0,
  },
  timelineItem: {
    alignItems: 'stretch',
    flexDirection: 'row',
    gap: 10,
  },
  timelineRail: {
    alignItems: 'center',
    width: 12,
  },
  timelineNode: {
    backgroundColor: colors.brand.primary,
    borderColor: colors.brand.primary,
    borderRadius: 6,
    borderWidth: 2,
    height: 10,
    marginTop: 5,
    width: 10,
  },
  timelineNodeCompleted: {
    backgroundColor: colors.text.muted,
    borderColor: colors.text.muted,
  },
  timelineConnector: {
    backgroundColor: colors.border.default,
    flex: 1,
    marginTop: 3,
    width: 2,
  },
  timelineItemContent: {
    flex: 1,
    gap: 7,
    paddingBottom: 18,
  },
  timelineDate: {
    color: colors.text.secondary,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  timelineEmpty: {
    color: colors.text.muted,
    fontSize: 12,
    paddingBottom: 6,
  },
});
