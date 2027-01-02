// frontend/components/course/ChatsTab.tsx
// CourseScreen → Chats: the course's saved chats (newest first). New chat,
// open one, delete one. See docs/study-frontend.md §4.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { listChats, deleteChat, type ChatSummary } from '../../api/study';
import { Button, Card } from '../../ui';
import { hLight } from '../../utils/haptics';
import { ItemRow, Empty, LoadError, Loading, confirmDelete, shortDate, plural } from './shared';
import { useScreenEvents } from '../../utils/screenEvents';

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
  useScreenEvents({ onReturn: load });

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
      <Button icon="plus" label="New chat" onPress={() => { hLight(); onOpenChat(null); }} />

      {chats === null && !error && <Loading />}
      {error && <LoadError text="Couldn't load your chats." onRetry={load} />}

      {chats?.length === 0 && (
        <Empty
          title="No saved chats yet"
          text="Ask about your notes. Chats are kept here so you can come back to them all semester."
        />
      )}

      {!!chats?.length && (
        <Card>
          {chats.map((c, i) => (
            <ItemRow
              key={c.id}
              first={i === 0}
              icon="chat"
              title={c.title}
              detail={[shortDate(c.updatedAt), plural(c.messageCount, 'message')].filter(Boolean).join(', ')}
              onPress={() => onOpenChat(c.id)}
              onDelete={() => remove(c)}
            />
          ))}
        </Card>
      )}
    </>
  );
}
