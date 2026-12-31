// One answer from the study agent, shown the same way in the course chat and
// the assistant chat (docs/study-frontend.md §4). Goes inside a Bubble.
//   answered  → "From your notes", (p. N) in the text opens the page, page chips
//   general   → "General explanation" + the required "Not from your notes."
//   not_found → the text, plus "Upload notes" when onUpload is given
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { PageChip, SmallButton, Tag, Txt } from '../../ui';
import type { Citation } from '../../api/study';
import { pageLabel } from './PageSheet';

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
  /** After "From your notes", e.g. the course the answer came from. */
  tagSuffix?: string;
  onOpenCite: (c: Citation) => void;
  onUpload?: () => void;
};

export default function StudyAnswer({ status, text, citations = [], tagSuffix, onOpenCite, onUpload }: Props) {
  const body = () => {
    if (status !== 'answered') return text || "Couldn't answer right now.";
    const parts: React.ReactNode[] = [];
    let last = 0;
    for (const m of text.matchAll(MARKER)) {
      const at = m.index ?? 0;
      if (at > last) parts.push(text.slice(last, at));
      const c = citationFor(citations, Number(m[2]), m[1] ?? null);
      parts.push(
        <Txt key={at} style={st.text} onPress={c && (() => onOpenCite(c))} accessibilityRole={c ? 'link' : undefined}>
          {`(p. ${m[2]})`}
        </Txt>,
      );
      last = at + m[0].length;
    }
    if (last < text.length) parts.push(text.slice(last));
    return parts;
  };

  return (
    <View style={st.wrap}>
      {status === 'answered' && (
        <View style={st.tag}><Tag color="foam" label={`From your notes${tagSuffix ? `, ${tagSuffix}` : ''}`} /></View>
      )}
      {status === 'general' && <View style={st.tag}><Tag label="General explanation" /></View>}

      <Txt style={st.text} tone={status === 'unavailable' ? 'muted' : 'ink'}>{body()}</Txt>

      {/* Required: a general answer must say it isn't from the student's notes. */}
      {status === 'general' && <Txt t="tiny12" tone="muted">Not from your notes.</Txt>}

      {status === 'answered' && citations.length > 0 && (
        <View style={st.pages}>
          {citations.map((c, i) => (
            // The file's name once, then only the page while it's the same file.
            <PageChip
              key={c.n}
              label={i > 0 && citations[i - 1].materialId === c.materialId ? `p. ${c.page}` : pageLabel(c)}
              onPress={() => onOpenCite(c)}
              accessibilityLabel={`Open ${pageLabel(c)}`}
            />
          ))}
        </View>
      )}

      {status === 'not_found' && onUpload && (
        <View style={st.tag}><SmallButton icon="up" label="Upload notes" onPress={onUpload} /></View>
      )}
    </View>
  );
}

const st = StyleSheet.create({
  wrap:  { gap: 10 },
  tag:   { flexDirection: 'row' },
  text:  { lineHeight: 21 },
  pages: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 8, marginTop: -4, marginBottom: -6 },
});
