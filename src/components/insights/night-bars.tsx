import { useState } from 'react';
import { Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Line, Rect, Text as SvgText } from 'react-native-svg';

import { ThemedText } from '@/components/themed-text';
import { FontFamily, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export type NightBar = {
  date: Date;
  /** null = no data that night (drawn as an empty slot). */
  value: number | null;
  color: string;
  /** Shown under the readout when the bar is selected, e.g. "Rule kept". */
  note?: string;
};

const PLOT_HEIGHT = 110;
const AXIS_HEIGHT = 18;
const TOP = 14;
const GAP = 3;

const shortDate = (date: Date) =>
  date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
const axisDate = (date: Date) =>
  date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

/**
 * One bar per night, starting at zero so heights compare honestly, with an optional dashed
 * target line. Tap a night to read its value.
 */
export function NightBars({
  bars,
  target,
  format,
}: {
  bars: NightBar[];
  target?: number;
  format: (value: number) => string;
}) {
  const theme = useTheme();
  const [width, setWidth] = useState(0);
  const lastWithData = bars.map((b) => b.value !== null).lastIndexOf(true);
  const [selected, setSelected] = useState(Math.max(0, lastWithData));

  const values = bars.flatMap((b) => (b.value === null ? [] : [b.value]));
  const max = Math.max(1, ...values, target ?? 0) * 1.08;
  const slot = width / Math.max(1, bars.length);
  const barWidth = Math.max(2, slot - GAP);
  const y = (v: number) => TOP + (1 - v / max) * (PLOT_HEIGHT - TOP);
  const bar = bars[selected];

  return (
    <View style={styles.container}>
      <View style={styles.readout}>
        <ThemedText style={styles.readoutValue}>
          {bar?.value === null || !bar ? 'No data' : format(bar.value)}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {bar ? `Night ending ${shortDate(bar.date)}` : ''}
          {bar?.note ? ` · ${bar.note}` : ''}
        </ThemedText>
      </View>
      <View onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}>
        {width > 0 && (
          <Svg width={width} height={PLOT_HEIGHT + AXIS_HEIGHT}>
            {bars.map((b, i) =>
              b.value === null ? (
                <Rect
                  key={i}
                  x={i * slot + GAP / 2}
                  y={PLOT_HEIGHT - 3}
                  width={barWidth}
                  height={3}
                  rx={1.5}
                  fill={theme.backgroundSelected}
                />
              ) : (
                <Rect
                  key={i}
                  x={i * slot + GAP / 2}
                  y={y(b.value)}
                  width={barWidth}
                  height={PLOT_HEIGHT - y(b.value)}
                  rx={Math.min(4, barWidth / 2)}
                  fill={b.color}
                  opacity={i === selected ? 1 : 0.85}
                  stroke={i === selected ? theme.text : 'none'}
                  strokeWidth={i === selected ? 1.5 : 0}
                />
              ),
            )}
            {target !== undefined && (
              <>
                <Line
                  x1={0}
                  x2={width}
                  y1={y(target)}
                  y2={y(target)}
                  stroke={theme.text}
                  strokeOpacity={0.55}
                  strokeWidth={1}
                  strokeDasharray="4 4"
                />
              </>
            )}
            <Line
              x1={0}
              x2={width}
              y1={PLOT_HEIGHT}
              y2={PLOT_HEIGHT}
              stroke={theme.gridline}
              strokeWidth={1}
            />
            <SvgText
              x={0}
              y={PLOT_HEIGHT + 14}
              fontSize={10}
              fontFamily={FontFamily.medium}
              fill={theme.textSecondary}>
              {bars.length ? axisDate(bars[0].date) : ''}
            </SvgText>
            <SvgText
              x={width}
              y={PLOT_HEIGHT + 14}
              fontSize={10}
              fontFamily={FontFamily.medium}
              fill={theme.textSecondary}
              textAnchor="end">
              {bars.length ? axisDate(bars[bars.length - 1].date) : ''}
            </SvgText>
          </Svg>
        )}
        {width > 0 &&
          bars.map((b, i) => (
            <Pressable
              key={b.date.toISOString()}
              accessibilityLabel={`Show ${shortDate(b.date)}`}
              onPressIn={() => setSelected(i)}
              onHoverIn={() => setSelected(i)}
              style={[styles.hit, { left: i * slot, width: slot }]}
            />
          ))}
      </View>
    </View>
  );
}

export function Legend({
  items,
}: {
  /** `dashed`: a dashed line (e.g. the target), not a filled swatch. */
  items: { color: string; label: string; dashed?: boolean }[];
}) {
  return (
    <View style={styles.legend}>
      {items.map((item) => (
        <View key={item.label} style={styles.legendItem}>
          <View
            style={
              item.dashed
                ? [styles.dash, { borderColor: item.color }]
                : [styles.swatch, { backgroundColor: item.color }]
            }
          />
          <ThemedText type="small" themeColor="textSecondary">
            {item.label}
          </ThemedText>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: Spacing.two,
  },
  readout: {
    gap: 0,
  },
  readoutValue: {
    fontFamily: FontFamily.bold,
    fontSize: 16,
    lineHeight: 22,
  },
  hit: {
    position: 'absolute',
    top: 0,
    height: PLOT_HEIGHT,
  },
  legend: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.three,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one + Spacing.half,
  },
  dash: {
    width: 16,
    height: 0,
    borderTopWidth: 1.5,
    borderStyle: 'dashed',
  },
  swatch: {
    width: 12,
    height: 10,
    borderRadius: 3,
  },
});
