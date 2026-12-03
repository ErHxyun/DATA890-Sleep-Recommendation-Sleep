import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { Card } from '@/components/card';
import { InsightNote } from '@/components/insight-note';
import { Legend, NightBars } from '@/components/insights/night-bars';
import { SourceBadge } from '@/components/source-badge';
import { ThemedText } from '@/components/themed-text';
import { FontFamily, Spacing } from '@/constants/theme';
import {
  goalNights,
  MIN_NIGHTS,
  outcomeSummary,
  ruleComparisons,
  ruleLabel,
  trendTakeaway,
  type GoalNight,
  type OutcomeSummary,
  type RuleComparison,
} from '@/data/goal-insights';
import { formatOutcome, hasGoals, outcomeLabel, useActiveGoals } from '@/data/goals';
import type { NightRecord } from '@/data/history';
import { useCheckInLog } from '@/data/journal-store';
import { useTheme } from '@/hooks/use-theme';

/**
 * Insights for the person's goals: their target night by night, then each rule's nights split
 * into kept / not kept, compared on the target's measure.
 */
export function GoalsView({ history, days }: { history: NightRecord[]; days: number }) {
  const { goals, demo } = useActiveGoals();
  const log = useCheckInLog();

  if (!hasGoals(goals)) {
    return (
      <Card>
        <ThemedText type="heading">Set goals to see what works for you</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          Pick what you want to improve (like sleeping longer) and a few rules to try (like no
          alcohol before bed). After {MIN_NIGHTS} nights, this page compares your sleep on nights
          you kept each rule with nights you didn’t.
        </ThemedText>
        <Pressable onPress={() => router.push('/goals')} accessibilityRole="button">
          <ThemedText type="smallBold" themeColor="accent">
            Set your goals →
          </ThemedText>
        </Pressable>
      </Card>
    );
  }

  const nights = goalNights(goals, history, log, days);
  const summary = outcomeSummary(goals, nights);
  const rules = ruleComparisons(goals, nights, summary);

  return (
    <>
      {demo && (
        <ThemedText type="small" themeColor="textSecondary">
          Showing the demo person’s goals, set two weeks ago. Set your own to replace them.
        </ThemedText>
      )}
      <TargetCard summary={summary} nights={nights} />
      {rules.map((rule) => (
        <RuleCard key={rule.goal.id} rule={rule} summary={summary} nights={nights} />
      ))}
      <Pressable
        onPress={() => router.push('/goals')}
        accessibilityRole="button"
        style={styles.edit}>
        <ThemedText type="smallBold" themeColor="accent">
          Change your goals
        </ThemedText>
      </Pressable>
    </>
  );
}

function TargetCard({ summary, nights }: { summary: OutcomeSummary; nights: GoalNight[] }) {
  const theme = useTheme();
  const { def, goal } = summary;
  const format = (v: number) => formatOutcome(def, v);
  const enough = summary.nightsWithData >= MIN_NIGHTS;
  const takeaway = trendTakeaway(summary);
  const fixedTarget = def.targetValue(goal.target) !== null;
  const usesJournal = nights.some((n) => n.value?.from === 'journal');

  return (
    <Card>
      <View>
        <ThemedText type="smallBold" themeColor="accent">
          {summary.chosen ? 'Your target' : 'Measured by'}
        </ThemedText>
        <ThemedText type="heading">
          {summary.chosen ? outcomeLabel(goal) : `${def.metric} (set a target to change this)`}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {enough
            ? `${summary.reached} of ${summary.nightsWithData} nights ${fixedTarget ? 'reached it' : 'at or above your average'}\nAverage ${format(summary.average)}`
            : `${summary.nightsWithData} of ${MIN_NIGHTS} nights so far`}
        </ThemedText>
      </View>

      <NightBars
        bars={nights.map((n) => {
          const reached =
            n.value !== null &&
            (def.higherIsBetter
              ? n.value.value >= summary.target
              : n.value.value <= summary.target);
          return {
            date: n.date,
            value: n.value?.value ?? null,
            color: reached ? theme.seriesWith : theme.seriesWithout,
            note: n.value ? (reached ? 'reached' : 'below target') : undefined,
          };
        })}
        target={enough ? summary.target : undefined}
        format={format}
      />
      <Legend
        items={[
          {
            color: theme.seriesWith,
            label: fixedTarget ? 'Reached target' : 'At or above average',
          },
          { color: theme.seriesWithout, label: 'Below' },
          ...(enough
            ? [
                {
                  color: theme.text,
                  label: fixedTarget ? `Target ${format(summary.target)}` : 'Your average',
                  dashed: true,
                },
              ]
            : []),
        ]}
      />

      {!enough ? (
        <InsightNote
          takeaway={`Check in for ${MIN_NIGHTS} nights and your trend will show up here.`}
        />
      ) : (
        takeaway && <InsightNote takeaway={takeaway} />
      )}

      <View style={styles.sources}>
        <SourceBadge source="watch" />
        {usesJournal && <SourceBadge source="journal" />}
      </View>
    </Card>
  );
}

