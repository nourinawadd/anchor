// One pill per category (the selected one filled with its colour) and a "+"
// that opens the category step. They wrap to a second line if they don't fit.
import React from 'react';
import { View, StyleSheet } from 'react-native';
import { RoundButton, SubjectPill, subjectColor } from '../../ui';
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
      {categories.map(cat => (
        <SubjectPill
          key={cat.id}
          label={cat.name}
          color={subjectColor(cat.id, categories)}
          on={cat.id === selectedId}
          onPress={() => { hSelection(); onSelect(cat); }}
        />
      ))}
      <RoundButton icon="plus" label="Add or edit categories" onPress={() => { hSelection(); onEdit(); }} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
});
