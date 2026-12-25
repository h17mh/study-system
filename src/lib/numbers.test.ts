import { describe, expect, it } from 'vitest';
import { formatNumber, parseNumber, validatePart } from './numbers';

const value = (text: string) => {
  const parsed = parseNumber(text);
  return parsed.ok ? parsed.value : 'bad';
};

describe('parseNumber', () => {
  it('reads Arabic-Indic and Persian digits', () => {
    expect(value('٣٥')).toBe(35);
    expect(value('۳۵')).toBe(35);
  });
  it('reads the Arabic decimal separator, dot and comma', () => {
    expect(value('٢٢٫٥')).toBe(22.5);
    expect(value('22.5')).toBe(22.5);
    expect(value('22,5')).toBe(22.5);
  });
  it('reads fractions', () => {
    expect(value('51/25')).toBe(2.04);
    expect(value('١٥/٢')).toBe(7.5);
  });
  it('treats empty as no value', () => {
    expect(value('  ')).toBeNull();
  });
  it('rejects everything else', () => {
    for (const text of ['abc', '-3', '1/0', '1/2/3', '1.2.3', '1e3', 'Infinity', '.']) {
      expect(value(text), text).toBe('bad');
    }
  });
});

describe('validatePart', () => {
  it('rejects got greater than out of, beside the got field', () => {
    expect(validatePart({ got: '41', outOf: '40' })).toEqual({
      ok: false,
      gotError: 'أكتر من 40',
      outOfError: null,
    });
  });
  it('rejects a zero or empty out of', () => {
    expect(validatePart({ got: '', outOf: '0' })).toMatchObject({ ok: false });
    expect(validatePart({ got: '', outOf: '' })).toMatchObject({ ok: false });
  });
  it('accepts full marks and a cleared grade', () => {
    expect(validatePart({ got: '40', outOf: '40' })).toEqual({ ok: true, got: 40, outOf: 40 });
    expect(validatePart({ got: '', outOf: '٤٠' })).toEqual({ ok: true, got: null, outOf: 40 });
  });
});

describe('formatNumber', () => {
  it('never rounds a need down', () => {
    expect(formatNumber(22.4, 'up')).toBe('22.4');
    expect(formatNumber(22.333333, 'up')).toBe('22.34');
    expect(formatNumber(22.001, 'up')).toBe('22.01');
  });
  it('never rounds what is in hand up', () => {
    expect(formatNumber(100 / 3, 'down')).toBe('33.33');
    expect(formatNumber(2 / 3, 'down')).toBe('0.66');
  });
  it('ignores float noise', () => {
    expect(formatNumber(42.00000000000001, 'up')).toBe('42');
    expect(formatNumber(0.57 * 100, 'down')).toBe('57');
  });
});
