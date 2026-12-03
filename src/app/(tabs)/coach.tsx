import { router, useLocalSearchParams } from 'expo-router';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Card } from '@/components/card';
import { CrisisActions } from '@/components/crisis-actions';
import { IconCircle } from '@/components/icon-circle';
import { Screen } from '@/components/screen';
import { SegmentedControl } from '@/components/segmented-control';
import { ThemedText } from '@/components/themed-text';
import { FlagNotes, TipList } from '@/components/tip-list';
import { FontFamily, Palette, Spacing, type ThemeColor } from '@/constants/theme';
import { CHRONOTYPE_LABELS, SCHEDULE_LABELS, shiftWorkSchedule, useProfile } from '@/data/profile';
import { useSource } from '@/data/source';
import { useFeedback } from '@/data/feedback-store';
import { bedtimeGoal, GOAL_WINDOW_MINUTES, type GoalProgress } from '@/data/goal';
import {
  goalsProgress,
  useActiveGoals,
  type GoalProgress as JournalGoalProgress,
} from '@/data/goals';
import { useCheckInLog } from '@/data/journal-store';
import { scheduleNote, type RuleEvaluation, type RuleStatus } from '@/data/recommend';
import { evaluateSafety, mentionsCrisis, type SafetyCheck, type SafetyResult } from '@/data/safety';
import { askAvailable, askCoach, askContext, type AskAnswer } from '@/data/ask';

import { formatClock } from '@/data/sleep-math';
import { tipsForRecommendation } from '@/data/tips';
import type { RecommendationPlan } from '@/data/selector';
import type { Recommendation } from '@/data/types';
import { useRecommendationPlan, type SelectorStatus } from '@/hooks/use-recommendation-plan';
import { useTheme } from '@/hooks/use-theme';

type AskContext = ReturnType<typeof askContext>;

export default function CoachScreen() {
  const theme = useTheme();
  const profile = useProfile();
  const source = useSource();
  const personaName = profile?.name ?? source.personaName;
  const subtitle = personaName ? `${personaName}’s plan` : 'Your plan';
  const { history, answers, evaluations, plan, status } = useRecommendationPlan();
  const { others } = plan;
  const safety = evaluateSafety(history, answers.morning);
  const goal = bedtimeGoal(history);
  const { goals } = useActiveGoals();
  const checkInLog = useCheckInLog();
  const progress = goalsProgress(goals, history, checkInLog);
  const note = scheduleNote(answers, shiftWorkSchedule(profile));
  // Today's safety banner opens Coach on the Safety view.
  const params = useLocalSearchParams<{ view?: string }>();
  const [view, setView] = useState<'plan' | 'safety' | 'why'>(
    params.view === 'safety' ? 'safety' : 'plan',
  );
  // The tab stays mounted, so a later tap on the banner arrives as a changed param.
  const [seenView, setSeenView] = useState(params.view);
  if (params.view !== seenView) {
    setSeenView(params.view);
    if (params.view === 'safety') setView('safety');
  }

  // Crisis support replaces coaching entirely; no goals or suggestions alongside it.
  if (safety.level === 'urgent') {
    return (
      <Screen title="Coach" subtitle={subtitle}>
        <CrisisCard />
        <SafetyCard safety={safety} />
      </Screen>
    );
  }

  return (
    <Screen title="Coach" subtitle={subtitle}>
      <SegmentedControl
        options={[
          { value: 'plan', label: 'Plan' },
          { value: 'safety', label: 'Safety', alert: safety.level !== 'clear' },
          { value: 'why', label: 'Why' },
        ]}
        value={view}
        onChange={setView}
      />

      {view === 'plan' && (
        <>
          {profile && (
            <Pressable
              onPress={() => router.push('/profile')}
              accessibilityRole="button"
              style={({ pressed }) => pressed && styles.pressed}>
              <Card style={styles.row}>
                <IconCircle
                  icon={{
                    ios: 'person.crop.circle',
                    android: 'account_circle',
                    web: 'account_circle',
                  }}
                  background={theme.backgroundSelected}
                  color={theme.text}
                  size={40}
                />
                <View style={styles.flex}>
                  <ThemedText type="smallBold">Your profile</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    {CHRONOTYPE_LABELS[profile.chronotype]} · {SCHEDULE_LABELS[profile.schedule]}
                  </ThemedText>
                </View>
                <ThemedText type="smallBold" themeColor="accent">
                  Edit
                </ThemedText>
              </Card>
            </Pressable>
          )}
          {progress.length > 0 ? <GoalsCard progress={progress} /> : <GoalCard goal={goal} />}
          {note && (
            <Card>
              <ThemedText type="smallBold" themeColor="textSecondary">
                A note about your schedule
              </ThemedText>
              <FlagNotes flags={[note]} />
            </Card>
          )}
          {/* Today's focus lives on the Today tab; Coach lists the other suggestions. */}
          {others.length > 0 && <AlsoSuggested recommendations={others} />}
          <AskCoachCard
            context={askContext({ history, evaluations, plan, goals: progress, profile })}
          />
        </>
      )}

      {view === 'safety' && <SafetyCard safety={safety} />}

      {view === 'why' && (
        <>
          <RankingCard plan={plan} status={status} />
          <RuleList evaluations={evaluations} />
          <FeedbackCard evaluations={evaluations} />
        </>
      )}
    </Screen>
  );
}