function RuleCard({
  rule,
  summary,
  nights,
}: {
  rule: RuleComparison;
  summary: OutcomeSummary;
  nights: GoalNight[];
}) {
  const theme = useTheme();
  const { def } = summary;
  const format = (v: number) => formatOutcome(def, v);
  const better = rule.state === 'compare' && summary.improved(rule.difference);
  const worse = rule.state === 'compare' && summary.improved(-rule.difference);
  const notable =
    Math.abs(rule.difference) >= (def.unit === 'minutes' ? 5 : 0.3) && (better || worse);

  return (
    <Card>
      <View style={styles.header}>
        <View style={styles.flex}>
          <ThemedText type="smallBold" themeColor="accent">
            Your rule
          </ThemedText>
          <ThemedText type="heading">{ruleLabel(rule.goal)}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {rule.logged === 0
              ? 'No nights logged yet'
              : `Kept ${rule.kept} of ${rule.logged} nights`}
          </ThemedText>
        </View>
        {rule.state === 'compare' && notable && (
          <View
            style={[
              styles.badge,
              { backgroundColor: better ? theme.greenSoft : theme.orangeSoft },
            ]}>
            <ThemedText type="smallBold">{formatOutcome(def, rule.difference, true)}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {def.metric.toLowerCase()}
            </ThemedText>
          </View>
        )}
      </View>

      <NightBars
        bars={nights.map((n) => {
          const kept = n.habits[rule.goal.id];
          return {
            date: n.date,
            value: n.value?.value ?? null,
            color:
              kept === true
                ? theme.seriesWith
                : kept === false
                  ? theme.seriesSelf
                  : theme.seriesWithout,
            note:
              kept === true ? 'rule kept' : kept === false ? 'rule not kept' : 'rule not logged',
          };
        })}
        format={format}
      />
      <Legend
        items={[
          { color: theme.seriesWith, label: 'Kept' },
          { color: theme.seriesSelf, label: 'Not kept' },
          { color: theme.seriesWithout, label: 'Not logged' },
        ]}
      />

      {rule.state === 'compare' && (
        <View style={styles.compare}>
          <CompareRow
            label={`Kept · ${rule.kept} ${rule.kept === 1 ? 'night' : 'nights'}`}
            value={rule.keptMean}
            max={Math.max(rule.keptMean, rule.brokenMean)}
            color={theme.seriesWith}
            format={format}
          />
          <CompareRow
            label={`Not kept · ${rule.broken} ${rule.broken === 1 ? 'night' : 'nights'}`}
            value={rule.brokenMean}
            max={Math.max(rule.keptMean, rule.brokenMean)}
            color={theme.seriesSelf}
            format={format}
          />
        </View>
      )}

      <InsightNote takeaway={rule.takeaway} />

      {rule.state === 'compare' && rule.early && (
        <View style={[styles.earlyPill, { backgroundColor: theme.yellowSoft }]}>
          <ThemedText type="smallBold">Early pattern: keep logging to see if it holds</ThemedText>
        </View>
      )}
    </Card>
  );
}

function CompareRow({
  label,
  value,
  max,
  color,
  format,
}: {
  label: string;
  value: number;
  max: number;
  color: string;
  format: (v: number) => string;
}) {
  return (
    <View style={styles.compareRow}>
      <ThemedText type="small" themeColor="textSecondary">
        {label}
      </ThemedText>
      <View style={styles.barRow}>
        <View style={styles.flex}>
          <View
            style={[
              styles.bar,
              { width: `${max > 0 ? (value / max) * 100 : 0}%`, backgroundColor: color },
            ]}
          />
        </View>
        <ThemedText type="small" style={styles.barValue}>
          {format(value)}
        </ThemedText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.three,
  },
  badge: {
    alignItems: 'center',
    borderRadius: 16,
    paddingHorizontal: Spacing.three - Spacing.one,
    paddingVertical: Spacing.one + Spacing.half,
  },
  compare: {
    gap: Spacing.two,
  },
  compareRow: {
    gap: 2,
  },
  barRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  bar: {
    height: 10,
    borderTopRightRadius: 4,
    borderBottomRightRadius: 4,
  },
  barValue: {
    width: 64,
    fontFamily: FontFamily.semibold,
    fontVariant: ['tabular-nums'],
  },
  earlyPill: {
    alignSelf: 'flex-start',
    paddingHorizontal: Spacing.three - Spacing.one,
    paddingVertical: Spacing.one,
    borderRadius: 14,
  },
  sources: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  edit: {
    alignSelf: 'center',
    padding: Spacing.two,
  },
});
