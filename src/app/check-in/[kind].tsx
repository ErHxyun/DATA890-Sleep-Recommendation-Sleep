import { router, useLocalSearchParams } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useRef, useState, type ComponentRef } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  ChipSelect,
  CounterList,
  OptionList,
  TextAnswer,
  TimeAdjuster,
} from '@/components/check-in/answers';
import { AlignmentCard } from '@/components/alignment-card';
import { Card } from '@/components/card';
import { IconCircle } from '@/components/icon-circle';
import { PrimaryButton } from '@/components/primary-button';
import { ThemedText } from '@/components/themed-text';
import { MaxContentWidth, Palette, Spacing } from '@/constants/theme';
import { alignMorningCheckIn, lastNightExercise } from '@/data/alignment';
import {
  CHECK_INS,
  initialAnswer,
  isAnswered,
  isShown,
  timeFromMinutes,
  type Answer,
  type CheckInKind,
  type Question,
} from '@/data/journal-questions';
import { rulesMetBy, useGoals } from '@/data/goals';
import { saveCheckIn, useCheckInLog, useCheckIns } from '@/data/journal-store';
import { lastNightOf, useSource } from '@/data/source';
import { useTheme } from '@/hooks/use-theme';

/** Opened from a deep link there's nothing to go back to, so fall back to Today. */
function close() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

/**
 * One question per page, NSF sleep diary items in order. Pages are exactly one screen wide:
 * swipe or tap Continue to move on, swipe back to change an answer. Swiping forward stops at
 * the first unanswered question. Questions that don't apply (how many drinks, after "no
 * caffeine") are skipped.
 */
