import Constants from 'expo-constants';
import { router, type Href } from 'expo-router';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { Pressable, StyleSheet, View } from 'react-native';

import { Card } from '@/components/card';
import { HealthConnectCard } from '@/components/health-connect-card';
import { IconCircle } from '@/components/icon-circle';
import { SegmentedControl } from '@/components/segmented-control';
import { Subpage } from '@/components/subpage';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { goalsProgress, useActiveGoals } from '@/data/goals';
import { HEALTHKIT_SUPPORTED } from '@/data/healthkit';
import { CHRONOTYPE_LABELS, useProfile } from '@/data/profile';
import { useSource } from '@/data/source';
import {
  setColorSchemePreference,
  useColorSchemePreference,
  type ColorSchemePreference,
} from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';

/** Settings: where the app's data comes from, appearance, profile, goals and help. */
export default function SettingsScreen() {
  const profile = useProfile();
  const source = useSource();
  const { goals } = useActiveGoals();
  const appearance = useColorSchemePreference();
  const goalCount = goalsProgress(goals, [], {}).length;

  return (
    <Subpage label="Back" fallback="/">
      <ThemedText type="subtitle" style={styles.title}>
        Settings
      </ThemedText>

      <Section title="Your data">
        {HEALTHKIT_SUPPORTED ? (
          <HealthConnectCard />
        ) : (
          <Card>
            <ThemedText type="small" themeColor="textSecondary">
              Apple Health is available in the iPhone app. Here you see the demo person.
            </ThemedText>
          </Card>
        )}
        {source.kind === 'demo' && source.note && (
          <ThemedText type="small" themeColor="textSecondary">
            {source.note}
          </ThemedText>
        )}
      </Section>

      <Section title="Appearance">
        <SegmentedControl<ColorSchemePreference>
          options={[
            { value: 'system', label: 'Match phone' },
            { value: 'light', label: 'Light' },
            { value: 'dark', label: 'Dark' },
          ]}
          value={appearance}
          onChange={setColorSchemePreference}
        />
      </Section>

      <Section title="You">
        <Card style={styles.list}>
          <Row
            icon={{ ios: 'person.crop.circle', android: 'account_circle', web: 'account_circle' }}
            title="Profile"
            detail={
              profile ? `${profile.name} · ${CHRONOTYPE_LABELS[profile.chronotype]}` : 'Not set up'
            }
            href="/profile"
          />
          <Row
            icon={{ ios: 'scope', android: 'track_changes', web: 'track_changes' }}
            title="Goals"
            detail={goalCount ? `${goalCount} ${goalCount === 1 ? 'goal' : 'goals'}` : 'None yet'}
            href="/goals"
          />
        </Card>
      </Section>

      <Section title="Help">
        <Card style={styles.list}>
          <Row
            icon={{ ios: 'questionmark.circle', android: 'help', web: 'help' }}
            title="How to use SleepScience"
            detail="Getting started, tracking, what each screen does"
            href="/guide"
          />
        </Card>
      </Section>

      <Section title="Privacy">
        <ThemedText type="small" themeColor="textSecondary">
          Your nights, check-ins, profile and goals are stored on this phone. To order your
          suggestions and answer questions, the coach service receives derived numbers (like minutes
          of sleep and which habits you logged) and the question you type; never your name or
          journal notes, and questions aren’t stored. The app only reads from Apple Health.
        </ThemedText>
      </Section>

      <ThemedText type="small" themeColor="textSecondary" style={styles.version}>
        SleepScience {Constants.expoConfig?.version ?? ''}
      </ThemedText>
    </Subpage>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <ThemedText type="smallBold" themeColor="textSecondary" style={styles.caps}>
        {title}
      </ThemedText>
      {children}
    </View>
  );
}

function Row({
  icon,
  title,
  detail,
  href,
}: {
  icon: SymbolViewProps['name'];
  title: string;
  detail: string;
  href: Href;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={() => router.push(href)}
      accessibilityRole="button"
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <IconCircle icon={icon} background={theme.backgroundSelected} color={theme.text} size={36} />
      <View style={styles.flex}>
        <ThemedText type="smallBold">{title}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
          {detail}
        </ThemedText>
      </View>
      <SymbolView
        name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }}
        size={14}
        tintColor={theme.textSecondary}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  title: {
    fontSize: 26,
    lineHeight: 32,
  },
  section: {
    gap: Spacing.two,
  },
  caps: {
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    paddingHorizontal: Spacing.one,
  },
  list: {
    gap: Spacing.three,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    minHeight: 44,
  },
  flex: {
    flex: 1,
  },
  pressed: {
    opacity: 0.7,
  },
  version: {
    textAlign: 'center',
  },
});
