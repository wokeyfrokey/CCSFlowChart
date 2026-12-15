import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { DLSU_MOTION } from './motionTokens';

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

export interface AnimatedStatNumberProps {
  /** Numeric target; null renders `fallback` with no tween. */
  value: number | null;
  format: (value: number) => string;
  fallback?: string;
  className?: string;
  durationMs?: number;
}

/**
 * Rolling numeric counter (Motion spec §3.2): interpolates over 280ms with
 * editorial ease. Instant under `prefers-reduced-motion` and SSR/tests.
 */
export function AnimatedStatNumber({
  value,
  format,
  fallback = '—',
  className,
  durationMs = 280,
}: AnimatedStatNumberProps) {
  const reducedMotion = useReducedMotion();
  const [display, setDisplay] = useState<number | null>(value);
  const previousRef = useRef<number | null>(value);

  useEffect(() => {
    if (value === null) {
      previousRef.current = null;
      setDisplay(null);
      return;
    }
    const previous = previousRef.current;
    previousRef.current = value;
    if (
      previous === null ||
      previous === value ||
      reducedMotion ||
      typeof requestAnimationFrame !== 'function'
    ) {
      setDisplay(value);
      return;
    }
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / durationMs);
      const eased = easeOutCubic(progress);
      setDisplay(previous + (value - previous) * eased);
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, reducedMotion, durationMs]);

  if (display === null) {
    return <span className={className}>{fallback}</span>;
  }
  return (
    <span className={className} style={{ transition: reducedMotion ? undefined : `opacity 160ms ${DLSU_MOTION.editorialEase.join(',')}` }}>
      {format(display)}
    </span>
  );
}
