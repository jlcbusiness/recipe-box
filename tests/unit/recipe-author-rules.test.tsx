import { describe, expect, it } from 'vitest';
import {
  formatRecipeByline,
  getRecipeAuthorDefault,
  resolveRecipeAuthor,
  UNKNOWN_RECIPE_AUTHOR,
} from '../../src/lib/recipes/author-rules';

describe('recipe author rules', () => {
  it('uses the publication author when available and Unknown author otherwise', () => {
    expect(getRecipeAuthorDefault({ publication_type: 'book', author: '  Ada Baker  ' })).toBe(
      'Ada Baker',
    );
    expect(getRecipeAuthorDefault({ publication_type: 'magazine', author: null })).toBe(
      UNKNOWN_RECIPE_AUTHOR,
    );
    expect(getRecipeAuthorDefault({ publication_type: 'collection', author: 'Ignored' })).toBe(
      UNKNOWN_RECIPE_AUTHOR,
    );
  });

  it('keeps a nonblank recipe override ahead of the publication default', () => {
    expect(
      resolveRecipeAuthor('  Grandma Alice  ', {
        publication_type: 'book',
        author: 'Ada Baker',
      }),
    ).toBe('Grandma Alice');
    expect(resolveRecipeAuthor(' ', null)).toBe(UNKNOWN_RECIPE_AUTHOR);
  });

  it('lowercases the unknown-author fallback only in bylines', () => {
    expect(formatRecipeByline(UNKNOWN_RECIPE_AUTHOR)).toBe('By unknown author');
    expect(formatRecipeByline('Grandma Alice')).toBe('By Grandma Alice');
  });
});
