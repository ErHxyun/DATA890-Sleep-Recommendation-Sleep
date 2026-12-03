import { router, useLocalSearchParams } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { CounterList, TimeAdjuster } from '@/components/check-in/answers';
import { PrimaryButton } from '@/components/primary-button';
import { Subpage } from '@/components/subpage';
import { ThemedText } from '@/components/themed-text';
import { Palette, Spacing } from '@/constants/theme';
import {
  HABITS,
  MAX_HABITS,
  OUTCOMES,
  saveGoals,
  useGoals,
  type GoalSetting,
  type HabitDef,
  type HabitId,
  type OutcomeDef,
  type OutcomeId,
} from '@/data/goals';
import { timeFromMinutes } from '@/data/journal-questions';
import { useTheme } from '@/hooks/use-theme';

const minutesFromToday = (date: Date) => {
  const midnight = new Date();
  midnight.setHours(0, 0, 0, 0);
  return Math.round((date.getTime() - midnight.getTime()) / 60_000);
};

type AnyDef = OutcomeDef | HabitDef;

/** Number or time picker for a goal's target. */
function TargetEditor({
  def,
  value,
  onChange,
}: {
  def: AnyDef;
  value: number;
  onChange: (value: number) => void;
}) {
  const target = def.target!;
  if (target.type === 'clock') {
    return (
      <TimeAdjuster
        value={timeFromMinutes(value)}
        start={timeFromMinutes(target.default)}
        stepMinutes={target.step}
        onChange={(date) =>
          onChange(Math.min(target.max, Math.max(target.min, minutesFromToday(date))))
        }
      />
    );
  }
  return (
    <CounterList
      fields={[
        {
          id: 'value',
          label: target.type === 'hours' ? 'Hours' : 'Times',
          unit: target.type === 'hours' ? 'h' : '×',
          min: target.min,
          max: target.max,
          step: target.step,
          start: target.default,
        },
      ]}
      value={{ value }}
      onChange={(next) => onChange(next.value)}
    />
  );
}

function GoalRow({
  def,
  setting,
  disabled,
  onToggle,
  onTarget,
  radio = false,
}: {
  def: AnyDef;
  setting: GoalSetting | undefined;
  disabled: boolean;
  /** Round marker for one-of choices. */
  radio?: boolean;
  onToggle: () => void;
  onTarget: (value: number) => void;
}) {
  const theme = useTheme();
  const selected = Boolean(setting);
  return (
    <View
      style={[
        styles.row,
        {
          backgroundColor: theme.backgroundElement,
          borderColor: selected ? Palette.green : 'transparent',
        },
      ]}>
      <Pressable
        onPress={onToggle}
        disabled={disabled}
        accessibilityRole={radio ? 'radio' : 'checkbox'}
        accessibilityState={{ checked: selected, disabled }}
        style={({ pressed }) => [styles.rowHeader, (pressed || disabled) && styles.dimmed]}>
        <View
          style={[
            styles.check,
            selected
              ? { backgroundColor: Palette.green }
              : { borderWidth: 1.5, borderColor: theme.border },
          ]}>
          {selected && (
            <SymbolView
              name={{ ios: 'checkmark', android: 'check', web: 'check' }}
              size={14}
              tintColor="#FFFFFF"
            />
          )}
        </View>
        <ThemedText type="smallBold" style={styles.flex}>
          {def.label(setting?.target ?? def.target?.default)}
        </ThemedText>
      </Pressable>
      {selected && def.target && (
        <TargetEditor def={def} value={setting!.target ?? def.target.default} onChange={onTarget} />
      )}
    </View>
  );
}

/**
 * Goals: one thing to improve (the target, measured each night) and up to three rules to try,
 * from the sleep journal. Opened after sign-up (with "Skip") and from the Coach and Insights
 * tabs. Insights then compares the target on nights each rule was kept and nights it wasn't.
 */
