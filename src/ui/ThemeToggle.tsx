import { motion, useReducedMotion } from 'framer-motion';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from './useTheme';
import { DLSU_MOTION, motionTransition } from './motionTokens';

/** Presentational-only theme switch (Milestone 0 DoD: flicker-free toggle). */
export function ThemeToggle() {
  const [theme, toggle] = useTheme();
  const reducedMotion = useReducedMotion();
  const transition = motionTransition(DLSU_MOTION.tactileSpring, reducedMotion);
  return (
    <motion.button
      type="button"
      onClick={toggle}
      whileTap={reducedMotion ? undefined : { scale: 0.92 }}
      transition={transition}
      aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
      className="font-dlsu-data flex items-center gap-2 rounded-full border border-strong bg-surface px-3.5 py-1.5 text-sm text-ink shadow-sm transition-colors duration-200 hover:bg-elevated"
    >
      <motion.span
        className="inline-flex"
        animate={reducedMotion ? undefined : { rotate: theme === 'light' ? 0 : 180 }}
        transition={transition}
      >
        {theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
      </motion.span>
      <span>{theme === 'light' ? 'Dark' : 'Light'}</span>
    </motion.button>
  );
}
