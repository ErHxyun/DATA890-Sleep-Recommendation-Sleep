import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Card } from '@/components/card';
import { IconCircle } from '@/components/icon-circle';
import { SourceBadge } from '@/components/source-badge';
import { ThemedText } from '@/components/themed-text';
import { FlagNotes, TipList } from '@/components/tip-list';
import { Palette, Spacing } from '@/constants/theme';
import { setFeedback, useFeedback } from '@/data/feedback-store';
import { tipsForRecommendation } from '@/data/tips';
import type { Recommendation } from '@/data/types';
import { useTheme } from '@/hooks/use-theme';

/**
 * A coaching recommendation that can always answer "why this, for me?":
 * the personal pattern, the data sources behind it, and the published evidence.
 */
export function RecommendationCard({
  recommendation,
  label = 'Today’s focus',
  selectorReason,
}: {
  recommendation: Recommendation;
  /** Small heading above the title. */
  label?: string;
  /** Why the selector put this first, when a selector ordered today's suggestions. */
  selectorReason?: string;
}) {
  const theme = useTheme();
  const [expanded, setExpanded] = useState(false);
  const [tipsOpen, setTipsOpen] = useState(false);
  const feedback = useFeedback()[recommendation.id];
  const tips = tipsForRecommendation(recommendation.id, recommendation.tipAspect);

  return (
    <Card tone="greenSoft">
      <View style={styles.header}>
        <IconCircle
          icon={{ ios: 'leaf.fill', android: 'spa', web: 'spa' }}
          background={Palette.green}
          color="#FFFFFF"
          size={40}
        />
        <View style={styles.flex}>
          <ThemedText type="smallBold" themeColor="accent">
            {label}
          </ThemedText>
          <ThemedText type="heading">{recommendation.title}</ThemedText>
        </View>
      </View>

      <ThemedText type="small" themeColor="textSecondary">
        {recommendation.action}
      </ThemedText>

      <FlagNotes flags={tips.flags} />

      {tips.groups.length > 0 && (
        <>
          <Toggle
            open={tipsOpen}
            onPress={() => setTipsOpen((value) => !value)}
            label="Ways to try it"
          />
          {tipsOpen && (
            <View style={[styles.details, { backgroundColor: theme.backgroundElement }]}>
              <TipList set={tips} currentStep={recommendation.tipStep} />
            </View>
          )}
        </>
      )}

      <Toggle
        open={expanded}
        onPress={() => setExpanded((value) => !value)}
        label="Why am I seeing this?"
      />

      {expanded && (
        <View style={[styles.details, { backgroundColor: theme.backgroundElement }]}>
          <View style={styles.section}>
            <ThemedText type="smallBold">In your data</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {recommendation.why}
            </ThemedText>
            <View style={styles.badges}>
              {recommendation.sources.map((source) => (
                <SourceBadge key={source} source={source} />
              ))}
            </View>
          </View>

          {selectorReason && (
            <View style={styles.section}>
              <ThemedText type="smallBold">Why this comes first today</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {selectorReason}
              </ThemedText>
            </View>
          )}

          {recommendation.evidence.length > 0 && (
            <View style={styles.section}>
              <ThemedText type="smallBold">What the research says</ThemedText>
              {recommendation.evidence.map((item) => (
                <View
                  key={item.citation}
                  style={[styles.evidence, { borderLeftColor: Palette.green }]}>
                  <ThemedText type="small" themeColor="textSecondary">
                    {item.finding}
                  </ThemedText>
                  <ThemedText type="smallBold" style={styles.citation}>
                    {item.citation}
                  </ThemedText>
                </View>
              ))}
            </View>
          )}

          <View
            style={[
              styles.reviewPill,
              {
                backgroundColor:
                  recommendation.clinicalReview === 'reviewed' ? theme.greenSoft : theme.orangeSoft,
              },
            ]}>
            <ThemedText
              type="smallBold"
              themeColor={recommendation.clinicalReview === 'reviewed' ? 'positive' : 'warning'}>
              {recommendation.clinicalReview === 'reviewed'
                ? '✓ Reviewed by a clinician'
                : '● Pending clinical review'}
            </ThemedText>
          </View>

          {recommendation.learnTopic && (
            <Pressable
              onPress={() =>
                router.push({
                  pathname: '/topic/[id]',
                  params: { id: recommendation.learnTopic as string },
                })
              }
              accessibilityRole="link"
              style={({ pressed }) => [styles.learnLink, pressed && styles.pressed]}>
              <ThemedText type="smallBold" themeColor="accent">
                Learn why this works
              </ThemedText>
              <SymbolView
                name={{ ios: 'arrow.right', android: 'arrow_forward', web: 'arrow_forward' }}
                size={14}
                tintColor={theme.accent}
              />
            </Pressable>
          )}
        </View>
      )}

      <View style={styles.feedback}>
        <ThemedText type="small" themeColor="textSecondary">
          Is this helpful?
        </ThemedText>
        <View style={styles.feedbackButtons}>
          <FeedbackButton
            active={feedback === 'up'}
            icon={{ ios: 'hand.thumbsup', android: 'thumb_up', web: 'thumb_up' }}
            onPress={() => setFeedback(recommendation.id, 'up')}
          />
          <FeedbackButton
            active={feedback === 'down'}
            icon={{ ios: 'hand.thumbsdown', android: 'thumb_down', web: 'thumb_down' }}
            onPress={() => setFeedback(recommendation.id, 'down')}
          />
        </View>
      </View>
    </Card>
  );
}

function Toggle({ open, onPress, label }: { open: boolean; onPress: () => void; label: string }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      style={({ pressed }) => [
        styles.toggle,
        { backgroundColor: theme.backgroundElement },
        pressed && styles.pressed,
      ]}>
      <ThemedText type="smallBold">{label}</ThemedText>
      <SymbolView
        name={{
          ios: open ? 'chevron.up' : 'chevron.down',
          android: open ? 'expand_less' : 'expand_more',
          web: open ? 'expand_less' : 'expand_more',
        }}
        size={16}
        tintColor={theme.text}
      />
    </Pressable>
  );
}

function FeedbackButton({
  active,
  icon,
  onPress,
}: {
  active: boolean;
  icon: React.ComponentProps<typeof SymbolView>['name'];
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.feedbackButton,
        { backgroundColor: active ? theme.primary : theme.backgroundElement },
        pressed && styles.pressed,
      ]}>
      <SymbolView name={icon} size={18} tintColor={active ? theme.onPrimary : theme.text} />
    </Pressable>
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
  toggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.three,
    height: 44,
    borderRadius: 22,
  },
  learnLink: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: Spacing.one,
  },
  pressed: {
    opacity: 0.7,
  },
  details: {
    gap: Spacing.three,
    padding: Spacing.three,
    borderRadius: 20,
  },
  section: {
    gap: Spacing.two,
  },
  badges: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  evidence: {
    borderLeftWidth: 3,
    paddingLeft: Spacing.two + Spacing.one,
    gap: Spacing.half,
  },
  citation: {
    fontSize: 12,
  },
  reviewPill: {
    alignSelf: 'flex-start',
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.one,
    borderRadius: 16,
  },
  feedback: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  feedbackButtons: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  feedbackButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
