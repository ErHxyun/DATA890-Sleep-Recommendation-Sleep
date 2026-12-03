import { router } from 'expo-router';
import { type SymbolViewProps } from 'expo-symbols';
import { Pressable, StyleSheet, View } from 'react-native';

import { Card } from '@/components/card';
import { IconCircle } from '@/components/icon-circle';
import { Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { Palette, Spacing } from '@/constants/theme';
import { buildHistory, type NightRecord } from '@/data/history';
import { CHECK_INS, type CheckInKind } from '@/data/journal-questions';
import { useCheckIns, checkInForNow } from '@/data/journal-store';
import { formatClock } from '@/data/sleep-math';
import { useTheme } from '@/hooks/use-theme';

const KIND_META: Record<
  CheckInKind,
  { when: string; icon: SymbolViewProps['name']; background: string; color: string }
> = {
  morning: {
    when: 'After you wake up',
    icon: { ios: 'sun.horizon.fill', android: 'wb_twilight', web: 'wb_twilight' },
    background: Palette.yellow,
    color: Palette.brown,
  },
  evening: {
    when: 'Before bed',
    icon: { ios: 'moon.stars.fill', android: 'nights_stay', web: 'nights_stay' },
    background: Palette.lavender,
    color: '#FFFFFF',
  },
};

/**
 * [morning, evening] completion for the past six days. A day's morning check-in reports
 * the night ending that morning; its evening check-in shows up on the next night's record.
 */
function pastWeek(history: NightRecord[]): [boolean, boolean][] {
  return history
    .slice(-7, -1)
    .map((night, i, week) => [
      night.self !== null,
      (week[i + 1] ?? history[history.length - 1]).behaviors !== null,
    ]);
}

export default function JournalScreen() {
  const checkIns = useCheckIns();
  const recommended: CheckInKind = checkInForNow();

  return (
    <Screen title="Sleep journal" subtitle="Based on the NSF sleep diary">
      {(['morning', 'evening'] as const).map((kind) => (
        <CheckInCard
          key={kind}
          kind={kind}
          completedAt={checkIns[kind]?.completedAt}
          recommended={kind === recommended}
        />
      ))}

      <Pressable
        onPress={() => router.push({ pathname: '/guide', params: { section: 'tracking' } })}
        accessibilityRole="link"
        style={({ pressed }) => [styles.howTo, pressed && styles.pressed]}>
        <ThemedText type="smallBold" themeColor="accent">
          How to fill this in: tracking tips →
        </ThemedText>
      </Pressable>

      <WeekStrip
        past={pastWeek(buildHistory(checkIns.morning?.answers))}
        today={[!!checkIns.morning, !!checkIns.evening]}
      />

      <Card tone="greenSoft">
        <ThemedText type="heading">Why keep a journal?</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          Your watch measures how you slept, but not why. Caffeine, alcohol, naps, stress, and how
          rested you feel fill in that picture, and they&apos;re what your coaching recommendations
          are built on.
        </ThemedText>
      </Card>
    </Screen>
  );
}

function CheckInCard({
  kind,
  completedAt,
  recommended,
}: {
  kind: CheckInKind;
  completedAt?: Date;
  recommended: boolean;
}) {
  const theme = useTheme();
  const meta = KIND_META[kind];
  const { title } = CHECK_INS[kind];
  const done = completedAt !== undefined;

  return (
    <Pressable
      onPress={() => router.push({ pathname: '/check-in/[kind]', params: { kind } })}
      style={({ pressed }) => pressed && styles.pressed}>
      <Card style={styles.checkIn}>
        <IconCircle icon={meta.icon} background={meta.background} color={meta.color} size={56} />
        <View style={styles.flex}>
          <View style={styles.titleRow}>
            <ThemedText type="heading" style={styles.shrink}>
              {title}
            </ThemedText>
            {recommended && !done && (
              <View style={[styles.pill, { backgroundColor: theme.orangeSoft }]}>
                <ThemedText style={[styles.pillText, { color: theme.warning }]}>Now</ThemedText>
              </View>
            )}
          </View>
          <ThemedText
            type="small"
            themeColor={done ? 'positive' : 'textSecondary'}
            numberOfLines={1}>
            {done ? `✓ Done at ${formatClock(completedAt)}` : meta.when}
          </ThemedText>
        </View>
        <IconCircle
          icon={
            done
              ? { ios: 'pencil', android: 'edit', web: 'edit' }
              : { ios: 'arrow.right', android: 'arrow_forward', web: 'arrow_forward' }
          }
          background={done ? theme.backgroundSelected : theme.primary}
          color={done ? theme.text : theme.onPrimary}
          size={40}
        />
      </Card>
    </Pressable>
  );
}

function WeekStrip({ past, today }: { past: [boolean, boolean][]; today: [boolean, boolean] }) {
  const theme = useTheme();
  const days = [...past, today].map((entries, index) => {
    const date = new Date();
    date.setDate(date.getDate() - (6 - index));
    return {
      entries,
      label: date.toLocaleDateString('en-US', { weekday: 'narrow' }),
      isToday: index === 6,
    };
  });

  return (
    <Card>
      <View style={styles.weekHeader}>
        <ThemedText type="heading">This week</ThemedText>
        <View style={styles.legend}>
          <Dot color={Palette.yellow} />
          <ThemedText type="small" themeColor="textSecondary">
            AM
          </ThemedText>
          <Dot color={Palette.lavender} />
          <ThemedText type="small" themeColor="textSecondary">
            PM
          </ThemedText>
        </View>
      </View>
      <View style={styles.week}>
        {days.map(({ entries, label, isToday }, index) => (
          <View key={index} style={styles.day}>
            <View
              style={[
                styles.dayCircle,
                isToday
                  ? { backgroundColor: theme.primary }
                  : { backgroundColor: theme.backgroundSelected },
              ]}>
              <ThemedText
                type="smallBold"
                style={{ color: isToday ? theme.onPrimary : theme.textSecondary }}>
                {label}
              </ThemedText>
            </View>
            <View style={styles.dots}>
              <Dot color={entries[0] ? Palette.yellow : theme.backgroundSelected} />
              <Dot color={entries[1] ? Palette.lavender : theme.backgroundSelected} />
            </View>
          </View>
        ))}
      </View>
    </Card>
  );
}

function Dot({ color }: { color: string }) {
  return <View style={[styles.dot, { backgroundColor: color }]} />;
}

const styles = StyleSheet.create({
  howTo: {
    alignSelf: 'center',
    paddingVertical: Spacing.one,
  },
  flex: {
    flex: 1,
  },
  shrink: {
    flexShrink: 1,
  },
  pressed: {
    opacity: 0.8,
  },
  checkIn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  // The "Now" tag follows the title and wraps under it on narrow screens, never under the arrow.
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  pill: {
    paddingHorizontal: Spacing.two + Spacing.one,
    paddingVertical: Spacing.half,
    borderRadius: 12,
  },
  pillText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: 700,
  },
  legend: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
  },
  weekHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  // Seven equal columns, so the last day (today) can't run past the card's edge.
  week: {
    flexDirection: 'row',
  },
  day: {
    flex: 1,
    alignItems: 'center',
    gap: Spacing.two,
  },
  dayCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dots: {
    flexDirection: 'row',
    gap: Spacing.one,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
});