export default function CheckInScreen() {
  const { kind: rawKind } = useLocalSearchParams<{ kind: string }>();
  const kind: CheckInKind = rawKind === 'evening' ? 'evening' : 'morning';
  const { title, questions } = CHECK_INS[kind];

  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const pager = useRef<ComponentRef<typeof ScrollView>>(null);
  const previous = useCheckIns()[kind];
  const [answers, setAnswers] = useState<Record<string, Answer>>(() => {
    // Editing a saved check-in starts from its answers instead of the pre-fills.
    if (previous) return previous.answers;
    const initial: Record<string, Answer> = {};
    for (const question of questions) {
      const answer = initialAnswer(question);
      if (answer !== undefined) initial[question.id] = answer;
    }
    return initial;
  });
  const [step, setStep] = useState(0);
  const [done, setDone] = useState(false);

  const pages = questions.filter((q) => isShown(q, answers));
  const firstOpen = pages.findIndex((q) => !isAnswered(q, answers[q.id]));
  // Pages you can reach: everything up to and including the first unanswered question.
  const reachable = firstOpen === -1 ? pages.length : firstOpen + 1;
  const current = Math.min(step, reachable - 1);
  const question = pages[current];
  const isLast = current === pages.length - 1;

  function goTo(index: number) {
    setStep(index);
    pager.current?.scrollTo({ x: index * width, animated: true });
  }

  function goBack() {
    if (current > 0) goTo(current - 1);
    else close();
  }

  function goNext() {
    if (!isLast) return goTo(current + 1);
    // Drop answers to questions that ended up skipped (e.g. drinks after "no caffeine").
    const kept = Object.fromEntries(
      Object.entries(answers).filter(([id]) => pages.some((q) => q.id === id)),
    );
    saveCheckIn({ kind, completedAt: new Date(), answers: kept });
    setDone(true);
  }

  return (
    <View
      style={[
        styles.screen,
        { backgroundColor: theme.background, paddingTop: insets.top + Spacing.three },
      ]}>
      <View style={styles.column}>
        <View style={styles.header}>
          <Pressable
            onPress={done ? close : goBack}
            accessibilityRole="button"
            accessibilityLabel={done || current === 0 ? 'Close' : 'Previous question'}
            style={({ pressed }) => [
              styles.backButton,
              { borderColor: theme.backgroundSelected },
              pressed && styles.pressed,
            ]}>
            <SymbolView
              name={
                done || current === 0
                  ? { ios: 'xmark', android: 'close', web: 'close' }
                  : { ios: 'chevron.left', android: 'chevron_left', web: 'chevron_left' }
              }
              size={18}
              tintColor={theme.text}
            />
          </Pressable>
          <ThemedText type="heading" style={styles.flex} numberOfLines={1}>
            {title}
          </ThemedText>
          {!done && (
            <View style={[styles.stepPill, { backgroundColor: theme.backgroundSelected }]}>
              <ThemedText type="smallBold" themeColor="textSecondary">
                {current + 1} OF {pages.length}
              </ThemedText>
            </View>
          )}
        </View>

        {!done && (
          <View style={[styles.progressTrack, { backgroundColor: theme.backgroundSelected }]}>
            <View
              style={[
                styles.progressFill,
                {
                  backgroundColor: Palette.green,
                  width: `${((current + 1) / pages.length) * 100}%`,
                },
              ]}
            />
          </View>
        )}
      </View>

      {done ? (
        <DoneView kind={kind} answers={answers} bottomInset={insets.bottom} />
      ) : (
        <>
          <ScrollView
            ref={pager}
            horizontal
            pagingEnabled
            bounces={false}
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            onMomentumScrollEnd={(e) =>
              setStep(Math.round(e.nativeEvent.contentOffset.x / Math.max(1, width)))
            }
            style={styles.pager}>
            {pages.slice(0, reachable).map((q) => (
              <ScrollView
                key={q.id}
                style={{ width }}
                contentContainerStyle={styles.pageContent}
                keyboardDismissMode="interactive"
                automaticallyAdjustKeyboardInsets>
                <View style={[styles.column, styles.body]}>
                  <View style={styles.questionHeader}>
                    <ThemedText type="subtitle" style={styles.questionTitle}>
                      {q.title}
                    </ThemedText>
                    {q.subtitle && (
                      <ThemedText themeColor="textSecondary" style={styles.center}>
                        {q.subtitle}
                      </ThemedText>
                    )}
                  </View>

                  <AnswerInput
                    question={q}
                    value={answers[q.id]}
                    onChange={(value) => setAnswers((prev) => ({ ...prev, [q.id]: value }))}
                  />

                  {q.kind === 'text' && (
                    <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
                      Journal notes aren&apos;t monitored in real time. If you&apos;re in crisis or
                      thinking about harming yourself, call or text 988 (US) or your local emergency
                      number.
                    </ThemedText>
                  )}
                </View>
              </ScrollView>
            ))}
          </ScrollView>

          <View
            style={[styles.column, styles.footer, { paddingBottom: insets.bottom + Spacing.four }]}>
            <PrimaryButton
              label={isLast ? 'Save check-in' : question.optional ? 'Continue or skip' : 'Continue'}
              disabled={!isAnswered(question, answers[question.id])}
              onPress={goNext}
            />
          </View>
        </>
      )}
    </View>
  );
}

function AnswerInput({
  question,
  value,
  onChange,
}: {
  question: Question;
  value: Answer | undefined;
  onChange: (value: Answer) => void;
}) {
  switch (question.kind) {
    case 'single':
      return (
        <OptionList
          options={question.options}
          value={typeof value === 'string' ? value : undefined}
          onChange={onChange}
        />
      );
    case 'multi':
      return (
        <ChipSelect
          options={question.options}
          exclusive={question.exclusive}
          value={Array.isArray(value) ? value : []}
          onChange={onChange}
        />
      );
    case 'time':
      return (
        <TimeAdjuster
          value={value instanceof Date ? value : undefined}
          start={timeFromMinutes(question.startMinutes)}
          stepMinutes={question.stepMinutes}
          display="spinner"
          onChange={onChange}
        />
      );
    case 'counter':
      return (
        <CounterList
          fields={question.fields}
          value={
            value && typeof value === 'object' && !Array.isArray(value) && !(value instanceof Date)
              ? value
              : {}
          }
          onChange={onChange}
        />
      );
    case 'text':
      return (
        <TextAnswer
          value={typeof value === 'string' ? value : ''}
          placeholder={question.placeholder}
          onChange={onChange}
        />
      );
  }
}

