import { describe, expect, it } from 'vitest';
import {
  availableBarsFrom,
  defaultBars,
  initialAssistantView,
} from '@/utils/startAssistant';

describe('loop start assistant calculations', () => {
  it('counts complete bars from a chosen start', () => {
    expect(availableBarsFrom(0, 120, 8)).toBe(4);
    expect(availableBarsFrom(0.5, 120, 8)).toBe(3);
    expect(availableBarsFrom(7.9, 120, 8)).toBe(0);
  });

  it('keeps the current whole-bar length when it fits', () => {
    expect(defaultBars({ start: 0, end: 4 }, 0, 120, 8)).toBe(2);
    expect(defaultBars({ start: 0, end: 7 }, 0, 120, 8)).toBe(4);
    expect(defaultBars({ start: 0, end: 8 }, 0.5, 120, 8)).toBe(3);
  });

  it('starts the assistant view around the selected point', () => {
    expect(initialAssistantView(0, 8, 120)).toEqual({ start: 0, duration: 8 });
    const view = initialAssistantView(30, 120, 120);
    expect(view.duration).toBe(8);
    expect(view.start).toBeCloseTo(28.4);
    expect(initialAssistantView(0, 1, 120)).toEqual({ start: 0, duration: 1 });
  });
});
