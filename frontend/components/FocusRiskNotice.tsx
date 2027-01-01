// Dismissible Focus-Risk warning for the session setup screen. Purely
// presentational: what to show is decided by utils/focusRisk.riskNoticeView.
// It never disables or replaces the Start button.
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { LinkButton, Note, SmallButton, Txt } from '../ui';
import type { RiskAction, RiskNoticeView } from '../utils/focusRisk';

type Props = {
  view: Extract<RiskNoticeView, { visible: true }>;
  onDismiss: () => void;
  onAction: (action: RiskAction) => void;
};

export default function FocusRiskNotice({ view, onDismiss, onAction }: Props) {
  return (
    <View accessibilityRole="alert">
      <Note icon="alert" tone="coral">
        <View style={styles.text}>
          {/* This predicts stopping before the planned time, not distractions. */}
          <Txt t="label13">Chance you'll stop early</Txt>
          <Txt t="strong14">{view.title}</Txt>
          <Txt t="small13">{view.measured}</Txt>
          {view.factors.length > 0 && (
            <Txt t="small13" tone="muted">Linked in your history to: {view.factors.join(' · ')}</Txt>
          )}
          {view.confidenceNote && <Txt t="small13" tone="muted">{view.confidenceNote}</Txt>}
        </View>
        <View style={styles.actions}>
          {view.action && <SmallButton kind="primary" label={view.action.label} onPress={() => onAction(view.action!)} />}
          <LinkButton label="Keep my plan" onPress={onDismiss} />
        </View>
      </Note>
    </View>
  );
}

const styles = StyleSheet.create({
  text:    { gap: 4 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 16, rowGap: 8, minHeight: 44, marginTop: 6 },
});
