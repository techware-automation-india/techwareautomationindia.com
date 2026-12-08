import { useEffect, useRef } from "react";

/**
 * Academic / Fiscal year helper (April 1 – March 31).
 * April (month index 3) through December -> current calendar year.
 * January through March -> previous calendar year.
 */
export function getCurrentAcademicYear(date = new Date()) {
  const y = date.getFullYear();
  const m = date.getMonth();
  return m >= 3 ? y : y - 1;
}

/**
 * Calls `onRefresh(newAcademicYear)` automatically at 12:00 AM on April 1
 * (or whenever the academic year rolls over while the page is open).
 */
export function useAprilFirstRefresh(onRefresh) {
  const callbackRef = useRef(onRefresh);
  callbackRef.current = onRefresh;

  useEffect(() => {
    let lastYear = getCurrentAcademicYear(new Date());
    let timerId = null;

    const scheduleNextMidnight = () => {
      const now = new Date();
      const nextMidnight = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() + 1,
        0,
        0,
        1,
        0
      );
      const delay = Math.max(1000, nextMidnight.getTime() - now.getTime());
      timerId = setTimeout(() => {
        const currentYear = getCurrentAcademicYear(new Date());
        if (currentYear !== lastYear) {
          lastYear = currentYear;
          callbackRef.current?.(currentYear);
        }
        scheduleNextMidnight();
      }, delay);
    };

    scheduleNextMidnight();
    return () => {
      if (timerId) clearTimeout(timerId);
    };
  }, []);
}
