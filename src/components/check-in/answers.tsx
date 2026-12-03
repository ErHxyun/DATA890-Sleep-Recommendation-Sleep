import DateTimePicker, {
  DateTimePickerAndroid,
  type DateTimePickerEvent,
} from '@react-native-community/datetimepicker';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { IconCircle } from '@/components/icon-circle';
import { ThemedText } from '@/components/themed-text';
import { FontFamily, Palette, Spacing } from '@/constants/theme';
import {
  TONE_META,
  type ChoiceOption,
  type CounterField,
  type Tone,
} from '@/data/journal-questions';
import { formatClock } from '@/data/sleep-math';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';

/**
 * Compact answer inputs for the check-in form (one scrolling page, several questions per
 * screen) and the goals page. Every control is at least 44 pt tall.
 */

const TONE_COLORS: Record<Tone, { background: string; color: string }> = {
  great: { background: Palette.green, color: '#FFFFFF' },
  good: { background: Palette.yellow, color: Palette.brown },
  okay: { background: Palette.orange, color: '#FFFFFF' },
  poor: { background: Palette.lavender, color: '#FFFFFF' },
};

/** One tall row per option, with a weather icon showing how good the answer is. */
export function OptionList({
  options,
  value,
  onChange,
}: {
  options: ChoiceOption[];
  value: string | undefined;
  onChange: (value: string) => void;
}) {
  const theme = useTheme();
  return (
    <View style={styles.optionList} accessibilityRole="radiogroup">
      {options.map((option) => {
        const selected = option.value === value;
        const tone = TONE_COLORS[option.tone ?? 'good'];
        return (
          <Pressable
            key={option.value}
            onPress={() => onChange(option.value)}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            style={({ pressed }) => [
              styles.option,
              {
                backgroundColor: theme.backgroundElement,
                borderColor: selected ? tone.background : 'transparent',
              },
              pressed && styles.pressed,
            ]}>
            <ThemedText type="heading" style={styles.flex}>
              {option.label}
            </ThemedText>
            <View style={!selected && value !== undefined ? styles.dimmed : undefined}>
              <IconCircle
                icon={TONE_META[option.tone ?? 'good'].icon}
                background={tone.background}
                color={tone.color}
                size={44}
              />
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const CHECK: SymbolViewProps['name'] = { ios: 'checkmark', android: 'check', web: 'check' };

/** Wrapping chips for "pick all that apply"; an `exclusive` option clears the rest. */
export function ChipSelect({
  options,
  value,
  exclusive,
  onChange,
}: {
  options: ChoiceOption[];
  value: string[];
  exclusive?: string;
  onChange: (value: string[]) => void;
}) {
  const theme = useTheme();

  function toggle(option: string) {
    if (value.includes(option)) return onChange(value.filter((item) => item !== option));
    if (option === exclusive) return onChange([option]);
    onChange([...value.filter((item) => item !== exclusive), option]);
  }

  return (
    <View style={styles.chips}>
      {options.map((option) => {
        const selected = value.includes(option.value);
        return (
          <Pressable
            key={option.value}
            onPress={() => toggle(option.value)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: selected }}
            style={({ pressed }) => [
              styles.chip,
              { backgroundColor: selected ? theme.primary : theme.backgroundSelected },
              pressed && styles.pressed,
            ]}>
            {selected && <SymbolView name={CHECK} size={16} tintColor={theme.onPrimary} />}
            <ThemedText type="smallBold" style={{ color: selected ? theme.onPrimary : theme.text }}>
              {option.label}
            </ThemedText>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * A clock time. Puts the picked time on whichever day is closest to `start`, so 12:30 AM
 * after a bedtime that starts at 11 PM lands on the right side of midnight.
 */
function nearest(picked: Date, start: Date) {
  const minutes = picked.getHours() * 60 + picked.getMinutes();
  const candidates = [-1, 0, 1].map((offset) => {
    const day = new Date(start);
    day.setHours(0, 0, 0, 0);
    day.setDate(day.getDate() + offset);
    return new Date(day.getTime() + minutes * 60_000);
  });
  return candidates.reduce((best, c) =>
    Math.abs(c.getTime() - start.getTime()) < Math.abs(best.getTime() - start.getTime()) ? c : best,
  );
}

/**
 * Time answer. Starts empty so the answer is the person's own: "Set time" fills in `start`,
 * then the system time picker takes over (compact pop-over on iOS, dialog on Android).
 * The web build, which has no native picker, keeps −/+ buttons.
 */
export function TimeAdjuster({
  value,
  start,
  stepMinutes,
  onChange,
  display = 'compact',
}: {
  value: Date | undefined;
  start: Date;
  stepMinutes: number;
  onChange: (value: Date) => void;
  /** compact = a tappable time pill (forms); spinner = a full-width wheel (one question per page). */
  display?: 'compact' | 'spinner';
}) {
  const theme = useTheme();
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';

  if (Platform.OS === 'web') {
    const shift = (direction: 1 | -1) =>
      onChange(value ? new Date(value.getTime() + direction * stepMinutes * 60_000) : start);
    return (
      <View style={styles.stepper}>
        <RoundButton label="Earlier" icon={MINUS} onPress={() => shift(-1)} />
        <ThemedText style={styles.value} themeColor={value ? 'text' : 'textSecondary'}>
          {value ? formatClock(value) : '--:--'}
        </ThemedText>
        <RoundButton label="Later" icon={PLUS} onPress={() => shift(1)} />
      </View>
    );
  }

  const onPick = (event: DateTimePickerEvent, date?: Date) => {
    if (event.type === 'set' && date) onChange(nearest(date, start));
  };

  if (!value || Platform.OS === 'android') {
    return (
      <Pressable
        accessibilityRole="button"
        onPress={() => {
          if (Platform.OS === 'android') {
            DateTimePickerAndroid.open({
              value: value ?? start,
              mode: 'time',
              minuteInterval: stepMinutes as 15,
              onChange: onPick,
            });
          } else {
            onChange(start);
          }
        }}
        style={({ pressed }) => [
          styles.timeButton,
          { backgroundColor: theme.backgroundSelected },
          pressed && styles.pressed,
        ]}>
        <SymbolView
          name={{ ios: 'clock', android: 'schedule', web: 'schedule' }}
          size={18}
          tintColor={theme.text}
        />
        <ThemedText type="smallBold">{value ? formatClock(value) : 'Set time'}</ThemedText>
      </Pressable>
    );
  }

  if (display === 'spinner') {
    return (
      <DateTimePicker
        value={value}
        mode="time"
        display="spinner"
        minuteInterval={stepMinutes as 15}
        onChange={onPick}
        themeVariant={scheme}
        style={styles.spinner}
      />
    );
  }

  return (
    <View style={styles.timeRow}>
      <DateTimePicker
        value={value}
        mode="time"
        display="compact"
        minuteInterval={stepMinutes as 15}
        onChange={onPick}
        themeVariant={scheme}
        accentColor={Palette.green}
      />
      <ThemedText type="small" themeColor="textSecondary">
        Tap the time to change it
      </ThemedText>
    </View>
  );
}

const MINUS: SymbolViewProps['name'] = { ios: 'minus', android: 'remove', web: 'remove' };
const PLUS: SymbolViewProps['name'] = { ios: 'plus', android: 'add', web: 'add' };

/** One row per number: label on the left, − value + on the right (like an iOS stepper). */
export function CounterList({
  fields,
  value,
  onChange,
}: {
  fields: CounterField[];
  value: Record<string, number>;
  onChange: (value: Record<string, number>) => void;
}) {
  const theme = useTheme();
  return (
    <View style={styles.counterList}>
      {fields.map((field, i) => {
        const current: number | undefined = value[field.id];
        const set = (next: number) =>
          onChange({
            ...value,
            [field.id]: Math.min(field.max, Math.max(field.min, next)),
          });
        const step = (direction: 1 | -1) =>
          set(current === undefined ? field.start : current + direction * field.step);
        return (
          <View
            key={field.id}
            style={[
              styles.counterRow,
              i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.border },
            ]}>
            <ThemedText type="small" style={styles.flex}>
              {field.label}
            </ThemedText>
            <View style={styles.stepper}>
              <RoundButton
                label={`Less ${field.label.toLowerCase()}`}
                icon={MINUS}
                disabled={current !== undefined && current <= field.min}
                onPress={() => step(-1)}
              />
              <ThemedText
                style={styles.value}
                themeColor={current === undefined ? 'textSecondary' : 'text'}
                accessibilityLabel={`${current ?? 'Not set'} ${field.unit}`}>
                {current === undefined
                  ? '—'
                  : `${current}${field.unit === '×' ? '×' : ` ${field.unit}`}`}
              </ThemedText>
              <RoundButton
                label={`More ${field.label.toLowerCase()}`}
                icon={PLUS}
                disabled={current !== undefined && current >= field.max}
                onPress={() => step(1)}
              />
            </View>
          </View>
        );
      })}
    </View>
  );
}

export function TextAnswer({
  value,
  placeholder,
  onChange,
}: {
  value: string;
  placeholder: string;
  onChange: (value: string) => void;
}) {
  const theme = useTheme();
  const MAX = 500;
  return (
    <View style={[styles.textBox, { backgroundColor: theme.backgroundSelected }]}>
      <TextInput
        multiline
        value={value}
        onChangeText={onChange}
        maxLength={MAX}
        placeholder={placeholder}
        placeholderTextColor={theme.textSecondary}
        style={[styles.textInput, { color: theme.text }]}
      />
      {value.length > 0 && (
        <ThemedText type="small" themeColor="textSecondary" style={styles.count}>
          {value.length}/{MAX}
        </ThemedText>
      )}
    </View>
  );
}

function RoundButton({
  label,
  icon,
  onPress,
  disabled,
}: {
  label: string;
  icon: SymbolViewProps['name'];
  onPress: () => void;
  disabled?: boolean;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={4}
      style={({ pressed }) => [
        styles.roundButton,
        { backgroundColor: theme.backgroundSelected },
        disabled && styles.dimmed,
        pressed && styles.pressed,
      ]}>
      <SymbolView name={icon} size={18} tintColor={theme.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  pressed: {
    opacity: 0.7,
  },
  dimmed: {
    opacity: 0.35,
  },
  optionList: {
    gap: Spacing.three - Spacing.one,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingVertical: Spacing.two,
    paddingLeft: Spacing.four,
    paddingRight: Spacing.two,
    borderRadius: 32,
    borderWidth: 2.5,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one + Spacing.half,
    paddingHorizontal: Spacing.three,
    minHeight: 44,
    paddingVertical: Spacing.two,
    borderRadius: 22,
  },
  timeButton: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three + Spacing.one,
    minHeight: 44,
    borderRadius: 22,
  },
  spinner: {
    alignSelf: 'stretch',
  },
  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    minHeight: 44,
  },
  counterList: {
    gap: 0,
  },
  counterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingVertical: Spacing.one,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  value: {
    minWidth: 64,
    textAlign: 'center',
    fontFamily: FontFamily.bold,
    fontSize: 18,
    lineHeight: 24,
    fontVariant: ['tabular-nums'],
  },
  roundButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textBox: {
    borderRadius: 20,
    padding: Spacing.three,
    minHeight: 96,
  },
  textInput: {
    flex: 1,
    fontFamily: FontFamily.medium,
    fontSize: 16,
    lineHeight: 22,
    textAlignVertical: 'top',
    ...Platform.select({ web: { outlineWidth: 0 } }),
  },
  count: {
    textAlign: 'right',
  },
});
