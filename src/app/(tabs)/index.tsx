import { Redirect, router } from 'expo-router';
import { type SymbolViewProps } from 'expo-symbols';
import { useEffect, useState, type ComponentProps } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AlignmentCard } from '@/components/alignment-card';
import { Card } from '@/components/card';
import { CrisisActions } from '@/components/crisis-actions';
import { Hypnogram } from '@/components/hypnogram';
import { InterpretationPanel } from '@/components/interpretation-panel';
import { IconCircle } from '@/components/icon-circle';
import { MetricTile } from '@/components/metric-tile';
import { PrimaryButton } from '@/components/primary-button';
import { RecommendationCard } from '@/components/recommendation-card';
import { RingChart } from '@/components/ring-chart';
import { Screen } from '@/components/screen';
import { SourceBadge } from '@/components/source-badge';
import { ThemedText } from '@/components/themed-text';
import { hasSeenTour, TourTarget, useTour } from '@/components/tour/tour-context';
import { VitalTrend } from '@/components/vital-trend';
import { FontFamily, Palette, Spacing } from '@/constants/theme';
import { alignMorningCheckIn, lastNightExercise } from '@/data/alignment';
import { type WatchNight } from '@/data/history';
import { interpretVital, type VitalId } from '@/data/interpretation';
import { checkInForNow, useCheckInLog, useCheckIns } from '@/data/journal-store';
import { useProfile, useProfileLoaded } from '@/data/profile';
import { lastNightOf, useSource } from '@/data/source';
import { evaluateSafety } from '@/data/safety';
import {
  asleepMinutes,
  formatClock,
  formatDuration,
  percentChange,
  sleepEfficiency,
  stageMinutes,
  usualRange,
} from '@/data/sleep-math';
import type { DataField, SleepStage } from '@/data/types';
import { useStageColors } from '@/hooks/use-stage-colors';
import { useRecommendationPlan } from '@/hooks/use-recommendation-plan';
import { useTheme } from '@/hooks/use-theme';

/** Nights shown in each vital's trend. */
const TREND_NIGHTS = 14;

const STAGES: {
  stage: Exclude<SleepStage, 'awake'>;
  label: string;
  icon: SymbolViewProps['name'];
}[] = [
  {
    stage: 'deep',
    label: 'Deep',
    icon: { ios: 'moon.zzz.fill', android: 'bedtime', web: 'bedtime' },
  },
  {
    stage: 'core',
    label: 'Core',
    icon: { ios: 'water.waves', android: 'waves', web: 'waves' },
  },
  {
    stage: 'rem',
    label: 'REM',
    icon: { ios: 'eye.fill', android: 'visibility', web: 'visibility' },
  },
];

/** Greeting by the time of day. */
function greeting() {
  const hour = new Date().getHours();
  return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
}

