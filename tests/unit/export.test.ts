import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LOOP_EXPORT_TEMPLATE,
  renderLoopExportTemplate,
  unknownLoopExportTemplateTokens,
} from '@shared/export';

describe('loop library export templates', () => {
  const values = {
    project: 'Song',
    source: 'drums',
    loop: 'Loop 1',
    bpm: '120',
    bars: '4',
    index: '2',
  };

  it('renders source, BPM, and fallback tokens', () => {
    expect(renderLoopExportTemplate('{source}_{bpm}bpm_{index}', values)).toBe(
      'drums_120bpm_2',
    );
    expect(renderLoopExportTemplate('{project}/{loop} {bars}bars', values)).toBe(
      'Song/Loop 1 4bars',
    );
    expect(DEFAULT_LOOP_EXPORT_TEMPLATE).toContain('{source}');
    expect(DEFAULT_LOOP_EXPORT_TEMPLATE).toContain('{bpm}');
  });

  it('reports unknown tokens and leaves them intact', () => {
    expect(unknownLoopExportTemplateTokens('{source}_{mood}_{bpm}')).toEqual([
      'mood',
    ]);
    expect(renderLoopExportTemplate('{source}_{mood}', values)).toBe(
      'drums_{mood}',
    );
  });
});
