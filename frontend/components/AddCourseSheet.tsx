// "Add a course": its name, then POST /user/categories.
import React, { useEffect, useState } from 'react';
import { Alert } from 'react-native';
import { Button, Field } from '../ui';
import BottomSheet from './BottomSheet';
import { apiFetch } from '../api/client';
import type { SessionCategory } from '../store/user';
import { hSuccess } from '../utils/haptics';

type Props = {
  visible: boolean;
  onClose: () => void;
  token: string | null;
  onAdded: (course: SessionCategory) => void;
};

export default function AddCourseSheet({ visible, onClose, token, onAdded }: Props) {
  const [name,   setName]   = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (visible) setName(''); }, [visible]);
  const ready = name.trim().length > 0;

  const add = async () => {
    if (!ready || saving) return;
    setSaving(true);
    try {
      onAdded(await apiFetch<SessionCategory>('/user/categories', token, {
        method: 'POST',
        body: JSON.stringify({ name: name.trim() }),
      }));
      hSuccess();
      onClose();
    } catch (e: any) {
      Alert.alert("Couldn't add the course", e?.message || 'Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <BottomSheet visible={visible} onClose={onClose} title="Add a course">
      <Field
        label="Course name"
        value={name}
        onChangeText={setName}
        placeholder="e.g. Math, Physics"
        maxLength={100}
        autoFocus
        returnKeyType="done"
        onSubmitEditing={add}
      />
      <Button label="Add course" onPress={add} busy={saving} disabled={!ready} />
    </BottomSheet>
  );
}