/** Other suggestions that fired today, as one compact list instead of full cards. */
function AlsoSuggested({ recommendations }: { recommendations: Recommendation[] }) {
  const theme = useTheme();
  const [open, setOpen] = useState<string | null>(null);
  return (
    <Card>
      <ThemedText type="smallBold" themeColor="textSecondary">
        More suggestions today
      </ThemedText>
      {recommendations.map((recommendation, i) => {
        const expanded = open === recommendation.id;
        return (
          <View
            key={recommendation.id}
            style={[styles.alsoRow, i > 0 && { borderTopWidth: 1, borderTopColor: theme.border }]}>
            <Pressable
              onPress={() => setOpen(expanded ? null : recommendation.id)}
              accessibilityRole="button"
              accessibilityState={{ expanded }}
              style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
              <View style={styles.flex}>
                <ThemedText type="smallBold">{recommendation.title}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {recommendation.action}
                </ThemedText>
              </View>
              <SymbolView
                name={{
                  ios: expanded ? 'chevron.up' : 'chevron.down',
                  android: expanded ? 'expand_less' : 'expand_more',
                  web: expanded ? 'expand_less' : 'expand_more',
                }}
                size={16}
                tintColor={theme.textSecondary}
              />
            </Pressable>
            {expanded && (
              <View style={styles.alsoDetail}>
                <ThemedText type="small">{recommendation.why}</ThemedText>
                <FlagNotes flags={tipsForRecommendation(recommendation.id).flags} />
                <TipList
                  set={tipsForRecommendation(recommendation.id, recommendation.tipAspect)}
                  limit={1}
                  currentStep={recommendation.tipStep}
                />
                {recommendation.learnTopic && (
                  <Pressable
                    onPress={() =>
                      router.push({
                        pathname: '/topic/[id]',
                        params: { id: recommendation.learnTopic as string },
                      })
                    }
                    accessibilityRole="link">
                    <ThemedText type="smallBold" themeColor="accent">
                      Learn why this works →
                    </ThemedText>
                  </Pressable>
                )}
              </View>
            )}
          </View>
        );
      })}
    </Card>
  );
}

const RANKING_STATUS: Record<SelectorStatus, string> = {
  off: 'Ordered by the fixed rule priority (no selector connected).',
  loading: 'Asking the selector to order today’s suggestions…',
  selector: 'Ordered by the AI selector, from the suggestions the rules allowed.',
  fallback: 'The selector’s answer couldn’t be used, so the fixed rule priority is shown.',
};

/** Who chose today's order, the selector's reason, and any problems with its answer. */
function RankingCard({ plan, status }: { plan: RecommendationPlan; status: SelectorStatus }) {
  return (
    <Card>
      <ThemedText type="heading">How today’s order was chosen</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        {RANKING_STATUS[status]}
      </ThemedText>
      {plan.explanation && <ThemedText type="small">{plan.explanation}</ThemedText>}
      {plan.problems?.map((problem) => (
        <ThemedText key={problem} type="small" themeColor="warning">
          {problem}
        </ThemedText>
      ))}
    </Card>
  );
}

