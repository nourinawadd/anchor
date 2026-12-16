// frontend/components/course/PageSheet.tsx
// A bottom sheet showing one page of the student's notes (GET
// /study/materials/:id/pages), opened from a chat citation or a quiz's
// "From p. N". An optional quote is shown above the page text.
import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { ui } from '../../constants/theme';
import BottomSheet from '../BottomSheet';
import { getPages, type MaterialPage } from '../../api/study';

export type PageRef = { materialId: string; fileName: string | null; page: number; quote?: string };

export const pageLabel = (r: { page: number; fileName: string | null }) =>
  `p. ${r.page}${r.fileName ? ` · ${r.fileName}` : ''}`;

type Props = { pageRef: PageRef | null; token: string | null; onClose: () => void };

export default function PageSheet({ pageRef, token, onClose }: Props) {
  const [page,  setPage]  = useState<MaterialPage | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!pageRef) return;
    let live = true;
    setPage(null);
    setError(false);
    getPages(pageRef.materialId, pageRef.page, pageRef.page, token)
      .then(({ pages }) => { if (!live) return; if (pages[0]) setPage(pages[0]); else setError(true); })
      .catch(() => { if (live) setError(true); });
    return () => { live = false; };
  }, [pageRef, token]);

  return (
    <BottomSheet visible={!!pageRef} onClose={onClose} title={pageRef ? pageLabel(pageRef) : ''}>
      {!page && !error && <ActivityIndicator color={C.textMuted} style={st.spinner} />}
      {error && <Text style={st.muted}>Couldn't open this page. The file may have been deleted.</Text>}
      {page && (
        <View style={st.body}>
          {pageRef?.quote ? (
            <View style={st.quote}>
              <Text style={st.quoteLabel}>QUOTED</Text>
              <Text style={st.quoteText}>{pageRef.quote}{pageRef.quote.length >= 200 ? '…' : ''}</Text>
            </View>
          ) : null}
          <Text style={st.pageText}>{page.text || '(This page has no text.)'}</Text>
        </View>
      )}
    </BottomSheet>
  );
}

const C = ui.color;

const st = StyleSheet.create({
  spinner:    { paddingVertical: ui.space.l3 },
  muted:      { ...ui.type.bodySm, color: C.textMuted },
  body:       { gap: ui.space.l3, paddingBottom: ui.space.l3 },
  quote:      { padding: ui.space.xl, borderRadius: ui.radius.md, backgroundColor: C.plan.bg, gap: ui.space.xs },
  quoteLabel: { ...ui.type.capsLabel, color: C.plan.text },
  quoteText:  { ...ui.type.bodySm, color: C.plan.text, lineHeight: 20 },
  pageText:   { fontSize: 14, lineHeight: 21, color: C.ink },
});
