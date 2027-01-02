// React Native's Modal, one move at a time.
//
// iOS can't close a modal that is still opening, or open one while another is
// still closing: it ignores the request, and React Native doesn't notice. What
// was left was an invisible modal over the whole app that took every touch (the
// octopus tapped twice quickly). Here a modal waits until the one that is
// moving has arrived, then does what it was last asked.
//
// A screen stays mounted under the one opened over it, so its modal closes when
// it's no longer the top screen.
import React, { useEffect, useRef, useState } from 'react';
import { Modal, Platform, type ModalProps } from 'react-native';
import { useIsTopScreen } from '../utils/screenEvents';

const IOS = Platform.OS === 'ios';
const LOST_MS = 2000;     // iOS never said it arrived: don't block the others for ever
const UNMOUNT_MS = 600;   // closing because its screen went away, which iOS doesn't report

let moving: object | null = null;
const waiting = new Set<() => void>();

function begin(ms = LOST_MS): object {
  const move = {};
  moving = move;
  setTimeout(() => arrived(move), ms);
  return move;
}
function arrived(move: object | null) {
  if (!move || moving !== move) return;
  moving = null;
  [...waiting].forEach(again => again());
}

export default function AppModal({ visible: asked = true, onShow, onDismiss, ...rest }: ModalProps) {
  const top = useIsTopScreen();
  const visible = asked && top;
  const left = useRef({ asked, close: rest.onRequestClose });
  left.current = { asked, close: rest.onRequestClose };
  useEffect(() => {
    // Its screen is told too, or the modal would be back when the user returns.
    if (!top && left.current.asked) left.current.close?.(undefined as never);
  }, [top]);

  const [shown, setShown] = useState(false);   // what iOS was last asked
  const [turn, setTurn] = useState(0);
  const move = useRef<object | null>(null);
  const shownRef = useRef(false);

  useEffect(() => {
    if (!IOS || visible === shown) return;
    if (moving) {
      const again = () => setTurn(t => t + 1);
      waiting.add(again);
      return () => { waiting.delete(again); };
    }
    move.current = begin();
    shownRef.current = visible;
    setShown(visible);
  }, [visible, shown, turn]);

  useEffect(() => () => {
    if (!IOS || !shownRef.current) return;
    begin(UNMOUNT_MS);
  }, []);

  return (
    <Modal
      {...rest}
      visible={IOS ? shown : visible}
      onShow={e => { arrived(move.current); onShow?.(e); }}
      onDismiss={() => { arrived(move.current); onDismiss?.(); }}
    />
  );
}
