import { describe, expect, it } from 'vitest';
import {
  generateCsvContent,
  generateJsonBackupContent,
  parseJsonBackupContent,
} from './exporters';
import type { BpRecord } from '../types/bp';

const SAMPLE_RECORDS: BpRecord[] = [
  {
    id: 'rec-1',
    systolic: 128,
    diastolic: 82,
    pulse: 72,
    measuredAt: '2026-12-05T07:30:00.000Z',
    period: 'morning',
    source: 'camera_ai',
    note: '早上服药前,状态良好',
    createdAt: '2026-12-05T07:31:00.000Z',
  },
  {
    id: 'rec-2',
    systolic: 146,
    diastolic: 92,
    pulse: null,
    measuredAt: '2026-12-06T12:15:00.000Z',
    period: 'evening',
    source: 'manual',
    createdAt: '2026-12-06T12:16:00.000Z',
  },
];

describe('exporters (CSV & JSON backup)', () => {
  it('generates UTF-8 BOM CSV with escaped commas', () => {
    const csv = generateCsvContent(SAMPLE_RECORDS);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('收缩压/高压(mmHg)');
    expect(csv).toContain('"早上服药前,状态良好"');
    expect(csv).toContain('1级高血压（轻度）');
  });

  it('round-trips JSON backup export and import cleanly', () => {
    const json = generateJsonBackupContent(SAMPLE_RECORDS, '老妈');
    const parsed = parseJsonBackupContent(json);
    expect(parsed.patientName).toBe('老妈');
    expect(parsed.records).toHaveLength(2);
    expect(parsed.records[0].id).toBe('rec-2');
    expect(parsed.records[1].pulse).toBe(72);
  });

  it('throws clear Chinese error on invalid JSON backup', () => {
    expect(() => parseJsonBackupContent('not-json')).toThrow('有效');
    expect(() => parseJsonBackupContent('{"records":[]}')).toThrow('没有有效');
  });
});
