import type { Config } from 'tailwindcss'

export default {
  darkMode: ['class', '[data-theme="dark"]'],
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        header: ['Fraunces', 'Georgia', 'serif'],
        data: ['"Source Serif 4"', 'Newsreader', 'Georgia', 'serif'],
      },
      colors: {
        canvas: 'var(--bg-canvas)',
        surface: 'var(--bg-surface)',
        elevated: 'var(--bg-surface-elevated)',
        subtle: 'var(--border-subtle)',
        strong: 'var(--border-strong)',
        brand: {
          DEFAULT: 'var(--brand-primary)',
          hover: 'var(--brand-primary-hover)',
          secondary: 'var(--brand-secondary)',
          tint: 'var(--brand-tint)',
          tintText: 'var(--brand-tint-text)',
        },
        ink: {
          DEFAULT: 'var(--text-primary)',
          secondary: 'var(--text-secondary)',
          muted: 'var(--text-muted)',
        },
      },
    },
  },
  plugins: [],
} satisfies Config
