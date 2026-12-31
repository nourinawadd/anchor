// frontend/components/course/PageSheet.tsx
// A bottom sheet showing one page of the student's notes (GET
// /study/materials/:id/pages), opened from a chat citation or a quiz's
// "From p. N". An optional quote is shown above the page text.
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet } from 'react-native';
import { Note, Txt, useUI } from '../../ui';
import BottomSheet from '../BottomSheet';
import { getPages, type MaterialPage } from '../../api/study';

export type PageRef = { materialId: string; fileName: string | null; page: number; quote?: string };

/** "Writing task 2 guide, p. 6": the file without its extension. */
export const pageLabel = (r: { page: number; fileName: string | null }) =>
  `${r.fileName ? `${r.fileName.replace(/\.(pdf|jpe?g|png|webp)$/i, '')}, ` : ''}p. ${r.page}`;

type Props = { pageRef: PageRef | null; token: string | null; onClose: () => void };

export default function PageSheet({ pageRef, token, onClose }: Props) {
  const c = useUI();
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
      {!page && !error && <ActivityIndicator color={c.muted} style={st.loading} />}
      {error && <Txt t="body14" tone="muted">Couldn't open this page. The file may have been deleted.</Txt>}
      {page && (
        <>
          {!!pageRef?.quote && (
            <Note icon="file" tone="sea">
              <Txt t="label13">Quoted</Txt>
              <Txt t="body14">{pageRef.quote}{pageRef.quote.length >= 200 ? '…' : ''}</Txt>
            </Note>
          )}
          <Txt t="body15" style={st.text}>{page.text || '(This page has no text.)'}</Txt>
        </>
      )}
    </BottomSheet>
  );
}

const st = StyleSheet.create({
  loading: { paddingVertical: 24 },
  text:    { lineHeight: 21 },
});
