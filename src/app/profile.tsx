import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, TextInput, View } from 'react-native';

import { ChipSelect } from '@/components/check-in/answers';
import { PrimaryButton } from '@/components/primary-button';
import { Subpage } from '@/components/subpage';
import { ThemedText } from '@/components/themed-text';
import { FontFamily, Spacing } from '@/constants/theme';
import type { ChoiceOption } from '@/data/journal-questions';
import {
  CHRONOTYPE_LABELS,
  saveProfile,
  SCHEDULE_LABELS,
  useProfile,
  type Chronotype,
  type WorkSchedule,
} from '@/data/profile';
import { useTheme } from '@/hooks/use-theme';

const options = <T extends string>(labels: Record<T, string>): ChoiceOption[] =>
  (Object.keys(labels) as T[]).map((value) => ({ value, label: labels[value] }));

/** One-choice chips: tapping the selected chip clears it. */
function SingleChoice<T extends string>({
  choices,
  value,
  onChange,
}: {
  choices: ChoiceOption[];
  value: T | undefined;
  onChange: (value: T | undefined) => void;
}) {
  return (
    <ChipSelect
      options={choices}
      value={value ? [value] : []}
      onChange={(next) => onChange(next.find((v) => v !== value) as T | undefined)}
    />
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.field}>
      <ThemedText type="heading">{label}</ThemedText>
      {children}
    </View>
  );
}

/**
 * Profile: set up on first launch, edited later from the Coach tab. Stays on this device.
 * The coach uses the chronotype and schedule; the name is only for greetings.
 */
export default function ProfileScreen() {
  const theme = useTheme();
  const existing = useProfile();
  const onboarding = !existing;
  const [name, setName] = useState(existing?.name ?? '');
  const [chronotype, setChronotype] = useState<Chronotype | undefined>(existing?.chronotype);
  const [schedule, setSchedule] = useState<WorkSchedule | undefined>(existing?.schedule);

  const complete = name.trim() && chronotype && schedule;

  async function save() {
    if (!complete) return;
    await saveProfile({ name: name.trim(), chronotype, schedule, createdAt: existing?.createdAt });
    if (onboarding) router.replace('/goals?setup=1');
    else if (!router.canGoBack()) router.replace('/');
    else router.back();
  }

  const form = (
    <>
      <View style={styles.intro}>
        <ThemedText type="subtitle" style={styles.title}>
          {onboarding ? 'Welcome to SleepScience' : 'Your profile'}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {onboarding
            ? 'Three quick questions. This stays on your phone; there is no account.'
            : 'Stays on your phone. Your coach uses your sleep type and schedule, never your name.'}
        </ThemedText>
      </View>

      <Field label="What should we call you?">
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder="First name or nickname"
          placeholderTextColor={theme.textSecondary}
          autoCapitalize="words"
          autoCorrect={false}
          returnKeyType="done"
          style={[styles.input, { backgroundColor: theme.backgroundElement, color: theme.text }]}
        />
      </Field>

      <Field label="Morning person or night owl?">
        <SingleChoice
          choices={options(CHRONOTYPE_LABELS)}
          value={chronotype}
          onChange={setChronotype}
        />
      </Field>

      <Field label="Your usual schedule">
        <SingleChoice choices={options(SCHEDULE_LABELS)} value={schedule} onChange={setSchedule} />
      </Field>

      <PrimaryButton
        label={onboarding ? 'Get started' : 'Save'}
        onPress={save}
        disabled={!complete}
      />
    </>
  );

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {onboarding ? (
        <Subpage label="Set up" fallback="/" hideBack>
          {form}
        </Subpage>
      ) : (
        <Subpage label="Coach" fallback="/coach">
          {form}
        </Subpage>
      )}
    </KeyboardAvoidingView>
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
  field: {
    gap: Spacing.two + Spacing.one,
  },
  input: {
    height: 52,
    borderRadius: 26,
    paddingHorizontal: Spacing.three + Spacing.one,
    fontFamily: FontFamily.medium,
    fontSize: 16,
  },
});
