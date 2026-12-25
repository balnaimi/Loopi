import { describe, expect, it } from 'vitest';
import {
  panDistanceFromWheel,
  shouldPanWithWheel,
  zoomFromWheel,
  type WheelGesture,
} from '@/utils/wheelZoom';

function gesture(overrides: Partial<WheelGesture> = {}): WheelGesture {
  return {
    deltaX: 0,
    deltaY: 0,
    shiftKey: false,
    ctrlKey: false,
    metaKey: false,
    ...overrides,
  };
}

describe('wheel zoom', () => {
  it('zooms in on upward scrolling and out on downward scrolling', () => {
    expect(zoomFromWheel(2, -120, 1, 48)).toBeGreaterThan(2);
    expect(zoomFromWheel(2, 120, 1, 48)).toBeLessThan(2);
    expect(zoomFromWheel(2, 0, 1, 48)).toBe(2);
  });

  it('clamps at the configured zoom limits', () => {
    expect(zoomFromWheel(47, -1000, 1, 48)).toBe(48);
    expect(zoomFromWheel(1.1, 1000, 1, 48)).toBe(1);
  });

  it('treats vertical scrolling as zoom and Shift/horizontal gestures as pan', () => {
    expect(shouldPanWithWheel(gesture({ deltaY: -120 }))).toBe(false);
    expect(shouldPanWithWheel(gesture({ deltaY: -120, shiftKey: true }))).toBe(true);
    expect(shouldPanWithWheel(gesture({ deltaX: 80, deltaY: 20 }))).toBe(true);
    expect(shouldPanWithWheel(gesture({ deltaY: -120, ctrlKey: true }))).toBe(false);
    expect(shouldPanWithWheel(gesture({ deltaY: -120, metaKey: true }))).toBe(false);
  });

  it('uses the dominant axis for a pan gesture', () => {
    expect(panDistanceFromWheel(gesture({ deltaX: 10, deltaY: -80 }))).toBe(-80);
    expect(panDistanceFromWheel(gesture({ deltaX: 70, deltaY: 20 }))).toBe(70);
  });
});
