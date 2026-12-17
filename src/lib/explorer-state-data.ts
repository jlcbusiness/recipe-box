import 'server-only';

import {
  createExplorerState,
  defaultRecipeColumnOrder,
  type ExplorerState,
  type ExplorerStateContext,
  normalizeHiddenRecipeColumns,
  normalizeRecipeColumnOrder,
  normalizeRetiredRecipeExplorerState,
} from './explorer-state';
import type { RecipeSupabaseClient } from './recipes/data';

export async function getExplorerState(
  supabase: RecipeSupabaseClient,
  context: ExplorerStateContext,
): Promise<ExplorerState | null> {
  const { state } = await getExplorerStateWithRecovery(supabase, context);
  return state;
}

export async function getExplorerStateWithRecovery(
  supabase: RecipeSupabaseClient,
  context: ExplorerStateContext,
): Promise<{ state: ExplorerState | null; retiredFiltersReset: boolean }> {
  const { data, error } = await supabase
    .from('explorer_state')
    .select('state')
    .eq('context_key', context)
    .maybeSingle();

  if (error || !data) return { state: null, retiredFiltersReset: false };
  const normalized = normalizeRetiredRecipeExplorerState(context, data.state);
  return {
    state: createExplorerState(context, normalized.state),
    retiredFiltersReset: normalized.reset,
  };
}

export async function getRecipeColumnSettings(supabase: RecipeSupabaseClient): Promise<{
  order: string[];
  hiddenColumns?: string[];
}> {
  const { data, error } = await supabase
    .from('accounts')
    .select('recipe_column_order, recipe_hidden_columns')
    .maybeSingle();

  if (error || !data) {
    return { order: [...defaultRecipeColumnOrder] };
  }
  return {
    order: normalizeRecipeColumnOrder(data.recipe_column_order),
    hiddenColumns: normalizeHiddenRecipeColumns(data.recipe_hidden_columns),
  };
}