/** Suggested and not-needed rules up front; the ones still waiting for data fold away. */
function RuleList({ evaluations }: { evaluations: RuleEvaluation[] }) {
  const [showAll, setShowAll] = useState(false);
  const order: RuleStatus[] = ['fired', 'notNeeded', 'needsData'];
  const sorted = [...evaluations].sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status));
  const decided = sorted.filter((e) => e.status !== 'needsData');
  const waiting = sorted.filter((e) => e.status === 'needsData');
  const count = (status: RuleStatus) => evaluations.filter((e) => e.status === status).length;
  const shown = showAll ? sorted : decided;

  return (
    <Card>
      <View>
        <ThemedText type="heading">How your coach decided</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {count('fired')} suggested · {count('notNeeded')} not needed · {count('needsData')} need
          more data. Only suggestions your own data supports are made.
        </ThemedText>
      </View>
      <View>
        {shown.map((evaluation, i) => (
          <RuleRow key={evaluation.id} evaluation={evaluation} first={i === 0} />
        ))}
      </View>
      {waiting.length > 0 && (
        <Pressable onPress={() => setShowAll((value) => !value)} accessibilityRole="button">
          <ThemedText type="smallBold" themeColor="accent">
            {showAll ? 'Show less' : `Show ${waiting.length} waiting for more data`}
          </ThemedText>
        </Pressable>
      )}
    </Card>
  );
}

/** The person's own goals from the sleep journal, with the last 7 days from their check-ins. */
function GoalsCard({ progress }: { progress: JournalGoalProgress[] }) {
  const theme = useTheme();
  return (
    <Card>
      <View style={styles.row}>
        <IconCircle
          icon={{ ios: 'scope', android: 'track_changes', web: 'track_changes' }}
          background={theme.greenSoft}
          color={Palette.green}
          size={44}
        />
        <View style={styles.flex}>
          <ThemedText type="smallBold" themeColor="accent">
            {progress.length === 1 ? 'Your goal' : 'Your goals'}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            Last 7 days, from your check-ins and watch
          </ThemedText>
        </View>
        <Pressable onPress={() => router.push('/goals')} accessibilityRole="button" hitSlop={8}>
          <ThemedText type="smallBold" themeColor="accent">
            Edit
          </ThemedText>
        </Pressable>
      </View>
      {progress.map((p) => (
        <View key={p.key} style={styles.goalBlock}>
          <View style={styles.row}>
            <ThemedText type="smallBold" style={styles.flex}>
              {p.type === 'outcome' ? `Target: ${p.label}` : p.label}
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {p.answered === 0 ? 'No data yet' : `${p.met} of ${p.answered}`}
            </ThemedText>
          </View>
          <View style={styles.week}>
            {p.days.map((day) => (
              <View key={day.day} style={styles.day}>
                <ThemedText type="small" themeColor="textSecondary">
                  {day.date.toLocaleDateString('en-US', { weekday: 'narrow' })}
                </ThemedText>
                <View
                  style={[
                    styles.dayDot,
                    {
                      backgroundColor:
                        day.status === 'met'
                          ? Palette.green
                          : day.status === 'missed'
                            ? theme.orangeSoft
                            : theme.backgroundSelected,
                    },
                  ]}>
                  {day.status === 'met' && (
                    <ThemedText style={[styles.check, { color: '#FFFFFF' }]}>✓</ThemedText>
                  )}
                </View>
              </View>
            ))}
          </View>
        </View>
      ))}
    </Card>
  );
}

function GoalCard({ goal }: { goal: GoalProgress }) {
  const theme = useTheme();
  return (
    <Card>
      <View style={styles.row}>
        <IconCircle
          icon={{ ios: 'scope', android: 'track_changes', web: 'track_changes' }}
          background={theme.greenSoft}
          color={Palette.green}
          size={44}
        />
        <View style={styles.flex}>
          <ThemedText type="smallBold" themeColor="accent">
            Your goal
          </ThemedText>
          <ThemedText type="heading">{goal.title}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            In bed within {GOAL_WINDOW_MINUTES} minutes of {formatClock(goal.target)}
          </ThemedText>
        </View>
      </View>

      <View style={styles.week}>
        {goal.days.map((day) => (
          <View key={day.date.toISOString()} style={styles.day}>
            <ThemedText type="small" themeColor="textSecondary">
              {day.date.toLocaleDateString('en-US', { weekday: 'narrow' })}
            </ThemedText>
            <View
              style={[
                styles.dayDot,
                { backgroundColor: day.onTarget ? Palette.green : theme.backgroundSelected },
              ]}>
              {day.onTarget && (
                <ThemedText style={[styles.check, { color: '#FFFFFF' }]}>✓</ThemedText>
              )}
            </View>
            <ThemedText style={styles.dayTime} themeColor="textSecondary">
              {formatClock(day.bedtime).replace(' ', '')}
            </ThemedText>
          </View>
        ))}
      </View>

      <ThemedText type="smallBold">
        {goal.onTarget} of the last {goal.days.length} nights on target
        {goal.streak > 1 ? ` · ${goal.streak}-night streak` : ''}
      </ThemedText>
      <Pressable onPress={() => router.push('/goals')} accessibilityRole="button">
        <ThemedText type="smallBold" themeColor="accent">
          Set your own goals →
        </ThemedText>
      </Pressable>
    </Card>
  );
}

