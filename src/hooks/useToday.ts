import { useEffect, useState } from 'react';
import { today as getToday } from '@/utils/dates';

/** Today's local date; updates at midnight and when the app returns to the foreground. */
export function useToday() {
  const [d, setD] = useState(getToday);
  useEffect(() => {
    const check = () => setD((prev) => (prev === getToday() ? prev : getToday()));
    const t = setInterval(check, 60_000);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);
  return d;
}
