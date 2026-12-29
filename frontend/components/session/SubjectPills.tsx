// One pill per category (the selected one filled) and a "+" that opens the
// category step. Long names shrink with "…" so the pills stay on one line.
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { GlassButton } from '../Glass';
import { colors, spacing, radii, fontSize } from '../../constants/theme';
import { hSelection } from '../../utils/haptics';
import type { SessionCategory } from '../../store/user';

type Props = {
  categories: SessionCategory[];
  selectedId: string | null;
  onSelect: (cat: SessionCategory) => void;
  onEdit: () => void;
};

export default function SubjectPills({ categories, selectedId, onSelect, onEdit }: Props) {
  return (
    <View style={styles.row}>
      {categories.map(cat => {
        const on = cat.id === selectedId;
        return (
          <GlassButton
            key={cat.id}
            style={[styles.pill, on && styles.pillOn]}
            onPress={() => { hSelection(); onSelect(cat); }}
            activeOpacity={0.75}
            hitSlop={{ top: 4, bottom: 4 }}
            accessibilityRole="button"
            accessibilityLabel={cat.name}
            accessibilityState={{ selected: on }}
          >
            <Text style={[styles.text, on && styles.textOn]} numberOfLines={1}>{cat.name}</Text>
          </GlassButton>
        );
      })}
      <GlassButton
        style={styles.add}
        onPress={() => { hSelection(); onEdit(); }}
        activeOpacity={0.75}
        hitSlop={4}
        accessibilityRole="button"
        accessibilityLabel="Add or edit categories"
      >
        <Ionicons name="add" size={18} color={colors.ink} />
      </GlassButton>
    </View>
  );
}

const styles = StyleSheet.create({
  row:    { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  pill:   {
    flexShrink: 1, minHeight: 36, justifyContent: 'center',
    paddingVertical: spacing.sm, paddingHorizontal: 18,
    borderRadius: radii.full, backgroundColor: colors.border,
  },
  pillOn: { backgroundColor: colors.ink },
  text:   { fontSize: fontSize.sm + 1, fontWeight: '600', color: colors.inkSoft },
  textOn: { color: colors.white },
  add:    {
    width: 36, height: 36, borderRadius: radii.full, backgroundColor: colors.border,
    alignItems: 'center', justifyContent: 'center',
  },
});
