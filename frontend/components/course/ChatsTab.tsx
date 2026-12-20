// frontend/components/course/ChatsTab.tsx
// CourseScreen → Chats: the course's saved chats (newest first). New chat,
// open one, delete one. See docs/study-frontend.md §4.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { listChats, deleteChat, type ChatSummary } from '../../api/study';
import { Row, Empty, LoadError, Loading, PrimaryButton, confirmDelete, shortDate, plural } from './shared';

type Props = {
  courseId: string;             // study course id
  token: string | null;
  onAuthError: () => void;
  onOpenChat: (chatId: string | null) => void;   // null = new chat
};

export default function ChatsTab({ courseId, token, onAuthError, onOpenChat }: Props) {
  const [chats, setChats] = useState<ChatSummary[] | null>(null);
  const [error, setError] = useState(false);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);

  const load = useCallback(async () => {
    setError(false);
    try {
      const { chats } = await listChats(courseId, token);
      if (alive.current) setChats(chats);
    } catch (e: any) {
      if (e?.status === 401) return onAuthError();
      if (alive.current) setError(true);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courseId, token]);

  useEffect(() => { load(); }, [load]);

  const remove = (c: ChatSummary) => confirmDelete(
    `Delete "${c.title}"?`,
    'This chat and its answers will be removed.',
    async () => {
      await deleteChat(c.id, token);
      if (alive.current) setChats(list => list?.filter(x => x.id !== c.id) ?? list);
    },
  );

  return (
    <>
      <PrimaryButton icon="add" label="New chat" onPress={() => onOpenChat(null)} />

      {chats === null && !error && <Loading />}
      {error && <LoadError text="Couldn't load your chats." onRetry={load} />}

      {chats?.length === 0 && (
        <Empty
          icon="chatbubble-outline"
          title="No saved chats yet"
          text="Ask about your notes. Chats are kept here so you can come back to them all semester."
        />
      )}

      {chats?.map(c => (
        <Row
          key={c.id}
          icon="chatbubble-outline"
          title={c.title}
          meta={[shortDate(c.updatedAt), plural(c.messageCount, 'message')].filter(Boolean).join(' · ')}
          onPress={() => onOpenChat(c.id)}
          onDelete={() => remove(c)}
        />
      ))}
    </>
  );
}