const SAFETY_HEADER: Record<
  SafetyResult['level'],
  { title: string; body: string; tone: ThemeColor; icon: SymbolViewProps['name'] }
> = {
  clear: {
    title: 'No safety concerns',
    body: 'Nothing in your recent nights or notes needs a clinician’s attention right now.',
    tone: 'greenSoft',
    icon: { ios: 'checkmark.shield', android: 'verified_user', web: 'verified_user' },
  },
  clinician: {
    title: 'Worth checking in with a clinician',
    body: 'Something below is outside what sleep coaching can address. Consider talking with your primary care provider.',
    tone: 'orangeSoft',
    icon: { ios: 'stethoscope', android: 'stethoscope', web: 'stethoscope' },
  },
  urgent: {
    title: 'Please reach out for support now',
    body: 'See the crisis contacts at the top of this page.',
    tone: 'orangeSoft',
    icon: { ios: 'exclamationmark.triangle', android: 'warning', web: 'warning' },
  },
};

function SafetyCard({ safety }: { safety: SafetyResult }) {
  const theme = useTheme();
  const header = SAFETY_HEADER[safety.level];
  return (
    <Card>
      <View style={[styles.safetyHeader, { backgroundColor: theme[header.tone] }]}>
        <IconCircle
          icon={header.icon}
          background={theme.backgroundElement}
          color={safety.level === 'clear' ? theme.positive : theme.warning}
          size={40}
        />
        <View style={styles.flex}>
          <ThemedText type="smallBold">Safety check</ThemedText>
          <ThemedText type="heading">{header.title}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {header.body}
          </ThemedText>
        </View>
      </View>
      {safety.checks.map((check) => (
        <SafetyRow key={check.id} check={check} />
      ))}
      <ThemedText type="small" themeColor="textSecondary">
        These checks run before any coaching. Thresholds are placeholders pending clinical review.
        If you are in crisis, call or text 988 (US) or your local emergency number.
      </ThemedText>
    </Card>
  );
}

function SafetyRow({ check }: { check: SafetyCheck }) {
  const theme = useTheme();
  const mark = { ok: '✓', flag: '!', pending: '…' }[check.status];
  const color = { ok: theme.positive, flag: theme.warning, pending: theme.textSecondary }[
    check.status
  ];
  return (
    <View style={styles.checkRow}>
      <View style={[styles.mark, { borderColor: color }]}>
        <ThemedText style={[styles.markText, { color }]}>{mark}</ThemedText>
      </View>
      <View style={styles.flex}>
        <ThemedText type="smallBold">{check.label}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {check.detail}
        </ThemedText>
      </View>
    </View>
  );
}

function CrisisCard() {
  const theme = useTheme();
  return (
    <Card tone="orangeSoft">
      <ThemedText type="heading">You don’t have to go through this alone</ThemedText>
      <ThemedText type="small">
        If you are thinking about harming yourself, call or text{' '}
        <ThemedText type="smallBold">988</ThemedText> (Suicide & Crisis Lifeline, US) now, or call
        your local emergency number. If you are outside the US, contact your local crisis line.
      </ThemedText>
      <CrisisActions />
      <ThemedText type="small" style={{ color: theme.textSecondary }}>
        Sleep coaching is paused while this is showing.
      </ThemedText>
    </Card>
  );
}

const STATUS_META: Record<RuleStatus, { label: string; tone: ThemeColor; text: ThemeColor }> = {
  fired: { label: 'Suggested', tone: 'greenSoft', text: 'positive' },
  notNeeded: { label: 'Not needed', tone: 'backgroundSelected', text: 'textSecondary' },
  needsData: { label: 'Needs data', tone: 'yellowSoft', text: 'text' },
};

