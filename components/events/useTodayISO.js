import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { todayLocalISO } from '../../helpers/common';

/** Local YYYY-MM-DD that rolls over at midnight and when the app returns to the foreground. */
export default function useTodayISO() {
  const [today, setToday] = useState(todayLocalISO);

  useEffect(() => {
    const update = () => setToday((prev) => {
      const next = todayLocalISO();
      return next === prev ? prev : next;
    });

    let timer;
    const scheduleMidnight = () => {
      const now = new Date();
      const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1);
      timer = setTimeout(() => {
        update();
        scheduleMidnight();
      }, nextMidnight.getTime() - now.getTime());
    };
    scheduleMidnight();

    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') update();
    });

    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, []);

  return today;
}
