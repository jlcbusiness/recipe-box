import { describe, expect, it } from 'vitest';
import {
  getOpinionColor,
  getOpinionColorLabel,
  isOpinionColorCategory,
  isOpinionColorChoice,
  isOpinionColorKey,
  opinionColorOptions,
} from '../../src/lib/recipes/opinion-colors';

describe('opinion colors', () => {
  it('accepts only the named palette keys and keeps None out of stored keys', () => {
    const namedOptions = opinionColorOptions.filter((option) => option.value !== 'none');

    expect(namedOptions).toHaveLength(15);
    for (const option of namedOptions) {
      expect(isOpinionColorKey(option.value)).toBe(true);
    }
    expect(isOpinionColorKey('not-a-color')).toBe(false);
    expect(isOpinionColorKey('none')).toBe(false);
    expect(isOpinionColorChoice('none')).toBe(true);
    expect(isOpinionColorChoice(null)).toBe(false);
    expect(getOpinionColorLabel(null)).toBe('None');
  });

  it('allows opinion colors only for Verdict and Enthusiasm', () => {
    expect(isOpinionColorCategory('verdict')).toBe(true);
    expect(isOpinionColorCategory('enthusiasm')).toBe(true);
    expect(isOpinionColorCategory('food_type')).toBe(false);
    expect(isOpinionColorCategory(null)).toBe(false);
  });

  it('maps known keys to approved colors and rejects arbitrary CSS values', () => {
    expect(getOpinionColor('rose')).toBe('#8F2D59');
    expect(getOpinionColor('not-a-color')).toBeUndefined();
    expect(getOpinionColor('url(https://example.invalid)')).toBeUndefined();
  });
});
