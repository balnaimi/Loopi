import type { Source, Track } from '@shared/types';

export function sourceFixture(overrides: Partial<Source> = {}): Source {
  return {
    id: 'source_1',
    name: 'source.wav',
    path: '/tmp/source.wav',
    duration: 10,
    channels: 2,
    bpm: 120,
    bpmSource: 'detected',
    gridOffset: 0,
    key: '',
    ...overrides,
  };
}

export function trackFixture(overrides: Partial<Track> = {}): Track {
  return {
    id: 'track_1',
    name: '',
    volume: 1,
    muted: false,
    solo: false,
    color: '#63b3ed',
    ...overrides,
  };
}
