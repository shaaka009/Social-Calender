# Home calendar Week/Month switch

File: `components/home/CalendarPreview.jsx`

## What looked broken

Switching Week and Month felt like it was not running at full frame rate. A phone recording was a steady 60fps, but the notifications stayed put for about 100ms, then jumped most of the way in one frame, and after that the height moved about every other frame. Switching to Month also flashed a blank calendar.

## Cause

- The frame height was animated with React Native `Animated.timing` and `useNativeDriver: false`. Height has to reflow the page, so those updates ran on the JS thread. The calendar remount blocked that thread, missed frames piled up, and the first painted step jumped ahead on the easing curve.
- `key={view}` unmounted one `@super-calendar/native` calendar and mounted the other. The old grid disappeared before the new one had drawn.

## Fix

- Animate the frame height with Reanimated `useSharedValue`, `useAnimatedStyle`, and `withTiming`, so the resize runs on the UI thread.
- Keep both the week and month calendars mounted. Hide the inactive one with opacity, `pointerEvents`, and accessibility hiding. The frame still clips with `overflow: 'hidden'`.
- The pill slide and the height share `VIEW_SWITCH_MS`.

## Do not undo

- Do not put this height animation back on JS-thread `Animated`.
- Do not remount the calendar with `key={view}` when switching Week and Month.

The two grids still swap in one step. Only the pill and the height are animated.
