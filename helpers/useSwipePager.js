import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, PanResponder } from 'react-native';

/**
 * Horizontal tab pager with PanResponder. Sets drag origin synchronously on grant
 * so the first move event does not use the previous gesture's stopAnimation callback.
 */
export default function useSwipePager(count, options = {}) {
  const {
    canSwipe,
    capture = false,
    moveThreshold = 12,
    moveBias = 6,
    ignoreLeftEdgePx = 0,
  } = options;

  const swipeGateRef = useRef(canSwipe);
  useEffect(() => {
    swipeGateRef.current = canSwipe;
  }, [canSwipe]);

  const [selectedIndex, setSelectedIndex] = useState(0);
  const [pagerWidth, setPagerWidth] = useState(0);
  const pagerTranslateX = useState(() => new Animated.Value(0))[0];
  const dragStartTranslateX = useRef(0);
  const selectedIndexRef = useRef(0);

  useEffect(() => {
    selectedIndexRef.current = selectedIndex;
  }, [selectedIndex]);

  const clampTranslateX = useCallback((value) => {
    if (!pagerWidth) return 0;
    return Math.max(-(count - 1) * pagerWidth, Math.min(0, value));
  }, [count, pagerWidth]);

  const snapToIndex = useCallback((index) => {
    const clampedIndex = Math.max(0, Math.min(count - 1, index));
    if (pagerWidth) {
      Animated.spring(pagerTranslateX, {
        toValue: -clampedIndex * pagerWidth,
        useNativeDriver: true,
        damping: 22,
        stiffness: 240,
        mass: 0.8,
      }).start();
    }
    if (clampedIndex !== selectedIndexRef.current) {
      setSelectedIndex(clampedIndex);
    }
  }, [count, pagerTranslateX, pagerWidth]);

  const panResponder = useMemo(() => {
    const allowsSwipe = (gesture) => {
      if (swipeGateRef.current?.current === false) return false;
      if (!pagerWidth) return false;
      // x0 stays 0 until the responder is granted, so it cannot mark the left edge here.
      const startX = gesture.moveX - gesture.dx;
      if (ignoreLeftEdgePx > 0 && startX < ignoreLeftEdgePx) return false;
      return Math.abs(gesture.dx) > moveThreshold
        && Math.abs(gesture.dx) > Math.abs(gesture.dy) + moveBias;
    };

    const responder = {
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_, gesture) => allowsSwipe(gesture),
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        dragStartTranslateX.current = pagerWidth ? -selectedIndexRef.current * pagerWidth : 0;
        pagerTranslateX.stopAnimation();
      },
      onPanResponderMove: (_, gesture) => {
        const nextTranslateX = clampTranslateX(dragStartTranslateX.current + gesture.dx);
        pagerTranslateX.setValue(nextTranslateX);
      },
      onPanResponderRelease: (_, gesture) => {
        if (!pagerWidth) return;
        const projected = clampTranslateX(
          dragStartTranslateX.current + gesture.dx + gesture.vx * 35
        );
        const nextIndex = Math.max(0, Math.min(count - 1, Math.round(-projected / pagerWidth)));
        snapToIndex(nextIndex);
      },
      onPanResponderTerminate: () => {
        snapToIndex(selectedIndexRef.current);
      },
    };
    if (capture) {
      responder.onMoveShouldSetPanResponderCapture = (_, gesture) => allowsSwipe(gesture);
    }
    return PanResponder.create(responder);
  }, [
    capture,
    clampTranslateX,
    count,
    ignoreLeftEdgePx,
    moveBias,
    moveThreshold,
    pagerTranslateX,
    pagerWidth,
    snapToIndex,
  ]);

  const onPagerLayout = useCallback(({ nativeEvent }) => {
    const nextWidth = nativeEvent.layout.width;
    if (!nextWidth || Math.abs(nextWidth - pagerWidth) < 1) return;
    setPagerWidth(nextWidth);
    pagerTranslateX.setValue(-selectedIndexRef.current * nextWidth);
  }, [pagerTranslateX, pagerWidth]);

  return {
    selectedIndex,
    setSelectedIndex,
    pagerWidth,
    pagerTranslateX,
    panHandlers: panResponder.panHandlers,
    snapToIndex,
    onPagerLayout,
  };
}