export default function GoalsScreen() {
  const { setup } = useLocalSearchParams<{ setup?: string }>();
  const onboarding = setup === '1';
  const saved = useGoals();
  const [outcome, setOutcome] = useState<GoalSetting<OutcomeId> | null>(
    saved.outcome ?? { id: 'sleepHours', target: OUTCOMES[0].target?.default },
  );
  const [habits, setHabits] = useState<GoalSetting<HabitId>[]>(saved.habits);

  const toggleHabit = (def: HabitDef) =>
    setHabits((current) =>
      current.some((g) => g.id === def.id)
        ? current.filter((g) => g.id !== def.id)
        : [...current, { id: def.id, target: def.target?.default }],
    );
  const setHabitTarget = (def: HabitDef, value: number) =>
    setHabits((current) => current.map((g) => (g.id === def.id ? { ...g, target: value } : g)));
  const chooseOutcome = (def: OutcomeDef) =>
    setOutcome((current) =>
      current?.id === def.id ? current : { id: def.id, target: def.target?.default },
    );

  function finish(next: {
    outcome: GoalSetting<OutcomeId> | null;
    habits: GoalSetting<HabitId>[];
  }) {
    void saveGoals(next);
    if (onboarding || !router.canGoBack()) router.replace('/');
    else router.back();
  }

  const full = habits.length >= MAX_HABITS;
  const nothing = !outcome && habits.length === 0;

  return (
    <Subpage label={onboarding ? 'Set up' : 'Back'} fallback="/coach" hideBack={onboarding}>
      <View style={styles.intro}>
        <ThemedText type="subtitle" style={styles.title}>
          {onboarding ? 'Pick your goals' : 'Your goals'}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          Choose what you want to improve and a few rules to try. After a few nights, Insights shows
          how your sleep changed on nights you kept each rule.
        </ThemedText>
      </View>

      <View style={styles.section}>
        <View>
          <ThemedText type="heading">1. What do you want to improve?</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            Pick one. Measured every night by your watch, or your morning check-in.
          </ThemedText>
        </View>
        {OUTCOMES.map((def) => (
          <GoalRow
            key={def.id}
            def={def}
            radio
            setting={outcome?.id === def.id ? outcome : undefined}
            disabled={false}
            onToggle={() => chooseOutcome(def)}
            onTarget={(value) => setOutcome({ id: def.id, target: value })}
          />
        ))}
      </View>

      <View style={styles.section}>
        <View>
          <ThemedText type="heading">2. Your rules</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            Up to {MAX_HABITS}. Checked by your check-ins (bedtime and wake time also by your
            watch).
          </ThemedText>
        </View>
        {HABITS.map((def) => {
          const setting = habits.find((g) => g.id === def.id);
          return (
            <GoalRow
              key={def.id}
              def={def}
              setting={setting}
              disabled={full && !setting}
              onToggle={() => toggleHabit(def)}
              onTarget={(value) => setHabitTarget(def, value)}
            />
          );
        })}
      </View>

      <PrimaryButton
        label={nothing ? 'Choose at least one goal' : 'Save goals'}
        onPress={() => finish({ outcome, habits })}
        disabled={nothing}
      />
      {onboarding && (
        <Pressable
          onPress={() => finish({ outcome: null, habits: [] })}
          accessibilityRole="button"
          style={styles.skip}>
          <ThemedText type="smallBold" themeColor="textSecondary">
            Skip for now
          </ThemedText>
        </Pressable>
      )}
    </Subpage>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  intro: {
    gap: Spacing.two,
  },
  title: {
    fontSize: 26,
    lineHeight: 32,
  },
  section: {
    gap: Spacing.two + Spacing.one,
  },
  row: {
    borderRadius: 24,
    borderWidth: 2,
    padding: Spacing.three,
    gap: Spacing.three,
  },
  rowHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  check: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dimmed: {
    opacity: 0.5,
  },
  skip: {
    alignSelf: 'center',
    padding: Spacing.two,
  },
});