function RuleRow({ evaluation, first }: { evaluation: RuleEvaluation; first: boolean }) {
  const theme = useTheme();
  const clinician = evaluation.level === 'clinician' && evaluation.status === 'fired';
  const meta = clinician
    ? { label: 'Ask your clinician', tone: 'orangeSoft' as const, text: 'warning' as const }
    : STATUS_META[evaluation.status];
  return (
    <View style={[styles.ruleRow, !first && { borderTopWidth: 1, borderTopColor: theme.border }]}>
      <View style={styles.ruleHeader}>
        <ThemedText type="smallBold" style={styles.flex}>
          {evaluation.name}
        </ThemedText>
        <View style={[styles.pill, { backgroundColor: theme[meta.tone] }]}>
          <ThemedText style={[styles.pillText, { color: theme[meta.text] }]}>
            {meta.label}
          </ThemedText>
        </View>
      </View>
      <ThemedText type="small" themeColor="textSecondary">
        {evaluation.reason}
      </ThemedText>
    </View>
  );
}

function FeedbackCard({ evaluations }: { evaluations: RuleEvaluation[] }) {
  const feedback = useFeedback();
  const titles = Object.fromEntries(
    evaluations.flatMap((e) =>
      e.recommendation ? [[e.recommendation.id, e.recommendation.title]] : [],
    ),
  );
  const entries = Object.entries(feedback);
  return (
    <Card>
      <ThemedText type="heading">Your feedback</ThemedText>
      {entries.length === 0 ? (
        <ThemedText type="small" themeColor="textSecondary">
          Tap 👍 or 👎 on a suggestion. Your coach will show more of what helps and less of what
          doesn’t.
        </ThemedText>
      ) : (
        entries.map(([id, value]) => (
          <View key={id} style={styles.row}>
            <ThemedText style={styles.thumb}>{value === 'up' ? '👍' : '👎'}</ThemedText>
            <ThemedText type="small" style={styles.flex}>
              {titles[id] ?? id}
            </ThemedText>
          </View>
        ))
      )}
    </Card>
  );
}

/**
 * Ask your coach: questions about today's plan, answered by the coach service from the person's
 * own numbers and the knowledge graph (src/data/ask.ts, server/ask.ts). Crisis language is caught
 * here and answered with the 988 card instead of being sent.
 */
function AskCoachCard({ context }: { context: AskContext }) {
  const theme = useTheme();
  const [question, setQuestion] = useState('');
  const [state, setState] = useState<
    | { kind: 'idle' }
    | { kind: 'loading'; question: string }
    | { kind: 'answer'; question: string; answer: AskAnswer }
    | { kind: 'error'; message: string }
    | { kind: 'crisis' }
  >({ kind: 'idle' });

  async function send(text = question) {
    const q = text.trim();
    if (!q || state.kind === 'loading') return;
    if (mentionsCrisis(q)) return setState({ kind: 'crisis' });
    setState({ kind: 'loading', question: q });
    try {
      const answer = await askCoach(q, context);
      setState({ kind: 'answer', question: q, answer });
      setQuestion('');
    } catch (error) {
      setState({
        kind: 'error',
        message:
          error instanceof Error && error.name === 'AbortError'
            ? 'The coach took too long to answer. Try again in a moment.'
            : 'The coach couldn’t answer right now. Try again in a moment.',
      });
    }
  }

  return (
    <Card>
      <View style={styles.row}>
        <IconCircle
          icon={{ ios: 'bubble.left.and.text.bubble.right', android: 'forum', web: 'forum' }}
          background={theme.lavenderSoft}
          color={Palette.lavender}
          size={40}
        />
        <View style={styles.flex}>
          <ThemedText type="heading">Ask your coach</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {askAvailable
              ? 'About your plan, your data and why it works'
              : 'Not connected in this build'}
          </ThemedText>
        </View>
      </View>

      {askAvailable && (
        <>
          <View style={styles.askChips}>
            {ASK_SUGGESTIONS.map((s) => (
              <Pressable
                key={s}
                onPress={() => void send(s)}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.askChip,
                  { backgroundColor: theme.backgroundSelected },
                  pressed && styles.pressed,
                ]}>
                <ThemedText type="small">{s}</ThemedText>
              </Pressable>
            ))}
          </View>
          <View style={styles.askRow}>
            <TextInput
              value={question}
              onChangeText={setQuestion}
              onSubmitEditing={() => void send()}
              returnKeyType="send"
              maxLength={500}
              placeholder="Why is a steady bedtime so important?"
              placeholderTextColor={theme.textSecondary}
              style={[
                styles.askInput,
                styles.flex,
                { backgroundColor: theme.background, color: theme.text },
              ]}
            />
            <Pressable
              onPress={() => void send()}
              disabled={!question.trim() || state.kind === 'loading'}
              accessibilityRole="button"
              accessibilityLabel="Send question"
              style={({ pressed }) => [
                styles.askSend,
                { backgroundColor: theme.primary },
                (!question.trim() || state.kind === 'loading') && styles.dimmed,
                pressed && styles.pressed,
              ]}>
              <SymbolView
                name={{ ios: 'arrow.up', android: 'arrow_upward', web: 'arrow_upward' }}
                size={18}
                tintColor={theme.onPrimary}
              />
            </Pressable>
          </View>
        </>
      )}

      {state.kind === 'loading' && (
        <View style={styles.row}>
          <ActivityIndicator color={theme.textSecondary} />
          <ThemedText type="small" themeColor="textSecondary" style={styles.flex}>
            Thinking about “{state.question}”… (the first question can take up to a minute)
          </ThemedText>
        </View>
      )}
      {state.kind === 'answer' && (
        <View style={[styles.askAnswer, { backgroundColor: theme.background }]}>
          <ThemedText type="smallBold" themeColor="textSecondary">
            {state.question}
          </ThemedText>
          <ThemedText>{state.answer.answer}</ThemedText>
          {state.answer.basedOn.length > 0 && (
            <ThemedText type="small" themeColor="textSecondary">
              Based on {state.answer.basedOn.join(', ')}
            </ThemedText>
          )}
        </View>
      )}
      {state.kind === 'error' && (
        <ThemedText type="small" themeColor="warning">
          {state.message}
        </ThemedText>
      )}
      {state.kind === 'crisis' && (
        <View style={styles.askAnswer}>
          <ThemedText type="smallBold">You don’t have to go through this alone.</ThemedText>
          <ThemedText type="small">
            If you are thinking about harming yourself, call or text 988 (US) or your local
            emergency number now.
          </ThemedText>
          <CrisisActions />
        </View>
      )}

      <ThemedText type="small" themeColor="textSecondary">
        Answers explain your suggestions from your own numbers and clinician-reviewed content; no
        new medical advice. Your question and your plan’s numbers go to the coach service; the
        question isn’t stored.
      </ThemedText>
    </Card>
  );
}

