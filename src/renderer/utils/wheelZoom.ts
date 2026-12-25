import { WHEEL_ZOOM_SENSITIVITY } from '@shared/constants';
import { clamp } from '@shared/util';

export interface WheelGesture {
  deltaX: number;
  deltaY: number;
  shiftKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
}

/**
 * Convert a wheel event's vertical delta into a multiplicative zoom change.
 * Scrolling up (negative delta) zooms in; scrolling down zooms out.
 */
export function zoomFromWheel(
  currentZoom: number,
  deltaY: number,
  minZoom: number,
  maxZoom: number,
): number {
  return clamp(
    currentZoom * Math.exp(-deltaY * WHEEL_ZOOM_SENSITIVITY),
    minZoom,
    maxZoom,
  );
}

/**
 * Plain vertical scrolling zooms. Shift+wheel and horizontal trackpad gestures
 * pan the time axis instead. Ctrl/meta+wheel stays a zoom gesture.
 */
export function shouldPanWithWheel(gesture: WheelGesture): boolean {
  if (gesture.ctrlKey || gesture.metaKey) return false;
  if (gesture.shiftKey) return true;
  return Math.abs(gesture.deltaX) > Math.abs(gesture.deltaY);
}

/** Use the dominant delta axis so Shift+wheel works across platforms. */
export function panDistanceFromWheel(gesture: WheelGesture): number {
  return Math.abs(gesture.deltaY) >= Math.abs(gesture.deltaX)
    ? gesture.deltaY
    : gesture.deltaX;
}