function DoneView({
  kind,
  answers,
  bottomInset,
}: {
  kind: CheckInKind;
  answers: Record<string, Answer>;
  bottomInset: number;
}) {
  const source = useSource();
  const checkInLog = useCheckInLog();
  const lastNight = lastNightOf(source);
  const goals = useGoals();
  const results = rulesMetBy(goals, kind, answers, new Date());
  return (
    <>
      <ScrollView style={styles.pager} contentContainerStyle={styles.scrollContent}>
        <View style={[styles.column, styles.doneBody]}>
          <IconCircle
            icon={{ ios: 'checkmark', android: 'check', web: 'check' }}
            background={Palette.green}
            color="#FFFFFF"
            size={96}
          />
          <ThemedText type="subtitle" style={styles.center}>
            Check-in saved
          </ThemedText>
          <ThemedText themeColor="textSecondary" style={styles.center}>
            {kind === 'morning'
              ? 'Here’s how your answers line up with what your watch measured last night.'
              : 'Today’s habits will be linked to tonight’s sleep data, so you can see what helps.'}
          </ThemedText>
        </View>
        {results.length > 0 && (
          <View style={[styles.column, styles.alignment]}>
            <Card>
              <ThemedText type="heading">Your rules today</ThemedText>
              {results.map((r) => (
                <View key={r.label} style={styles.goalRow}>
                  <ThemedText style={styles.goalMark}>{r.met ? '✓' : '–'}</ThemedText>
                  <ThemedText type="small" style={styles.flex}>
                    {r.label}
                  </ThemedText>
                  <ThemedText type="smallBold" themeColor={r.met ? 'positive' : 'textSecondary'}>
                    {r.met ? 'Kept' : 'Not today'}
                  </ThemedText>
                </View>
              ))}
            </Card>
          </View>
        )}
        {kind === 'morning' && (
          <View style={[styles.column, styles.alignment]}>
            <AlignmentCard
              rows={alignMorningCheckIn(answers, lastNight, lastNightExercise(source, checkInLog))}
            />
          </View>
        )}
      </ScrollView>
      <View style={[styles.column, styles.footer, { paddingBottom: bottomInset + Spacing.four }]}>
        <PrimaryButton label="Done" onPress={close} />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  goalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  goalMark: {
    width: 20,
    textAlign: 'center',
  },
  screen: {
    flex: 1,
    alignItems: 'center',
  },
  flex: {
    flex: 1,
  },
  center: {
    textAlign: 'center',
  },
  pressed: {
    opacity: 0.7,
  },
  column: {
    width: '100%',
    maxWidth: MaxContentWidth,
    paddingHorizontal: Spacing.three + Spacing.one,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  backButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepPill: {
    paddingHorizontal: Spacing.three - Spacing.one,
    paddingVertical: Spacing.one,
    borderRadius: 16,
  },
  progressTrack: {
    height: 6,
    borderRadius: 3,
    marginTop: Spacing.three,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 3,
  },
  scrollContent: {
    alignItems: 'center',
  },
  // The parent centres its children, so the pager must claim the full width explicitly;
  // otherwise it sizes to its (unwrapped) content and pages run off the screen.
  pager: {
    flex: 1,
    alignSelf: 'stretch',
  },
  pageContent: {
    alignItems: 'center',
  },
  body: {
    paddingTop: Spacing.five,
    paddingBottom: Spacing.four,
    gap: Spacing.four,
  },
  questionHeader: {
    gap: Spacing.two,
    alignItems: 'center',
  },
  questionTitle: {
    textAlign: 'center',
  },
  footer: {
    paddingTop: Spacing.three,
  },
  doneBody: {
    alignItems: 'center',
    gap: Spacing.three,
    paddingTop: Spacing.five,
  },
  alignment: {
    paddingTop: Spacing.four,
    paddingBottom: Spacing.three,
  },
});
