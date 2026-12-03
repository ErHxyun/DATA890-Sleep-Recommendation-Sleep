import {
  Tabs,
  TabList,
  TabTrigger,
  TabSlot,
  type TabListProps,
  type TabTriggerSlotProps,
} from 'expo-router/ui';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { TourTarget } from '@/components/tour/tour-context';
import { FontFamily, MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/**
 * The app's own tab bar (iPhone and web): a floating pill with one button per tab. Each button
 * only reacts inside its own shape, unlike the system bar's glass bubble that slides across tabs.
 */
export default function AppTabs() {
  return (
    <Tabs>
      <TabSlot style={{ height: '100%' }} />
      <TabList asChild>
        <CustomTabList>
          <TabTrigger name="index" href="/" asChild>
            <TabButton icon={{ ios: 'moon.zzz.fill', android: 'bedtime', web: 'bedtime' }}>
              Today
            </TabButton>
          </TabTrigger>
          <TabTrigger name="journal" href="/journal" asChild>
            <TabButton icon={{ ios: 'square.and.pencil', android: 'edit_note', web: 'edit_note' }}>
              Journal
            </TabButton>
          </TabTrigger>
          <TabTrigger name="insights" href="/insights" asChild>
            <TabButton icon={{ ios: 'chart.xyaxis.line', android: 'insights', web: 'insights' }}>
              Insights
            </TabButton>
          </TabTrigger>
          <TabTrigger name="coach" href="/coach" asChild>
            <TabButton
              icon={{
                ios: 'figure.mind.and.body',
                android: 'self_improvement',
                web: 'self_improvement',
              }}>
              Coach
            </TabButton>
          </TabTrigger>
          <TabTrigger name="learn" href="/learn" asChild>
            <TabButton icon={{ ios: 'book.fill', android: 'menu_book', web: 'menu_book' }}>
              Learn
            </TabButton>
          </TabTrigger>
        </CustomTabList>
      </TabList>
    </Tabs>
  );
}

type TabButtonProps = TabTriggerSlotProps & { icon: SymbolViewProps['name'] };

export function TabButton({ children, isFocused, icon, ref: _ref, ...props }: TabButtonProps) {
  const theme = useTheme();
  const color = isFocused ? theme.primary : theme.onPrimary;
  return (
    <Pressable
      {...props}
      accessibilityRole="tab"
      accessibilityState={{ selected: Boolean(isFocused) }}
      accessibilityLabel={typeof children === 'string' ? children : undefined}
      style={({ pressed }) => [
        styles.tabButton,
        isFocused && { backgroundColor: theme.onPrimary },
        pressed && styles.pressed,
      ]}>
      <TourTarget id={`tab-${String(children).toLowerCase()}`}>
        <SymbolView name={icon} size={22} tintColor={color} />
      </TourTarget>
      <ThemedText style={[styles.label, { color }]} numberOfLines={1}>
        {children}
      </ThemedText>
    </Pressable>
  );
}

export function CustomTabList(props: TabListProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View
      {...props}
      style={[
        styles.tabListContainer,
        { bottom: Math.max(insets.bottom - Spacing.two, Spacing.three) },
      ]}>
      <View style={[styles.innerContainer, { backgroundColor: theme.primary }]}>
        {props.children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  tabListContainer: {
    position: 'absolute',
    width: '100%',
    alignItems: 'center',
    paddingHorizontal: Spacing.three,
  },
  innerContainer: {
    flexDirection: 'row',
    width: '100%',
    maxWidth: MaxContentWidth - Spacing.five,
    padding: Spacing.one + Spacing.half,
    gap: Spacing.one,
    borderRadius: 36,
    boxShadow: '0 12px 32px rgba(79, 52, 34, 0.25)',
  },
  tabButton: {
    flex: 1,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  label: {
    fontFamily: FontFamily.semibold,
    fontSize: 11,
    lineHeight: 14,
  },
  pressed: {
    opacity: 0.7,
  },
});
