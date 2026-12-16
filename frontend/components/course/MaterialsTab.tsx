// frontend/components/course/MaterialsTab.tsx
// CourseScreen → Materials: the course's notes (PDFs and photos). Upload,
// watch them being read (PROCESSING → READY / FAILED), delete.
// See docs/study-frontend.md §3.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ui } from '../../constants/theme';
import BottomSheet from '../BottomSheet';
import { hLight, hSuccess } from '../../utils/haptics';
import {
  listMaterials, uploadMaterial, getMaterial, deleteMaterial,
  type Material, type UploadFile,
} from '../../api/study';
import { Row, Empty, LoadError, Loading, PrimaryButton, confirmDelete, plural, s } from './shared';

const C = ui.color;
const MAX_BYTES = 20 * 1024 * 1024;
const POLL_MS   = 2500;
// iOS won't present the picker while the sheet is still closing.
const afterSheetCloses = () => new Promise(r => setTimeout(r, 400));

/**
 * A picker failed. A missing native module means this app build predates the
 * pickers (it needs a new build); anything else is a real error, shown as is.
 */
function pickerFailed(title: string, e: unknown) {
  const msg = e instanceof Error ? e.message : String(e);
  console.warn('[upload] picker failed:', msg);
  const missingNative = /native module|ExpoDocumentPicker|ExponentImagePicker|ExpoImagePicker/i.test(msg);
  Alert.alert(
    title,
    missingNative
      ? 'This version of the app can’t pick files yet. Please install the latest version.'
      : (__DEV__ ? msg : 'Please try again.'),
  );
}

type Props = { courseId: string; token: string | null; onAuthError: () => void };

const metaOf = (m: Material) => {
  if (m.status === 'PROCESSING') return 'Reading…';
  if (m.status === 'FAILED') return m.error || "Couldn't read this file.";
  const scanned = m.ocrPages > 0 ? ` · ${m.ocrPages} scanned` : '';
  return `Ready · ${plural(m.pageCount, 'page')}${scanned}`;
};

