import { SymbolView } from 'expo-symbols';
import { Linking, Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** One-tap Call / Text 988 (US Suicide & Crisis Lifeline), wherever crisis support is shown. */
export function CrisisActions() {
  const theme = useTheme();
  const actions = [
    {
      label: 'Call 988',
      url: 'tel:988',
      icon: { ios: 'phone.fill', android: 'call', web: 'call' } as const,
    },
    {
      label: 'Text 988',
      url: 'sms:988',
      icon: { ios: 'message.fill', android: 'sms', web: 'sms' } as const,
    },
  ];
  return (
    <View style={styles.row}>
      {actions.map((action) => (
        <Pressable
          key={action.url}
          onPress={() => void Linking.openURL(action.url)}
          accessibilityRole="button"
          accessibilityLabel={`${action.label}, Suicide and Crisis Lifeline`}
          style={({ pressed }) => [
            styles.button,
            { backgroundColor: theme.primary },
            pressed && styles.pressed,
          ]}>
          <SymbolView name={action.icon} size={16} tintColor={theme.onPrimary} />
          <ThemedText type="smallBold" style={{ color: theme.onPrimary }}>
            {action.label}
          </ThemedText>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  button: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    minHeight: 44,
    borderRadius: 22,
    paddingHorizontal: Spacing.three,
  },
  pressed: {
    opacity: 0.7,
  },
});
