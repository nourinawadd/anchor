// Swipe down anywhere on a bottom sheet to close it, like iOS sheets.
//
// • Outside the sheet's scroll view (grabber, title, an input row…): a
//   downward drag moves the sheet (JS PanResponder, taken in the capture
//   phase so a button under the finger can't keep it).
// • On the scroll view, iOS: a native scroll view can't hand a drag over to
//   JS once it has it, so the scroll view does the work itself. Pulling down
//   past the top overscrolls it (it always bounces); that overscroll moves
//   the whole card down, and the scroll view is shifted back up by the same
//   amount so the content travels with the card instead of sliding inside
//   it. Letting go far enough, or with a quick flick, closes the sheet. When
//   the content isn't at the top, the same drag first scrolls it to the top
//   and then pulls the card, as in iOS.
// • On the scroll view, Android (no overscroll): the PanResponder takes a
//   downward drag while the content is at the top.
//
// The card follows the finger; past the threshold it slides away and onClose
// runs, otherwise it springs back. `backdropOpacity` fades the dim backdrop.
import { useEffect, useRef } from 'react';
import {
  Animated, PanResponder, Dimensions, Keyboard, Platform,
  type NativeSyntheticEvent, type NativeScrollEvent, type PanResponderGestureState,
} from 'react-native';

const CLOSE_DISTANCE = 120;   // drag distance (outside the scroll view)
const CLOSE_VELOCITY = 1;     // px/ms flick (outside the scroll view)
const CLOSE_PULL     = 60;    // overscroll distance (rubber-banded, so shorter)
const CLOSE_FLICK    = 0.5;   // px/ms downward flick at release, while overscrolled
const IOS = Platform.OS === 'ios';

export function useSheetDrag(visible: boolean, onClose: () => void) {
  const dragY        = useRef(new Animated.Value(0)).current;   // JS drag + close slide
  const scrollY      = useRef(new Animated.Value(0)).current;   // the scroll view's offset (native)
  const atTop        = useRef(true);
  const touchInScroll = useRef(false);
  const closing      = useRef(false);
  const locked       = useRef(false);   // swipe-to-close is off (see setLocked)
  const onCloseRef   = useRef(onClose);
  onCloseRef.current = onClose;

  // Fresh position each time the sheet opens.
  useEffect(() => {
    if (!visible) return;
    dragY.setValue(0);
    scrollY.setValue(0);
    atTop.current = true;
    closing.current = false;
    locked.current = false;
  }, [visible, dragY, scrollY]);

  const slideAway = () => {
    if (closing.current) return;
    closing.current = true;
    Keyboard.dismiss();
    Animated.timing(dragY, { toValue: Dimensions.get('window').height, duration: 220, useNativeDriver: true })
      .start(() => onCloseRef.current());
  };
  const springBack = () => Animated.spring(dragY, { toValue: 0, useNativeDriver: true, bounciness: 4 }).start();

  const make = (onSheet: boolean) => {
    const pullsDown = (g: PanResponderGestureState) => {
      if (locked.current) return false;
      if (!(g.dy > 8 && Math.abs(g.dy) > Math.abs(g.dx) * 1.2)) return false;
      if (!onSheet || !touchInScroll.current) return true;   // header, input row, chips…
      return !IOS && atTop.current;                           // in the scroll view: Android only
    };
    return PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_e, g) => pullsDown(g),
      onMoveShouldSetPanResponder:        (_e, g) => pullsDown(g),
      onPanResponderGrant: () => Keyboard.dismiss(),
      onPanResponderMove: (_e, g) => dragY.setValue(Math.max(0, g.dy)),
      onPanResponderRelease: (_e, g) => {
        if (g.dy > CLOSE_DISTANCE || g.vy > CLOSE_VELOCITY) slideAway();
        else springBack();
      },
      onPanResponderTerminationRequest: () => false,
      onPanResponderTerminate: springBack,
    });
  };
  const handle = useRef(make(false)).current;
  const sheet  = useRef(make(true)).current;

  // iOS overscroll at the top (negative offset) → card offset; the scroll view
  // moves up by the same amount so its content stays put on the card.
  const overscroll  = scrollY.interpolate({ inputRange: [-2000, 0], outputRange: [2000, 0], extrapolate: 'clamp' });
  const scrollShift = scrollY.interpolate({ inputRange: [-2000, 0], outputRange: [-2000, 0], extrapolate: 'clamp' });
  const sheetY      = Animated.add(dragY, overscroll);

  const onScroll = Animated.event(
    [{ nativeEvent: { contentOffset: { y: scrollY } } }],
    {
      useNativeDriver: true,
      listener: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
        atTop.current = e.nativeEvent.contentOffset.y <= 1;
      },
    },
  );

  const onScrollEndDrag = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!IOS || locked.current) return;
    const y  = e.nativeEvent.contentOffset.y;
    const vy = e.nativeEvent.velocity?.y ?? 0;   // negative = finger moving down
    if (y < -CLOSE_PULL || (y < -10 && vy < -CLOSE_FLICK)) slideAway();
  };

  const clearTouch = () => { touchInScroll.current = false; };

  return {
    /** Turns swipe-to-close off while true, e.g. while a wheel in the sheet is held. */
    setLocked: (on: boolean) => { locked.current = on; },
    /** translateY for the card. */
    sheetY,
    backdropOpacity: sheetY.interpolate({ inputRange: [0, 400], outputRange: [1, 0], extrapolate: 'clamp' }),
    /** Grabber / header: a downward drag always moves the card. */
    handleHandlers: handle.panHandlers,
    /** The card itself. */
    sheetProps: { ...sheet.panHandlers, onTouchEnd: clearTouch, onTouchCancel: clearTouch },
    /** Spread on the sheet's main Animated.ScrollView. */
    scrollProps: {
      onScroll,
      onScrollEndDrag,
      onTouchStart: () => { touchInScroll.current = true; },
      scrollEventThrottle: 16,
      bounces: IOS,
      alwaysBounceVertical: IOS,   // short content can still be pulled
    },
    /** translateY for the scroll view (keeps its content on the card while overscrolled). */
    scrollShift,
  };
}