export default function TodayScreen() {
  const theme = useTheme();
  const stageColors = useStageColors();
  const checkIns = useCheckIns();
  const [expandedVital, setExpandedVital] = useState<VitalId | null>(null);
  const [showTimeline, setShowTimeline] = useState(false);
  const { start: startTour } = useTour();
  const profile = useProfile();
  const profileLoaded = useProfileLoaded();

  // First visit after setting up a profile: walk through the app once (remembered on the
  // device). Replay from the guide any time.
  useEffect(() => {
    if (!profile) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let cancelled = false;
    hasSeenTour().then((seen) => {
      if (!seen && !cancelled) timer = setTimeout(startTour, 900);
    });
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [profile, startTour]);
  const source = useSource();
  const checkInLog = useCheckInLog();
  const now = checkInForNow();
  const lastNight = lastNightOf(source);
  const lastEstimated = source.nights[source.nights.length - 1].estimated;
  const { history, answers, plan } = useRecommendationPlan();
  const safety = evaluateSafety(history, answers.morning);
  const trendNights = history.slice(-TREND_NIGHTS);

  /** Last night vs. the usual range of the nights before it, for one vital. */
  /** `describe` turns last night's distance from the usual mean into text, e.g. "+4 bpm vs usual". */
  function compare(pick: (w: WatchNight) => number, describe: (delta: number) => string) {
    const values = trendNights.map((n) => pick(n.watch));
    const latest = values[values.length - 1];
    const range = usualRange(values.slice(0, -1));
    const outside = latest < range.low || latest > range.high;
    return {
      comparison: outside ? describe(latest - range.mean) : 'In your usual range',
      flagged: outside,
    };
  }

  const vitals: {
    id: VitalId;
    pick: (w: WatchNight) => number;
    format: (value: number) => string;
    tile: Omit<ComponentProps<typeof MetricTile>, 'source'>;
  }[] = [
    {
      id: 'hrv',
      pick: (w) => w.hrvMs,
      format: (v) => `${Math.round(v)} ms`,
      tile: {
        label: 'HRV',
        value: `${Math.round(lastNight.hrvMs)}`,
        unit: 'ms',
        ...compare(
          (w) => w.hrvMs,
          (d) => `${percentChange(lastNight.hrvMs, lastNight.hrvMs - d)} vs usual`,
        ),
        icon: { ios: 'waveform.path.ecg', android: 'ecg_heart', web: 'ecg_heart' },
        iconColor: Palette.lavender,
        iconBackground: theme.lavenderSoft,
      },
    },
    {
      id: 'restingHr',
      pick: (w) => w.restingHr,
      format: (v) => `${Math.round(v)} bpm`,
      tile: {
        label: 'Resting heart rate',
        value: `${Math.round(lastNight.restingHr)}`,
        unit: 'bpm',
        ...compare(
          (w) => w.restingHr,
          (d) => `${d > 0 ? '+' : '−'}${Math.abs(Math.round(d))} bpm vs usual`,
        ),
        icon: { ios: 'heart.fill', android: 'favorite', web: 'favorite' },
        iconColor: Palette.orange,
        iconBackground: theme.orangeSoft,
      },
    },
    {
      id: 'respiratory',
      pick: (w) => w.respiratoryRate,
      format: (v) => `${v.toFixed(1)} br/min`,
      tile: {
        label: 'Respiratory rate',
        value: lastNight.respiratoryRate.toFixed(1),
        unit: 'br/min',
        ...compare(
          (w) => w.respiratoryRate,
          (d) => `${d > 0 ? '+' : '−'}${Math.abs(d).toFixed(1)} br/min vs usual`,
        ),
        icon: { ios: 'lungs.fill', android: 'pulmonology', web: 'pulmonology' },
        iconColor: Palette.green,
        iconBackground: theme.greenSoft,
      },
    },
    {
      id: 'wristTemp',
      pick: (w) => w.wristTempDeltaC,
      format: (v) => `${v > 0 ? '+' : ''}${v.toFixed(1)} °C`,
      tile: {
        label: 'Wrist temp',
        value: `${lastNight.wristTempDeltaC > 0 ? '+' : ''}${lastNight.wristTempDeltaC.toFixed(1)}`,
        unit: '°C',
        ...compare(
          (w) => w.wristTempDeltaC,
          // The value is already a deviation from baseline, so name the direction only.
          (d) => (d > 0 ? 'Above your usual range' : 'Below your usual range'),
        ),
        icon: { ios: 'thermometer.medium', android: 'thermometer', web: 'thermometer' },
        iconColor: '#C99A1E',
        iconBackground: theme.yellowSoft,
      },
    },
  ];
  // A vital the device doesn't record, or last night didn't have, shows as missing, not estimated.
  const VITAL_FIELD: Record<VitalId, DataField> = {
    hrv: 'hrvMs',
    restingHr: 'restingHr',
    respiratory: 'respiratoryRate',
    wristTemp: 'wristTempDeltaC',
  };
  const shownVitals = vitals.map((vital) => {
    const field = VITAL_FIELD[vital.id];
    if (source.hasField(field) && !lastEstimated.includes(field)) return vital;
    const comparison = source.hasField(field)
      ? 'Not recorded last night'
      : `Not recorded by your ${source.deviceLabel}`;
    return { ...vital, tile: { ...vital.tile, value: '—', comparison, flagged: false } };
  });

  const asleep = asleepMinutes(lastNight);
  const totals = stageMinutes(lastNight);
  const efficiency = Math.round(sleepEfficiency(lastNight) * 100);
  const dateLabel = lastNight.wakeDate.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });

  // First launch: set up a profile before anything else.
  if (profileLoaded && !profile) return <Redirect href="/profile" />;
  // Greet the person by the name in their profile; before sign-up, the demo persona.
  const greetingName = profile?.name ?? source.personaName;

  return (
    <Screen
      title={greetingName ? `${greeting()}, ${greetingName}` : greeting()}
      subtitle={dateLabel}
      helpTourId="help">
      {safety.level !== 'clear' && (
        <Pressable
          onPress={() => router.navigate({ pathname: '/coach', params: { view: 'safety' } })}
          accessibilityRole="button"
          style={({ pressed }) => pressed && styles.pressed}>
          <Card tone="orangeSoft">
            <ThemedText type="heading">
              {safety.level === 'urgent'
                ? 'You don’t have to go through this alone'
                : 'Worth checking in with a clinician'}
            </ThemedText>
            <ThemedText type="small">
              {safety.level === 'urgent'
                ? 'If you are thinking about harming yourself, call or text 988 (US) or your local emergency number now. Sleep coaching is paused.'
                : 'Something in your recent nights is outside what sleep coaching can address. Tap to see details.'}
            </ThemedText>
            {safety.level === 'urgent' && <CrisisActions />}
          </Card>
        </Pressable>
      )}
      {/* Last night's watch data stays hidden until the user has given their own account of it. */}
      {/* After 3 PM: the evening check-in, until it's done (same rule as the Journal tab). */}
      {now === 'evening' && !checkIns.evening && (
        <Pressable
          onPress={() => router.push({ pathname: '/check-in/[kind]', params: { kind: 'evening' } })}
          accessibilityRole="button"
          style={({ pressed }) => pressed && styles.pressed}>
          <Card style={styles.eveningPrompt}>
            <IconCircle
              icon={{ ios: 'moon.stars.fill', android: 'bedtime', web: 'bedtime' }}
              background={Palette.lavender}
              color="#FFFFFF"
              size={48}
            />
            <View style={styles.flex}>
              <ThemedText type="heading">How was your day?</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                Log today&apos;s habits so tonight&apos;s sleep can be linked to them.
              </ThemedText>
            </View>
            <IconCircle
              icon={{ ios: 'arrow.right', android: 'arrow_forward', web: 'arrow_forward' }}
              background={theme.primary}
              color={theme.onPrimary}
              size={40}
            />
          </Card>
        </Pressable>
      )}
      <TourTarget id="sleep">
        {/* Mornings: last night stays hidden until the person has given their own account of it.
            Later in the day the numbers show either way. */}
        {now === 'morning' && !checkIns.morning ? (
          <Card style={styles.hero}>
            <View style={styles.lockedIcon}>
              <IconCircle
                icon={{
                  ios: 'sun.horizon.fill',
                  android: 'wb_twilight',
                  web: 'wb_twilight',
                }}
                background={Palette.yellow}
                color={Palette.brown}
                size={96}
              />
            </View>
            <ThemedText type="subtitle" style={styles.center}>
              How did you sleep?
            </ThemedText>
            <ThemedText themeColor="textSecondary" style={[styles.center, styles.lockedText]}>
              Tell us how last night felt first. Then we&apos;ll show what your watch measured, side
              by side with your answers.
            </ThemedText>
            <PrimaryButton
              label="Start morning check-in"
              onPress={() =>
                router.push({
                  pathname: '/check-in/[kind]',
                  params: { kind: 'morning' },
                })
              }
            />
          </Card>
        ) : (
          <Card style={styles.hero}>
            <ThemedText type="heading" style={styles.center}>
              You slept for
            </ThemedText>
            <View style={styles.hoursRow}>
              <ThemedText style={styles.hours}>{(asleep / 60).toFixed(1)}</ThemedText>
              <ThemedText style={[styles.hoursUnit, { color: theme.textSecondary }]}>h</ThemedText>
            </View>
            <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
              {formatClock(lastNight.inBedStart)} – {formatClock(lastNight.inBedEnd)} · {efficiency}
              % efficiency
            </ThemedText>

            <View style={styles.ringWrap}>
              <RingChart
                rings={STAGES.map(({ stage }) => ({
                  key: stage,
                  color: stageColors[stage],
                  value: totals[stage] / asleep,
                }))}>
                <ThemedText type="smallBold" themeColor="textSecondary">
                  Awake
                </ThemedText>
                <ThemedText type="heading">{formatDuration(totals.awake)}</ThemedText>
              </RingChart>
            </View>

            <View style={styles.stageRow}>
              {STAGES.map(({ stage, label, icon }) => (
                <View key={stage} style={styles.stage}>
                  <ThemedText type="small" themeColor="textSecondary">
                    {label}
                  </ThemedText>
                  <ThemedText style={styles.stageValue}>{formatDuration(totals[stage])}</ThemedText>
                  <IconCircle
                    icon={icon}
                    background={stageColors[stage]}
                    color={stage === 'rem' ? Palette.brown : '#FFFFFF'}
                    size={48}
                  />
                </View>
              ))}
            </View>

            <Pressable
              onPress={() => setShowTimeline((value) => !value)}
              accessibilityRole="button"
              accessibilityState={{ expanded: showTimeline }}
              style={({ pressed }) => [styles.timelineToggle, pressed && styles.pressed]}>
              <ThemedText type="smallBold" themeColor="accent">
                {showTimeline ? 'Hide timeline' : 'Show timeline'}
              </ThemedText>
              <SourceBadge source="watch" />
            </Pressable>
            {showTimeline && <Hypnogram night={lastNight} />}
          </Card>
        )}
      </TourTarget>

      {safety.level !== 'urgent' && (
        <TourTarget id="focus">
          <RecommendationCard recommendation={plan.focus} selectorReason={plan.explanation} />
        </TourTarget>
      )}

      {checkIns.morning && (
        <AlignmentCard
          rows={alignMorningCheckIn(
            checkIns.morning.answers,
            lastNight,
            lastNightExercise(source, checkInLog),
          )}
          compact
        />
      )}

      <ThemedText type="heading" style={styles.sectionLabel}>
        Overnight vitals
      </ThemedText>
      <TourTarget id="vitals">
        <View style={styles.grid}>
          {shownVitals.map((vital) => (
            <MetricTile
              key={vital.id}
              {...vital.tile}
              source="watch"
              expanded={expandedVital === vital.id}
              onToggle={() =>
                setExpandedVital((current) => (current === vital.id ? null : vital.id))
              }
              trend={
                <>
                  <VitalTrend
                    points={trendNights.map((n) => ({ date: n.date, value: vital.pick(n.watch) }))}
                    format={vital.format}
                  />
                  <InterpretationPanel
                    interpretation={interpretVital({
                      id: vital.id,
                      pick: vital.pick,
                      format: vital.format,
                      trendNights,
                      allNights: history,
                    })}
                  />
                </>
              }
            />
          ))}
        </View>
      </TourTarget>

      <ThemedText type="small" themeColor="textSecondary" style={styles.disclaimer}>
        Behavioral sleep coaching, not a medical device; watch sleep stages are estimates.
        {source.note ? ` ${source.note}` : ''}
        {source.kind === 'demo'
          ? ' To see your own nights, connect Apple Health in Settings (the gear, top right).'
          : ''}
      </ThemedText>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pressed: {
    opacity: 0.8,
  },
  center: {
    textAlign: 'center',
  },
  hero: {
    alignItems: 'stretch',
    paddingTop: Spacing.five,
    gap: Spacing.two,
  },
  hoursRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'center',
    gap: Spacing.one,
  },
  hours: {
    fontFamily: FontFamily.extrabold,
    fontSize: 64,
    lineHeight: 72,
  },
  hoursUnit: {
    fontFamily: FontFamily.bold,
    fontSize: 28,
  },
  lockedIcon: {
    alignItems: 'center',
    paddingBottom: Spacing.three,
  },
  lockedText: {
    paddingBottom: Spacing.four,
  },
  ringWrap: {
    alignItems: 'center',
    paddingVertical: Spacing.four,
  },
  timelineToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  stageRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingBottom: Spacing.four,
  },
  stage: {
    alignItems: 'center',
    gap: Spacing.one,
  },
  stageValue: {
    fontFamily: FontFamily.extrabold,
    fontSize: 20,
    lineHeight: 26,
    marginBottom: Spacing.two,
  },
  sectionLabel: {
    marginTop: Spacing.two,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: Spacing.three,
  },
  flex: {
    flex: 1,
  },
  eveningPrompt: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  disclaimer: {
    textAlign: 'center',
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
  },
});
