# Home calendar Week/Month switch

File: `components/home/CalendarPreview.jsx`

## What looked broken

Switching Week and Month felt like it was not running at full frame rate. A phone recording was a steady 60fps, but the notifications stayed put for about 100ms, then jumped most of the way in one frame, and after that the height moved about every other frame. Switching to Month also flashed a blank calendar.

## Cause

- The frame height was animated with React Native `Animated.timing` and `useNativeDriver: false`. Height has to reflow the page, so those updates ran on the JS thread. The calendar remount blocked that thread, missed frames piled up, and the first painted step jumped ahead on the easing curve.
- `key={view}` unmounted one `@super-calendar/native` calendar and mounted the other. The old grid disappeared before the new one had drawn.

## Fix

- Animate the frame height with Reanimated `useSharedValue`, `useAnimatedStyle`, and `withTiming`, so the resize runs on the UI thread.
- Keep one month calendar. `weekCollapse` (a local patch on `@super-calendar/native`) animates each week row: the other rows shrink away, and the current row grows from the month row height to the week row height. The day cells stay mounted.
- A collapsing row keeps its day cells at month height in an absolute layer clipped by the animated slot; skip the capped-month grid `minHeight` while collapsing; fade other rows (`opacity ~ 1 - 3×progress`) so iOS does not stack uncropped pixels when the bottom weeks shrink together.
- The month stays laid out at its full height. The frame clips it, so the pager does not remeasure on every animation frame.
- The pill slide and the height share `VIEW_SWITCH_MS`.

## Do not undo

- Do not put this height animation back on JS-thread `Animated`.
- Do not remount the calendar with `key={view}` when switching Week and Month.
- Do not swap in a separate week calendar for this transition. The week is the current month row, grown taller.
