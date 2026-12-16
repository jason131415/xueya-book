import { describe, expect, it } from 'vitest';
import {
  buildTtsSpeechText,
  classifyBp,
  computeStats,
  getPeriodTag,
  validateBpValues,
} from './bpClassifier';
import type { BpRecord } from '../types/bp';

describe('classifyBp (中国高血压防治指南分级)', () => {
  it('classifies normal, elevated, and low accurately', () => {
    expect(classifyBp(119, 79).category).toBe('normal');
    expect(classifyBp(110, 70).category).toBe('normal');
    expect(classifyBp(120, 79).category).toBe('elevated');
    expect(classifyBp(139, 89).category).toBe('elevated');
    expect(classifyBp(88, 65).category).toBe('low');
    expect(classifyBp(100, 58).category).toBe('low');
  });

  it('prioritizes higher hypertension stage including isolated systolic hypertension', () => {
    expect(classifyBp(140, 70).category).toBe('stage1');
    expect(classifyBp(130, 90).category).toBe('stage1');
    expect(classifyBp(160, 82).category).toBe('stage2');
    expect(classifyBp(135, 102).category).toBe('stage2');
    expect(classifyBp(180, 95).category).toBe('stage3');
    expect(classifyBp(150, 112).category).toBe('stage3');
    expect(classifyBp(185, 110).isUrgent).toBe(true);
  });
});

describe('validateBpValues (生理范围防呆校验)', () => {
  it('accepts normal values with optional pulse', () => {
    expect(validateBpValues(128, 82, 74).valid).toBe(true);
    expect(validateBpValues(128, 82, null).valid).toBe(true);
  });

  it('rejects reversed systolic/diastolic and out-of-range readings', () => {
    expect(validateBpValues(80, 120, 72).valid).toBe(false);
    expect(validateBpValues(100, 100, 72).valid).toBe(false);
    expect(validateBpValues(310, 80, 72).valid).toBe(false);
    expect(validateBpValues(120, 20, 72).valid).toBe(false);
    expect(validateBpValues(120, 80, 260).valid).toBe(false);
  });

  it('emits warnings for narrow pulse pressure or crisis reading while keeping valid', () => {
    const narrow = validateBpValues(100, 90, 70);
    expect(narrow.valid).toBe(true);
    expect(narrow.warnings.length).toBeGreaterThan(0);

    const urgent = validateBpValues(186, 102, 84);
    expect(urgent.valid).toBe(true);
    expect(urgent.warnings.length).toBeGreaterThan(0);
  });
});

describe('helpers & stats', () => {
  it('assigns period tags by hour', () => {
    expect(getPeriodTag(new Date(2026, 5, 1, 7, 30))).toBe('morning');
    expect(getPeriodTag(new Date(2026, 5, 1, 12, 30))).toBe('noon');
    expect(getPeriodTag(new Date(2026, 5, 1, 20, 0))).toBe('evening');
    expect(getPeriodTag(new Date(2026, 5, 1, 1, 15))).toBe('night');
  });

  it('builds readable TTS text for confirm and review modes', () => {
    const confirmText = buildTtsSpeechText(128, 82, 74, 'confirm');
    expect(confirmText).toContain('高压 128');
    expect(confirmText).toContain('请核对后保存');

    const reviewText = buildTtsSpeechText(128, 82, 74, 'review');
    expect(reviewText).toContain('最近一次测量');
    expect(reviewText).not.toContain('保存');
  });

  it('computes accurate statistics', () => {
    const sample: BpRecord[] = [
      {
        id: '1',
        systolic: 120,
        diastolic: 80,
        pulse: 70,
        measuredAt: '2026-12-01T08:00:00.000Z',
        period: 'morning',
        source: 'camera_ai',
        createdAt: '2026-12-01T08:00:00.000Z',
      },
      {
        id: '2',
        systolic: 140,
        diastolic: 90,
        pulse: 80,
        measuredAt: '2026-12-02T20:00:00.000Z',
        period: 'evening',
        source: 'manual',
        createdAt: '2026-12-02T20:00:00.000Z',
      },
    ];
    const stats = computeStats(sample);
    expect(stats.count).toBe(2);
    expect(stats.avgSys).toBe(130);
    expect(stats.avgDia).toBe(85);
    expect(stats.avgPulse).toBe(75);
    expect(stats.highCount).toBe(1);
    expect(stats.normalRate).toBe(50);
  });
});
