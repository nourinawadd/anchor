// frontend/components/course/StudyAnswer.tsx
// One answer from the study agent, shown the same way in the course chat and
// the assistant chat (docs/study-frontend.md §4):
//   answered  → "From your notes", [p. N] markers as tappable chips, page list
//   general   → "General explanation" + the required "Not from your notes" label
//   not_found → the text, plus "Upload notes" when onUpload is given
import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ui } from '../../constants/theme';
import { GlassButton } from '../Glass';
import { pageLabel } from './PageSheet';
import type { Citation } from '../../api/study';

const C = ui.color;

// [p. 4] or [lecture.pdf, p. 4] in an answer.
const MARKER = /\[(?:([^\[\]]+?),\s*)?p\.\s*(\d+)\]/g;

/** The citation a [p. N] marker points to (same page, and same file if named). */
function citationFor(cits: Citation[], page: number, fileName: string | null): Citation | undefined {
  return cits.find(c => c.page === page && (!fileName || c.fileName === fileName))
      ?? cits.find(c => c.page === page);
}

type Props = {
  status: 'answered' | 'general' | 'not_found' | 'unavailable';
  text: string;
  citations?: Citation[];
  notice?: string;
  /** Shown after the pill, e.g. the course the answer came from. */
  pillSuffix?: string;
  onOpenCite: (c: Citation) => void;
  onUpload?: () => void;
};

export default function StudyAnswer({ status, text, citations = [], notice, pillSuffix, onOpenCite, onUpload }: Props) {
  const pill =
    status === 'answered' ? { label: 'From your notes', own: true }
    : status === 'general' ? { label: 'General explanation', own: false }
    : null;

  const body = () => {
    if (status !== 'answered') {
      return <Text style={status === 'unavailable' ? st.muted : st.text}>{text || "Couldn't answer right now."}</Text>;
    }
    const parts: React.ReactNode[] = [];
    let last = 0;
    for (const m of text.matchAll(MARKER)) {
      const at = m.index ?? 0;
      if (at > last) parts.push(text.slice(last, at));
      const c = citationFor(citations, Number(m[2]), m[1] ?? null);
      parts.push(
        <Text key={at} style={st.inlineCite} onPress={c ? () => onOpenCite(c) : undefined} accessibilityRole={c ? 'link' : undefined}>
          {` p. ${m[2]} `}
        </Text>,
      );
      last = at + m[0].length;
    }
    if (last < text.length) parts.push(text.slice(last));
    return <Text style={st.text}>{parts}</Text>;
  };

  return (
    <View style={st.wrap}>
      {pill && (
        <View style={[st.pill, pill.own ? st.pillOwn : st.pillOther]}>
          <Text style={[st.pillText, pill.own ? st.pillOwnText : st.pillOtherText]}>
            {pill.label}{pillSuffix ? ` · ${pillSuffix}` : ''}
          </Text>
        </View>
      )}

      {/* Required: a general answer must say it isn't from the student's notes. */}
      {status === 'general' && (
        <View style={st.generalLabel}>
          <Ionicons name="information-circle-outline" size={15} color={C.neutral.text} />
          <Text style={st.generalText}>{notice || 'Not from your notes — a general explanation.'}</Text>
        </View>
      )}

      {body()}

      {status === 'answered' && citations.length > 0 && (
        <View style={st.cites}>
          {citations.map(c => (
            <TouchableOpacity key={c.n} style={st.citeChip} onPress={() => onOpenCite(c)} accessibilityLabel={`Open ${pageLabel(c)}`}>
              <Ionicons name="document-text-outline" size={12} color={C.plan.text} />
              <Text style={st.citeText} numberOfLines={1}>{pageLabel(c)}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {status === 'not_found' && onUpload && (
        <GlassButton style={st.smallBtn} onPress={onUpload}>
          <Ionicons name="cloud-upload-outline" size={13} color={C.onDark} />
          <Text style={st.smallBtnText}>Upload notes</Text>
        </GlassButton>
      )}
    </View>
  );
}

const st = StyleSheet.create({
  wrap: { gap: ui.space.lg },
  pill: { alignSelf: 'flex-start', paddingVertical: 3, paddingHorizontal: ui.space.md, borderRadius: ui.radius.pill },
  pillOwn:       { backgroundColor: C.plan.bg },
  pillOther:     { backgroundColor: C.neutral.bg },
  pillText:      { fontSize: 11, fontWeight: '700' },
  pillOwnText:   { color: C.plan.text },
  pillOtherText: { color: C.neutral.text },

  text:  { fontSize: 14, lineHeight: 21, color: C.ink },
  muted: { ...ui.type.bodySm, color: C.textMuted },
  inlineCite: { fontSize: 12, fontWeight: '700', color: C.plan.text, backgroundColor: C.plan.bg },

  cites:    { flexDirection: 'row', flexWrap: 'wrap', gap: ui.space.sm },
  citeChip: {
    flexDirection: 'row', alignItems: 'center', gap: ui.space.xs, maxWidth: '100%',
    paddingVertical: 4, paddingHorizontal: ui.space.md, borderRadius: ui.radius.pill,
    backgroundColor: C.plan.bg, borderWidth: 1, borderColor: C.plan.border,
  },
  citeText: { fontSize: 12, fontWeight: '600', color: C.plan.text, flexShrink: 1 },

  generalLabel: {
    flexDirection: 'row', alignItems: 'flex-start', gap: ui.space.sm,
    padding: ui.space.lg, borderRadius: ui.radius.md, backgroundColor: C.neutral.bg,
  },
  generalText: { ...ui.type.caption, color: C.neutral.text, flex: 1 },

  smallBtn: {
    alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: ui.space.sm,
    height: 32, paddingHorizontal: ui.space.xl, borderRadius: ui.radius.pill, backgroundColor: C.inkStrong,
  },
  smallBtnText: { fontSize: 12, fontWeight: '600', color: C.onDark },
});
