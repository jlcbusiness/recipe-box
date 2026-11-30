import type { PublicationType } from './data';

export const UNKNOWN_RECIPE_AUTHOR = 'Unknown author';

export type RecipeAuthorPublication = {
  author: string | null;
  publication_type: PublicationType;
} | null;

export function getRecipeAuthorDefault(publication: RecipeAuthorPublication): string {
  if (!publication || publication.publication_type === 'collection') {
    return UNKNOWN_RECIPE_AUTHOR;
  }
  return publication.author?.trim() || UNKNOWN_RECIPE_AUTHOR;
}

export function resolveRecipeAuthor(
  authorOverride: string | null | undefined,
  publication: RecipeAuthorPublication,
): string {
  return authorOverride?.trim() || getRecipeAuthorDefault(publication);
}

export function formatRecipeByline(author: string): string {
  return `By ${author === UNKNOWN_RECIPE_AUTHOR ? 'unknown author' : author}`;
}
