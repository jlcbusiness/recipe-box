import type { ExportRecord, ExportTableName, PortableData } from '../exports/rules';
import { isTagType } from '../recipes/tag-types';
import {
  type ImportChoice,
  type ImportPlan,
  planImport,
  type RecipeImportOptions,
} from './planning';
import { findImportMatches, normalizeImportName } from './rules';

type ExistingRecords = Partial<Record<ExportTableName, ExportRecord[]>>;
type ImportMatch = ReturnType<typeof findImportMatches>[number];

export function parseReviewedTagTypeChanges(value: unknown): ImportPlan['tagTypeChanges'] | null {
  if (!Array.isArray(value)) return null;
  const changes: ImportPlan['tagTypeChanges'] = [];
  for (const item of value) {
    if (item === null || typeof item !== 'object' || Array.isArray(item)) return null;
    const change = item as Record<string, unknown>;
    if (
      typeof change.tagId !== 'string' ||
      typeof change.tagName !== 'string' ||
      typeof change.previousType !== 'string' ||
      !isTagType(change.previousType) ||
      typeof change.nextType !== 'string' ||
      !isTagType(change.nextType) ||
      typeof change.recipeAssignmentCount !== 'number' ||
      !Number.isSafeInteger(change.recipeAssignmentCount) ||
      Number(change.recipeAssignmentCount) < 0 ||
      typeof change.publicationAssignmentCount !== 'number' ||
      !Number.isSafeInteger(change.publicationAssignmentCount) ||
      Number(change.publicationAssignmentCount) < 0
    ) {
      return null;
    }
    changes.push({
      tagId: change.tagId,
      tagName: change.tagName,
      previousType: change.previousType,
      nextType: change.nextType,
      recipeAssignmentCount: Number(change.recipeAssignmentCount),
      publicationAssignmentCount: Number(change.publicationAssignmentCount),
    });
  }
  return changes;
}

export function resolveImportMatches(
  incoming: PortableData,
  existing: ExistingRecords,
  choices: Readonly<Record<string, ImportChoice>>,
) {
  const matchRecords = {
    recipes: existing.recipes ?? [],
    publications: existing.publications ?? [],
  };
  const publicationMatches = findImportMatches(incoming, {
    recipes: [],
    publications: matchRecords.publications,
  }).filter((match) => match.kind === 'publication');
  const publicationResolutions = new Map<string, string>();

  for (const publication of incoming.records.publications) {
    const incomingId = String(publication.id);
    const match = publicationMatches.find((item) => item.incomingId === incomingId);
    if (publication.publication_type === 'collection') {
      const recipeTin = (existing.publications ?? []).find(
        (item) => item.trashed_at == null && item.publication_type === 'collection',
      );
      if (recipeTin) publicationResolutions.set(incomingId, String(recipeTin.id));
      continue;
    }

    if (incoming.scope.type === 'recipe') {
      const candidates = (existing.publications ?? []).filter(
        (item) =>
          item.trashed_at == null &&
          item.publication_type === publication.publication_type &&
          normalizeImportName(String(item.name ?? '')) ===
            normalizeImportName(String(publication.name ?? '')),
      );
      publicationResolutions.set(
        incomingId,
        candidates.length === 1 ? String(candidates[0].id) : `new:${incomingId}`,
      );
      continue;
    }

    const choice = choices[`publication:${incomingId}`];
    if (match?.existingIds.length && choice && match.existingIds.includes(choice.targetId)) {
      publicationResolutions.set(
        incomingId,
        choice.action === 'duplicate' ? `duplicate:${incomingId}` : choice.targetId,
      );
    } else {
      publicationResolutions.set(incomingId, `new:${incomingId}`);
    }
  }

  const recipeMatches = findImportMatches(incoming, matchRecords, publicationResolutions).filter(
    (match) => match.kind === 'recipe',
  );
  const matches: ImportMatch[] =
    incoming.scope.type === 'recipe'
      ? recipeMatches
      : [
          ...publicationMatches.filter((match) => {
            const publication = incoming.records.publications.find(
              (item) => String(item.id) === match.incomingId,
            );
            return publication?.publication_type !== 'collection';
          }),
          ...recipeMatches,
        ];

  const effectiveChoices: Record<string, ImportChoice> = { ...choices };
  if (
    incoming.scope.type === 'publication' &&
    choices[`publication:${incoming.scope.id}`]?.action === 'replace'
  ) {
    for (const match of recipeMatches) {
      const recipe = incoming.records.recipes.find((item) => String(item.id) === match.incomingId);
      if (String(recipe?.publication_id ?? '') !== incoming.scope.id) continue;
      if (match.existingIds.length === 1) {
        effectiveChoices[`recipe:${match.incomingId}`] = {
          action: 'replace',
          targetId: match.existingIds[0],
        };
      }
    }
  }

  return { matches, effectiveChoices, publicationMatches, recipeMatches };
}

export function makeImportPlan(
  incoming: PortableData,
  existing: ExistingRecords,
  choices: Readonly<Record<string, ImportChoice>>,
  options: RecipeImportOptions = {},
) {
  const resolved = resolveImportMatches(incoming, existing, choices);
  const plan = planImport(incoming, existing, resolved.effectiveChoices, undefined, options);
  return { ...resolved, plan };
}
