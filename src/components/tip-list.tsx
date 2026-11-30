import { SymbolView } from 'expo-symbols';
import { Linking, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { FontFamily, Palette, Spacing } from '@/constants/theme';
import { tipText, type Tip, type TipGroup, type TipSet } from '@/data/tips';
import { useTheme } from '@/hooks/use-theme';

const URL_PATTERN = /(https?:\/\/[^\s]*[^\s.,)])/;

/** Tip text with any web address made tappable. */
function TipBody({ tip }: { tip: Tip }) {
  const parts = tipText(tip).split(URL_PATTERN);
  return (
    <ThemedText type="small" style={styles.flex}>
      {parts.map((part, i) =>
        URL_PATTERN.test(part) ? (
          <ThemedText
            key={i}
            type="smallBold"
            themeColor="accent"
            accessibilityRole="link"
            onPress={() => Linking.openURL(part)}>
            {part}
          </ThemedText>
        ) : (
          part
        ),
      )}
    </ThemedText>
  );
}

/** The ♦ notes from the tips list that send people to their doctor. Always visible. */
export function FlagNotes({ flags }: { flags: Tip[] }) {
  const theme = useTheme();
  if (flags.length === 0) return null;
  return (
    <View style={[styles.flags, { backgroundColor: theme.orangeSoft }]}>
      {flags.map((flag) => (
        <View key={flag.id} style={styles.row}>
          <SymbolView
            name={{ ios: 'stethoscope', android: 'stethoscope', web: 'stethoscope' }}
            size={16}
            tintColor={theme.warning}
            style={styles.icon}
          />
          <TipBody tip={flag} />
        </View>
      ))}
    </View>
  );
}

function SteppedGroup({ group, current = 1 }: { group: TipGroup; current?: number }) {
  const theme = useTheme();
  return (
    <View style={styles.list}>
      {group.tips.map((tip, i) => (
        <View key={tip.id} style={styles.row}>
          <View
            style={[
              styles.step,
              i === current - 1
                ? { backgroundColor: Palette.green }
                : { borderWidth: 1.5, borderColor: theme.border },
            ]}>
            <ThemedText
              style={[
                styles.stepText,
                { color: i === current - 1 ? '#FFFFFF' : theme.textSecondary },
              ]}>
              {i + 1}
            </ThemedText>
          </View>
          <View style={styles.flex}>
            {i === current - 1 && (
              <ThemedText type="smallBold" themeColor="accent">
                Start here
              </ThemedText>
            )}
            <TipBody tip={tip} />
          </View>
        </View>
      ))}
      {group.tips.length > 1 && (
        <ThemedText type="small" themeColor="textSecondary">
          If the pattern continues, move on to the next step.
        </ThemedText>
      )}
    </View>
  );
}

function OptionsGroup({ group }: { group: TipGroup }) {
  return (
    <View style={styles.list}>
      {group.tips.map((tip) => (
        <View key={tip.id} style={styles.row}>
          <View style={[styles.bullet, { backgroundColor: Palette.green }]} />
          <TipBody tip={tip} />
        </View>
      ))}
    </View>
  );
}

/**
 * Tips for a recommendation or Learn topic. `limit` caps the number of groups for compact
 * places; flags are shown separately with `FlagNotes`. `currentStep` marks where to start on
 * the first stepped list (the one the recommendation's action comes from).
 */
export function TipList({
  set,
  limit,
  showAdvanced = false,
  currentStep,
}: {
  set: TipSet;
  limit?: number;
  showAdvanced?: boolean;
  currentStep?: number;
}) {
  const groups = limit === undefined ? set.groups : set.groups.slice(0, limit);
  const firstStepped = groups.find((g) => g.stepped)?.key;
  return (
    <View style={styles.groups}>
      {groups.map((group) => (
        <View key={group.key} style={styles.group}>
          <ThemedText type="smallBold">{group.title}</ThemedText>
          {group.stepped ? (
            <SteppedGroup
              group={group}
              current={group.key === firstStepped ? currentStep : undefined}
            />
          ) : (
            <OptionsGroup group={group} />
          )}
        </View>
      ))}
      {showAdvanced && set.advanced.length > 0 && (
        <View style={styles.group}>
          <ThemedText type="smallBold">Go further</ThemedText>
          <OptionsGroup
            group={{
              key: 'advanced',
              title: 'Go further',
              aspect: 'general',
              stepped: false,
              tips: set.advanced,
            }}
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  groups: {
    gap: Spacing.three,
  },
  group: {
    gap: Spacing.two,
  },
  list: {
    gap: Spacing.two,
  },
  row: {
    flexDirection: 'row',
    gap: Spacing.two + Spacing.one,
    alignItems: 'flex-start',
  },
  bullet: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginTop: 6,
  },
  step: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepText: {
    fontFamily: FontFamily.bold,
    fontSize: 12,
    lineHeight: 16,
  },
  flags: {
    gap: Spacing.two,
    padding: Spacing.three,
    borderRadius: 20,
  },
  icon: {
    marginTop: 2,
  },
});
