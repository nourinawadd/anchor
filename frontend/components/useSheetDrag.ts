// Swipe down anywhere on a bottom sheet to close it, like iOS sheets.
//
// • Outside the sheet's scroll view (grabber, title, an input row…): a
//   downward drag moves the sheet (JS PanResponder, taken in the capture
//   phase so a button under the finger can't keep it).
// • Everywhere, when the content fits without scrolling (most sheets): the
//   scroll view is switched off, so the same drag works on the rows too and
//   the card stays under the finger.
// • On a scroll view that does scroll, iOS: a native scroll view can't hand a drag over to
//   JS once it has it, so the scroll view does the work itself. Pulling down
//   past the top overscrolls it (it always bounces); that overscroll moves
//   the whole card down, and the scroll view is shifted back up by the same
//   amount so the content travels with the card instead of sliding inside
//   it. Letting go far enough, or with a quick flick, closes the sheet. When
//   the content isn't at the top, the same drag first scrolls it to the top
//   and then pulls the card, as in iOS.
// • On a scroll view that does scroll, Android (no overscroll): the PanResponder takes a
//   downward drag while the content is at the top.
//
// The card follows the finger; past the threshold it slides away and onClose
// runs, otherwise it springs back. `backdropOpacity` fades the dim backdrop.
import { useEffect, useRef, useState } from 'react';
import {
  Animated, PanResponder, Dimensions, Keyboard, Platform,
  type LayoutChangeEvent, type ScrollView, type NativeSyntheticEvent, type NativeScrollEvent, type PanResponderGestureState,
} from 'react-native';

const CLOSE_DISTANCE = 120;   // drag distance; a quarter of the card if that's less
const CLOSE_VELOCITY = 0.5;   // px/ms flick
const CLOSE_PULL     = 60;    // overscroll distance (rubber-banded, so shorter)
const CLOSE_FLICK    = 0.5;   // px/ms downward flick at release, while overscrolled
const IOS = Platform.OS === 'ios';

/**
 * Spread on a view to hold a touch on text or an empty spot, which React Native's
 * Modal would otherwise take. Buttons and inputs inside it still come first.
 *
 * iOS: a scroll view doesn't scroll while a view around it holds the touch
 * (RCTScrollViewComponentView, _shouldDisableScrollInteraction). So everything
 * that scrolls in a sheet, wheels too, needs this on a view around its content, inside it.
 */
export const holdTouch = { onStartShouldSetResponder: () => true };

/** `scroller`: the sheet's scroll view, to put it back at its top once its content fits. */
export function useSheetDrag(visible: boolean, onClose: () => void, scroller?: React.RefObject<ScrollView | null>) {
  const dragY        = useRef(new Animated.Value(0)).current;   // JS drag + close slide
  const scrollY      = useRef(new Animated.Value(0)).current;   // the scroll view's offset (native)
  const atTop        = useRef(true);
  const touchInScroll = useRef(false);
  const closing      = useRef(false);
  const locked       = useRef(false);   // swipe-to-close is off (see setLocked)
  const cardH        = useRef(0);
  const viewH        = useRef(0);       // the scroll view and its content
  const contentH     = useRef(0);
  const fits         = useRef(false);   // nothing to scroll
  const [scrolls, setScrolls] = useState(true);
  const onCloseRef   = useRef(onClose);
  onCloseRef.current = onClose;
  const visibleRef   = useRef(visible);
  visibleRef.current = visible;

  // Fresh position each time the sheet opens.
  useEffect(() => {
    if (!visible) return;
    dragY.setValue(0);
    scrollY.setValue(0);
    atTop.current = true;
    closing.current = false;
    locked.current = false;
  }, [visible, dragY, scrollY]);

  const measure = () => {
    if (!viewH.current || !contentH.current) return;
    const all = contentH.current <= viewH.current + 1;
    // It was scrolled and now fits (the keyboard closed under a chat): back to
    // the top, or the swipe would stay with the scroll view and never close the sheet.
    if (all && !atTop.current && scroller?.current) {
      scroller.current.scrollTo({ y: 0, animated: false });
      atTop.current = true;
    }
    fits.current = atTop.current && all;
    setScrolls(!fits.current);
  };

  const slideAway = () => {
    if (closing.current) return;
    closing.current = true;
    Keyboard.dismiss();
    Animated.timing(dragY, { toValue: Dimensions.get('window').height, duration: 220, useNativeDriver: true })
      .start(() => {
        onCloseRef.current();
        // The screen may refuse while it's busy (a quiz being made): come back up.
        setTimeout(() => {
          if (!visibleRef.current || !closing.current) return;
          closing.current = false;
          springBack();
        }, 100);
      });
  };
  const springBack = () => Animated.spring(dragY, { toValue: 0, useNativeDriver: true, bounciness: 4 }).start();

  const make = (onSheet: boolean) => {
    const pullsDown = (g: PanResponderGestureState) => {
      if (locked.current) return false;
      if (!(g.dy > 8 && Math.abs(g.dy) > Math.abs(g.dx) * 1.2)) return false;
      if (!onSheet || !touchInScroll.current) return true;   // header, input row, chips…
      return fits.current || (!IOS && atTop.current);
    };
    return PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_e, g) => pullsDown(g),
      onMoveShouldSetPanResponder:        (_e, g) => pullsDown(g),
      onPanResponderGrant: () => Keyboard.dismiss(),
      onPanResponderMove: (_e, g) => dragY.setValue(Math.max(0, g.dy)),
      onPanResponderRelease: (_e, g) => {
        if (g.dy > Math.min(CLOSE_DISTANCE, cardH.current / 4 || CLOSE_DISTANCE) || g.vy > CLOSE_VELOCITY) slideAway();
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
        if (!fits.current && atTop.current && e.nativeEvent.contentOffset.y >= 0) measure();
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
    /** The content is taller than the sheet, so its scroll view is on. */
    canScroll: () => !fits.current,
    /** translateY for the card. */
    sheetY,
    backdropOpacity: sheetY.interpolate({ inputRange: [0, 400], outputRange: [1, 0], extrapolate: 'clamp' }),
    /** Grabber / header: a downward drag always moves the card. */
    handleHandlers: handle.panHandlers,
    /** The card itself. */
    sheetProps: {
      ...sheet.panHandlers,
      onTouchEnd: clearTouch,
      onTouchCancel: clearTouch,
      onLayout: (e: LayoutChangeEvent) => { cardH.current = e.nativeEvent.layout.height; },
    },
    /**
     * Spread on one view right inside the card, around everything in it, and on
     * one inside each scroll view (holdTouch). The Modal is above the card: if it
     * takes the touch, the card is never asked about the drag.
     */
    holdProps: holdTouch,
    /** Spread on the sheet's main Animated.ScrollView. */
    scrollProps: {
      onScroll,
      onScrollEndDrag,
      onTouchStart: () => { touchInScroll.current = true; },
      onLayout: (e: LayoutChangeEvent) => { viewH.current = e.nativeEvent.layout.height; measure(); },
      onContentSizeChange: (_w: number, h: number) => { contentH.current = h; measure(); },
      scrollEnabled: scrolls,
      scrollEventThrottle: 16,
      bounces: IOS,
      alwaysBounceVertical: IOS,
    },
    /** translateY for the scroll view (keeps its content on the card while overscrolled). */
    scrollShift,
  };
}
