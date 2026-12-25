import { describe, expect, it } from 'vitest';
import { dayCount, lectureCount, marksCount } from './arabic';
import { daysUntil, isExamDate } from './dates';
import { progressFor } from './progress';

describe('Arabic agreement', () => {
  it('counts lectures', () => {
    expect([1, 2, 3, 10, 11, 100, 103].map(lectureCount)).toEqual([
      'محاضرة',
      'محاضرتين',
      '3 محاضرات',
      '10 محاضرات',
      '11 محاضرة',
      '100 محاضرة',
      '103 محاضرات',
    ]);
  });
  it('counts days and marks', () => {
    expect([1, 2, 5, 20].map(dayCount)).toEqual(['يوم', 'يومين', '5 أيام', '20 يوم']);
    expect([8, 12, 20].map(marksCount)).toEqual(['8 درجات', '12 درجة', '20 درجة']);
  });
});

describe('progressFor', () => {
  it('matches the spec sentence', () => {
    expect(progressFor(4, 11, 4).message).toBe('خلصت 4 من 11. محتاج محاضرتين في اليوم.');
  });
  it('rounds the daily pace up', () => {
    expect(progressFor(0, 11, 4).perDay).toBe(3);
    expect(progressFor(10, 11, 30).message).toBe('خلصت 10 من 11. محتاج محاضرة في اليوم.');
  });
  it('gives no pace without a date or after the exam', () => {
    expect(progressFor(4, 11, null)).toMatchObject({ perDay: null, message: 'خلصت 4 من 11.' });
    expect(progressFor(4, 11, -1)).toMatchObject({ perDay: null, message: 'خلصت 4 من 11.' });
  });
  it('handles exam day and a finished syllabus', () => {
    expect(progressFor(4, 11, 0).message).toContain('7 محاضرات');
    expect(progressFor(11, 11, 3).message).toBe('خلصت 11 من 11. المنهج كله خلص.');
  });
});

describe('dates', () => {
  const now = new Date(2026, 11, 25, 23, 30);
  it('counts whole calendar days', () => {
    expect(daysUntil('2026-12-26', now)).toBe(1);
    expect(daysUntil('2027-01-14', now)).toBe(20);
    expect(daysUntil('2026-12-25', now)).toBe(0);
    expect(daysUntil('2026-12-24', now)).toBe(-1);
    expect(daysUntil(null, now)).toBeNull();
  });
  it('rejects impossible and half-typed dates', () => {
    expect(isExamDate('2027-02-30')).toBe(false);
    expect(isExamDate('0002-01-01')).toBe(false);
    expect(isExamDate('2027-01-14')).toBe(true);
  });
});
