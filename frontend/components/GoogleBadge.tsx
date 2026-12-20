// Small "G" next to an event that comes from a Google account (synced into the
// iPhone's Calendar), on the Dashboard's TODAY list and the Calendar day list.
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { ui } from '../constants/theme';

export default function GoogleBadge() {
  return (
    <View style={styles.badge} accessible accessibilityLabel="Google Calendar event">
      <Text style={styles.text}>G</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    width: 16, height: 16, borderRadius: 8,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: ui.color.surface, borderWidth: 1, borderColor: ui.color.border,
  },
  text: { fontSize: 9, fontWeight: '800', color: ui.color.plan.mark, lineHeight: 11 },
});