const ASK_SUGGESTIONS = [
  'Why is this my focus today?',
  'What’s my clearest pattern?',
  'How does this help my sleep?',
];

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  goalBlock: {
    gap: Spacing.two,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  pressed: {
    opacity: 0.7,
  },
  alsoRow: {
    paddingVertical: Spacing.two + Spacing.one,
    gap: Spacing.two,
  },
  alsoDetail: {
    gap: Spacing.two,
  },
  week: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  day: {
    alignItems: 'center',
    gap: Spacing.one,
  },
  dayDot: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  check: {
    fontFamily: FontFamily.bold,
    fontSize: 14,
    lineHeight: 18,
  },
  dayTime: {
    fontSize: 10,
    lineHeight: 14,
    fontFamily: FontFamily.medium,
  },
  safetyHeader: {
    flexDirection: 'row',
    gap: Spacing.three,
    padding: Spacing.three,
    borderRadius: 20,
  },
  checkRow: {
    flexDirection: 'row',
    gap: Spacing.three - Spacing.one,
  },
  mark: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  markText: {
    fontFamily: FontFamily.bold,
    fontSize: 12,
    lineHeight: 16,
  },
  ruleRow: {
    gap: Spacing.one,
    paddingVertical: Spacing.two + Spacing.one,
  },
  ruleHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.two,
  },
  pill: {
    paddingHorizontal: Spacing.two + Spacing.one,
    paddingVertical: Spacing.half,
    borderRadius: 12,
  },
  pillText: {
    fontFamily: FontFamily.bold,
    fontSize: 11,
    lineHeight: 16,
  },
  thumb: {
    fontSize: 18,
    lineHeight: 24,
  },
  askChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  askChip: {
    borderRadius: 18,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    minHeight: 36,
    justifyContent: 'center',
  },
  askRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  askSend: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  askAnswer: {
    borderRadius: 18,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  dimmed: {
    opacity: 0.4,
  },
  askInput: {
    minHeight: 48,
    borderRadius: 24,
    paddingHorizontal: Spacing.three,
    fontFamily: FontFamily.medium,
    fontSize: 15,
  },
});
