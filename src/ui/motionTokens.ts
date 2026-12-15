import type { Transition } from 'framer-motion';

/** Shared Framer Motion physics (UI Theme & Motion spec §3.1). */
export const DLSU_MOTION = {
  tactileSpring: {
    type: 'spring',
    stiffness: 420,
    damping: 32,
    mass: 0.8,
  } satisfies Transition,
  editorialEase: [0.22, 1, 0.36, 1] as [number, number, number, number],
  cardHover: {
    y: -2,
    transition: { duration: 0.16, ease: [0.22, 1, 0.36, 1] as [number, number, number, number] },
  },
  cardTap: {
    scale: 0.985,
    transition: { duration: 0.08 },
  },
} as const;

/** Returns an instant transition when the user prefers reduced motion. */
export function motionTransition<T extends Transition>(
  transition: T,
  reducedMotion: boolean | null,
): T | { duration: 0 } {
  if (reducedMotion) return { duration: 0 };
  return transition;
}
