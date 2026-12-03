import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useMemo, useRef, type PropsWithChildren } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type ScrollViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ScrollContainerContext, TourTarget } from '@/components/tour/tour-context';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type ScreenProps = PropsWithChildren<{
  title: string;
  subtitle?: string;
  /** Makes the help button a stop on the guided tour (used on Today only). */
  helpTourId?: string;
}>;

/** Scrollable tab screen with a large title, padded for the safe area and the tab bar. */
export function Screen({ title, subtitle, helpTourId, children }: ScreenProps) {
  const safeAreaInsets = useSafeAreaInsets();
  const theme = useTheme();
  const insets = {
    ...safeAreaInsets,
    bottom: safeAreaInsets.bottom + BottomTabInset + Spacing.three,
  };

  // Lets tour targets on this screen scroll themselves into view.
  const scrollRef = useRef<ScrollViewInstance>(null);
  const scrollY = useRef(0);
  const scrollContainer = useMemo(
    () => ({
      scrollBy: (dy: number) =>
        scrollRef.current?.scrollTo({ y: Math.max(0, scrollY.current + dy), animated: true }),
    }),
    [],
  );

  const helpButton = (
    <Pressable
      onPress={() => router.push('/guide')}
      accessibilityRole="button"
      accessibilityLabel="How to use this app"
      style={({ pressed }) => [
        styles.logo,
        { borderColor: theme.backgroundSelected },
        pressed && styles.pressed,
      ]}>
      <SymbolView
        name={{ ios: 'questionmark', android: 'question_mark', web: 'question_mark' }}
        size={18}
        tintColor={theme.text}
      />
    </Pressable>
  );

  const contentPlatformStyle = Platform.select({
    android: {
      paddingTop: insets.top + Spacing.three,
      paddingBottom: insets.bottom,
    },
    web: {
      paddingTop: Spacing.four,
      paddingBottom: insets.bottom,
    },
  });

  return (
    <ScrollContainerContext.Provider value={scrollContainer}>
      <ScrollView
        ref={scrollRef}
        onScroll={(e) => {
          scrollY.current = e.nativeEvent.contentOffset.y;
        }}
        scrollEventThrottle={32}
        // Keep text fields (Ask your coach) above the keyboard.
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        style={[styles.scrollView, { backgroundColor: theme.background }]}
        contentInset={insets}
        contentContainerStyle={[styles.contentContainer, contentPlatformStyle]}>
        <View style={styles.container}>
          <View style={styles.header}>
            <View style={styles.headerRow}>
              {/* The subtitle takes the free space, so the buttons stay on the right. */}
              <ThemedText
                type="smallBold"
                themeColor="textSecondary"
                style={styles.flex}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}>
                {subtitle ?? ''}
              </ThemedText>
              {helpTourId ? (
                <TourTarget id={helpTourId} style={styles.toggle}>
                  {helpButton}
                </TourTarget>
              ) : (
                <View style={styles.toggle}>{helpButton}</View>
              )}
              <Pressable
                onPress={() => router.push('/settings')}
                accessibilityRole="button"
                accessibilityLabel="Settings"
                style={({ pressed }) => [
                  styles.logo,
                  { borderColor: theme.backgroundSelected },
                  pressed && styles.pressed,
                ]}>
                <SymbolView
                  name={{ ios: 'gearshape', android: 'settings', web: 'settings' }}
                  size={18}
                  tintColor={theme.text}
                />
              </Pressable>
            </View>
            {/* One line: long titles like "Good evening, <name>" shrink to fit instead of wrapping. */}
            <ThemedText
              type="subtitle"
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.6}>
              {title}
            </ThemedText>
          </View>
          {children}
        </View>
      </ScrollView>
    </ScrollContainerContext.Provider>
  );
}

const styles = StyleSheet.create({
  scrollView: {
    flex: 1,
  },
  contentContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
  },
  container: {
    width: '100%',
    maxWidth: MaxContentWidth,
    paddingHorizontal: Spacing.three + Spacing.one,
    gap: Spacing.three,
  },
  header: {
    gap: Spacing.three,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.one,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  flex: {
    flex: 1,
  },
  /** Pushes the header buttons to the right edge. */
  toggle: {
    marginLeft: 'auto',
  },
  pressed: {
    opacity: 0.7,
  },
  logo: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
