import { useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';

import { Card } from '@/components/card';
import { IconCircle } from '@/components/icon-circle';
import { PrimaryButton } from '@/components/primary-button';
import { ThemedText } from '@/components/themed-text';
import { Palette, Spacing } from '@/constants/theme';
import { connectAppleHealth, useConnecting, showDemoData } from '@/data/health-connection';
import { HEALTHKIT_SUPPORTED } from '@/data/healthkit';
import { MIN_NIGHTS } from '@/data/healthkit-nights';
import { useSource } from '@/data/source';
import { useTheme } from '@/hooks/use-theme';

type State =
  { kind: 'idle' } | { kind: 'tooFew'; nights: number } | { kind: 'error'; message: string };

/**
 * Apple Health connection (iOS only), shown in Settings. Reconnecting at launch happens in the
 * app layout (health-connection.ts), so the choice holds whether or not this card is on screen.
 */
export function HealthConnectCard() {
  const theme = useTheme();
  const source = useSource();
  const connecting = useConnecting();
  const [state, setState] = useState<State>({ kind: 'idle' });

  if (!HEALTHKIT_SUPPORTED) return null;

  const connect = async () => {
    setState({ kind: 'idle' });
    const result = await connectAppleHealth();
    if (!result.ok) {
      setState(
        'tooFew' in result
          ? { kind: 'tooFew', nights: result.tooFew }
          : { kind: 'error', message: result.error },
      );
    }
  };
  const switchToDemo = () =>
    Alert.alert(
      'Show the demo person?',
      'The app will show a simulated person instead of your Apple Health data. Your data stays in Health, and you can connect again any time.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Show demo', onPress: showDemoData },
      ],
    );

  if (source.kind === 'healthkit') {
    return (
      <Card style={styles.row}>
        <IconCircle
          icon={{ ios: 'heart.text.square', android: 'favorite', web: 'favorite' }}
          background={theme.greenSoft}
          color={Palette.green}
          size={36}
        />
        <View style={styles.flex}>
          <ThemedText type="smallBold">Using your Apple Health data</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {source.nights.length} nights from your {source.deviceLabel}
          </ThemedText>
        </View>
        <Pressable onPress={switchToDemo} accessibilityRole="button" hitSlop={10}>
          <ThemedText type="smallBold" themeColor="accent">
            Use demo
          </ThemedText>
        </Pressable>
      </Card>
    );
  }

  return (
    <Card>
      <View style={styles.row}>
        <IconCircle
          icon={{ ios: 'heart.text.square', android: 'favorite', web: 'favorite' }}
          background={theme.orangeSoft}
          color={Palette.orange}
          size={40}
        />
        <View style={styles.flex}>
          <ThemedText type="heading">Connect Apple Health</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            See your own nights instead of the demo.
          </ThemedText>
        </View>
      </View>
      <ThemedText type="small" themeColor="textSecondary">
        The app only reads sleep, heart rate variability, resting heart rate, breathing rate, wrist
        temperature and workouts. It never writes to Health, and raw data stays on your phone.
      </ThemedText>
      {state.kind === 'tooFew' && (
        <ThemedText type="small" themeColor="warning">
          Found {state.nights} {state.nights === 1 ? 'night' : 'nights'} with sleep data; the app
          needs at least {MIN_NIGHTS}. If you just allowed access, check Settings → Health → Data
          Access, and keep wearing your watch to bed.
        </ThemedText>
      )}
      {state.kind === 'error' && (
        <ThemedText type="small" themeColor="warning">
          Couldn’t read Apple Health. Check Settings → Privacy & Security → Health → SleepScience,
          then try again.
        </ThemedText>
      )}
      <PrimaryButton
        label={connecting ? 'Reading your nights…' : 'Connect Apple Health'}
        onPress={connect}
        disabled={connecting}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
});