export default function MaterialsTab({ courseId, token, onAuthError }: Props) {
  const [materials, setMaterials] = useState<Material[] | null>(null);
  const [error,     setError]     = useState(false);
  const [pickOpen,  setPickOpen]  = useState(false);
  const [uploading, setUploading] = useState(false);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);

  const load = useCallback(async () => {
    setError(false);
    try {
      const { materials } = await listMaterials(courseId, token);
      if (alive.current) setMaterials(materials);
    } catch (e: any) {
      if (e?.status === 401) return onAuthError();
      if (alive.current) setError(true);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courseId, token]);

  useEffect(() => { load(); }, [load]);

  // Poll the files still being read until each is READY or FAILED.
  const processingIds = (materials ?? []).filter(m => m.status === 'PROCESSING').map(m => m.id).join(',');
  useEffect(() => {
    if (!processingIds) return;
    const timer = setInterval(async () => {
      const ids = processingIds.split(',');
      const fresh = await Promise.all(ids.map(id => getMaterial(id, token).then(r => r.material).catch(() => null)));
      if (!alive.current) return;
      setMaterials(list => list?.map(m => fresh.find(f => f?.id === m.id) ?? m) ?? list);
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [processingIds, token]);

  const upload = async (file: UploadFile & { size?: number | null }) => {
    if (file.size && file.size > MAX_BYTES) {
      Alert.alert('File is too large', 'Files can be up to 20 MB.');
      return;
    }
    setUploading(true);
    try {
      const { material } = await uploadMaterial(courseId, file, token);
      if (!alive.current) return;
      hSuccess();
      setMaterials(list => [material, ...(list ?? [])]);
    } catch (e: any) {
      if (e?.status === 401) return onAuthError();
      // The server's messages are written for people (size, type, 50-file limit).
      Alert.alert("Couldn't upload the file", e?.message || 'Please try again.');
    } finally {
      if (alive.current) setUploading(false);
    }
  };

  // The pickers are loaded on demand, so an app build without them still opens this screen.
  const pickPdf = async () => {
    setPickOpen(false);
    await afterSheetCloses();
    try {
      const DocumentPicker = await import('expo-document-picker');
      const res = await DocumentPicker.getDocumentAsync({ type: 'application/pdf', copyToCacheDirectory: true });
      if (res.canceled || !res.assets?.length) return;
      const a = res.assets[0];
      await upload({ uri: a.uri, name: a.name, mimeType: a.mimeType ?? 'application/pdf', size: a.size });
    } catch (e) {
      pickerFailed("Couldn't open your files", e);
    }
  };

  const pickPhoto = async () => {
    setPickOpen(false);
    await afterSheetCloses();
    try {
      const ImagePicker = await import('expo-image-picker');
      // quality < 1 re-encodes to JPEG, so iPhone HEIC photos upload in a supported type.
      const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
      if (res.canceled || !res.assets?.length) return;
      const a = res.assets[0];
      const name = (a.fileName ?? 'notes.jpg').replace(/\.(heic|heif)$/i, '.jpg');
      await upload({ uri: a.uri, name, mimeType: a.mimeType ?? 'image/jpeg', size: a.fileSize });
    } catch (e) {
      pickerFailed("Couldn't open your photos", e);
    }
  };

  const remove = (m: Material) => confirmDelete(
    `Delete ${m.fileName}?`,
    'Answers and new quizzes will no longer use this file.',
    async () => {
      await deleteMaterial(m.id, token);
      if (alive.current) setMaterials(list => list?.filter(x => x.id !== m.id) ?? list);
    },
  );

  return (
    <>
      <PrimaryButton icon="cloud-upload-outline" label="Upload notes" busy={uploading} onPress={() => setPickOpen(true)} />

      {materials === null && !error && <Loading />}
      {error && <LoadError text="Couldn't load your materials." onRetry={load} />}

      {materials?.length === 0 && (
        <Empty
          icon="document-text-outline"
          title="No materials yet"
          text="Upload lecture PDFs or photos. Answers will come from your own notes, with page numbers."
        />
      )}

      {materials?.map(m => (
        <Row
          key={m.id}
          icon={m.mimeType === 'application/pdf' ? 'document-text-outline' : 'image-outline'}
          title={m.fileName}
          meta={metaOf(m)}
          metaColor={m.status === 'FAILED' ? C.danger.solid : undefined}
          busy={m.status === 'PROCESSING'}
          onDelete={() => remove(m)}
        />
      ))}

      <BottomSheet visible={pickOpen} onClose={() => setPickOpen(false)} title="Upload notes">
        <TouchableOpacity style={st.option} onPress={() => { hLight(); pickPdf(); }} accessibilityRole="button">
          <View style={s.rowIcon}><Ionicons name="document-text-outline" size={18} color={C.plan.text} /></View>
          <View style={s.rowText}>
            <Text style={s.rowTitle}>PDF file</Text>
            <Text style={s.meta}>Lecture slides or notes, up to 20 MB</Text>
          </View>
        </TouchableOpacity>
        <TouchableOpacity style={st.option} onPress={() => { hLight(); pickPhoto(); }} accessibilityRole="button">
          <View style={s.rowIcon}><Ionicons name="image-outline" size={18} color={C.plan.text} /></View>
          <View style={s.rowText}>
            <Text style={s.rowTitle}>Photo of notes</Text>
            <Text style={s.meta}>Handwritten or printed pages</Text>
          </View>
        </TouchableOpacity>
      </BottomSheet>
    </>
  );
}

const st = StyleSheet.create({
  option: {
    flexDirection: 'row', alignItems: 'center', gap: ui.space.xl,
    paddingVertical: ui.space.xl, paddingHorizontal: ui.space.xs,
  },
});
