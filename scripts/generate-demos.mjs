#!/usr/bin/env node
/**
 * Build the built-in demo projects from the original synthesized fixtures.
 * The projects embed their source audio so they stay self-contained in the
 * packaged app and in any copy the user saves.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fixtures = path.join(root, 'e2e', 'fixtures');
const output = path.join(root, 'resources', 'demos');
const constants = fs.readFileSync(path.join(root, 'src', 'shared', 'constants.ts'), 'utf8');
const versionMatch = constants.match(/PROJECT_FILE_VERSION\s*=\s*(\d+)/);
if (!versionMatch) throw new Error('Could not find PROJECT_FILE_VERSION');
const PROJECT_FILE_VERSION = Number(versionMatch[1]);

function wavInfo(file) {
  const bytes = fs.readFileSync(file);
  if (bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error(`${file} is not a WAV file`);
  }
  const channels = bytes.readUInt16LE(22);
  const sampleRate = bytes.readUInt32LE(24);
  let offset = 12;
  let dataBytes = 0;
  while (offset + 8 <= bytes.length) {
    const id = bytes.toString('ascii', offset, offset + 4);
    const size = bytes.readUInt32LE(offset + 4);
    if (id === 'data') {
      dataBytes = size;
      break;
    }
    offset += 8 + size + (size % 2);
  }
  if (!channels || !sampleRate || !dataBytes) throw new Error(`Could not read ${file}`);
  return {
    channels,
    sampleRate,
    frames: dataBytes / (channels * 2),
    duration: dataBytes / (channels * 2 * sampleRate),
  };
}

function source(id, name, fixture, bpm, key = '') {
  const file = path.join(fixtures, fixture);
  const info = wavInfo(file);
  return {
    id,
    name,
    path: '',
    duration: info.duration,
    channels: info.channels,
    bpm,
    bpmSource: 'detected',
    gridOffset: 0,
    key,
    embeddedAudio: fs.readFileSync(file).toString('base64'),
  };
}

const track = (id, name, color) => ({
  id,
  name,
  volume: 1,
  muted: false,
  solo: false,
  color,
});
const clip = (id, loopId, trackId, startBeats, repeats, gainDb = 0) => ({
  id,
  loopId,
  trackId,
  startBeats,
  repeats,
  gainDb,
  fadeInMs: 2,
  fadeOutMs: 2,
});
const marker = (id, name, beat) => ({ id, name, beat });
const base = (name, bpm, timeSignature, swing, syncToTempo) => ({
  app: 'Loopi',
  version: PROJECT_FILE_VERSION,
  savedAt: '2026-12-26T00:00:00.000Z',
  name,
  bpm,
  timeSignature,
  swing,
  syncToTempo,
  sources: [],
  loops: [],
  tracks: [],
  clips: [],
  markers: [],
});

function neonRoute() {
  const demo = base('Neon Route', 120, '4/4', 0, true);
  const drumsFile = 'drums_120bpm_4bars.wav';
  const melodyFile = 'melody_120bpm_2bars.wav';
  const drums = source('demo-neon-drums', 'Neon Drums', drumsFile, 120);
  const melody = source('demo-neon-melody', 'Neon Melody', melodyFile, 120, 'E minor');
  const bar = (60 / 120) * 4;
  demo.sources = [drums, melody];
  demo.tracks = [
    track('demo-neon-track-beat', 'Beat', '#63b3ed'),
    track('demo-neon-track-hats', 'Hats', '#5eead4'),
    track('demo-neon-track-melody', 'Melody', '#fbbf24'),
  ];
  demo.loops = [
    {
      id: 'demo-neon-loop-drums',
      name: 'Neon Drums',
      sourceId: drums.id,
      start: 0,
      end: Math.min(drums.duration, bar * 4),
      favorite: true,
      tags: ['drums', '4-bar'],
    },
    {
      id: 'demo-neon-loop-hats',
      name: 'Neon Hats',
      sourceId: drums.id,
      start: 0,
      end: Math.min(drums.duration, bar),
      tags: ['drums', 'short'],
    },
    {
      id: 'demo-neon-loop-melody',
      name: 'Neon Melody',
      sourceId: melody.id,
      start: 0,
      end: Math.min(melody.duration, bar * 2),
      favorite: true,
      tags: ['melody', 'hook'],
    },
  ];
  demo.clips = [
    clip('demo-neon-clip-beat', 'demo-neon-loop-drums', 'demo-neon-track-beat', 0, 2),
    clip('demo-neon-clip-hats', 'demo-neon-loop-hats', 'demo-neon-track-hats', 0, 8, -5),
    clip('demo-neon-clip-melody', 'demo-neon-loop-melody', 'demo-neon-track-melody', 0, 4, -2),
  ];
  demo.markers = [
    marker('demo-neon-marker-intro', 'Intro', 0),
    marker('demo-neon-marker-drop', 'Drop', 16),
    marker('demo-neon-marker-break', 'Break', 24),
  ];
  return demo;
}

function slowOrbit() {
  const demo = base('Slow Orbit', 90, '4/4', 30, true);
  const breakbeat = source('demo-orbit-break', 'Orbit Break', 'breakbeat_90bpm_4bars.wav', 90);
  const melody = source('demo-orbit-melody', 'Orbit Melody', 'melody_120bpm_2bars.wav', 120, 'E minor');
  const bar = (60 / 90) * 4;
  demo.sources = [breakbeat, melody];
  demo.tracks = [
    track('demo-orbit-track-break', 'Break', '#a78bfa'),
    track('demo-orbit-track-short', 'Short', '#fb7185'),
    track('demo-orbit-track-melody', 'Melody', '#5eead4'),
  ];
  demo.loops = [
    {
      id: 'demo-orbit-loop-break',
      name: 'Orbit Break',
      sourceId: breakbeat.id,
      start: 0,
      end: Math.min(breakbeat.duration, bar * 4),
      favorite: true,
      tags: ['break', '90'],
    },
    {
      id: 'demo-orbit-loop-half',
      name: 'Orbit Half',
      sourceId: breakbeat.id,
      start: 0,
      end: Math.min(breakbeat.duration, bar * 2),
      tags: ['break', 'short'],
    },
    {
      id: 'demo-orbit-loop-melody',
      name: 'Orbit Melody',
      sourceId: melody.id,
      start: 0,
      end: Math.min(melody.duration, 4),
      tags: ['melody', 'sync'],
    },
  ];
  demo.clips = [
    clip('demo-orbit-clip-break', 'demo-orbit-loop-break', 'demo-orbit-track-break', 0, 2),
    clip('demo-orbit-clip-short', 'demo-orbit-loop-half', 'demo-orbit-track-short', 0, 8, -6),
    clip('demo-orbit-clip-melody', 'demo-orbit-loop-melody', 'demo-orbit-track-melody', 0, 4, -2),
  ];
  demo.markers = [
    marker('demo-orbit-marker-intro', 'Intro', 0),
    marker('demo-orbit-marker-lift', 'Lift', 8),
    marker('demo-orbit-marker-outro', 'Outro', 24),
  ];
  return demo;
}

const defs = [
  { id: 'neon-route', file: 'neon-route.loopi', descriptionKey: 'tour.demoNeonRoute', build: neonRoute },
  { id: 'slow-orbit', file: 'slow-orbit.loopi', descriptionKey: 'tour.demoSlowOrbit', build: slowOrbit },
];

fs.mkdirSync(output, { recursive: true });
const manifest = { demos: [] };
for (const def of defs) {
  const demo = def.build();
  const filePath = path.join(output, def.file);
  fs.writeFileSync(filePath, `${JSON.stringify(demo, null, 2)}\n`);
  manifest.demos.push({
    id: def.id,
    file: def.file,
    name: demo.name,
    descriptionKey: def.descriptionKey,
    bpm: demo.bpm,
    timeSignature: demo.timeSignature,
    swing: demo.swing,
    sourceCount: demo.sources.length,
    loopCount: demo.loops.length,
    clipCount: demo.clips.length,
    favoriteCount: demo.loops.filter((loop) => loop.favorite).length,
  });
}
fs.writeFileSync(path.join(output, 'index.json'), `${JSON.stringify(manifest, null, 2)}\n`);
for (const entry of manifest.demos) {
  const filePath = path.join(output, entry.file);
  console.log(`${entry.file}: ${(fs.statSync(filePath).size / 1024 / 1024).toFixed(2)} MB`);
}
