/**
 * Shared Vitest setup: DOM capability stubs (matchMedia / ResizeObserver are
 * absent in jsdom) + automatic RTL cleanup between tests.
 */

import { afterEach, vi } from 'vitest';
import { cleanup } from '@testing-library/react';

afterEach(() => {
  cleanup();
});

if (typeof window !== 'undefined') {
  if (!window.matchMedia) {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
  }
  if (typeof globalThis.ResizeObserver === 'undefined') {
    class ResizeObserverStub {
      observe(): void {
        /* no-op in jsdom */
      }
      unobserve(): void {
        /* no-op in jsdom */
      }
      disconnect(): void {
        /* no-op in jsdom */
      }
    }
    // eslint-disable-next-line ts/no-unsafe-assignment
    globalThis.ResizeObserver =
      ResizeObserverStub as unknown as typeof ResizeObserver;
  }
}
