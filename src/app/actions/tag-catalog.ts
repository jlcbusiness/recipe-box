'use server';

import { revalidatePath } from 'next/cache';
import type { TagOption } from '../../lib/recipes/data';
import { isTagColorKey, type TagColorKey, tagColorMeta } from '../../lib/recipes/tag-colors';
import {
  getTagSetLabel,
  isTagSetType,
  isTagType,
  type TagSetType,
} from '../../lib/recipes/tag-types';
import { createClient } from '../../lib/supabase/server';

export type TagCatalogActionState = {
  status?: 'saved' | 'conflict' | 'error';
  message?: string;
  revision?: number;
};

export type TagCreateResult = {
  tag?: TagOption;
  created?: boolean;
  error?: string;
};

const actions = new Set(['add', 'rename', 'merge', 'delete']);
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const colorKeys = new Set(Object.keys(tagColorMeta));
const setActions = new Set(['add', 'add_existing', 'remove', 'reorder']);

function getUuid(formData: FormData, name: string): string | null | undefined {
  const value = formData.get(name);
  if (value === null || value === '') return null;
  return typeof value === 'string' && uuidPattern.test(value) ? value : undefined;
}

export async function manageTagCatalog(
  _previousState: TagCatalogActionState,
  formData: FormData,
): Promise<TagCatalogActionState> {
  const action = formData.get('action');
  const revisionValue = formData.get('revision');
  const revision = typeof revisionValue === 'string' ? Number(revisionValue) : NaN;
  const tagId = getUuid(formData, 'tag_id');
  const replacementId = getUuid(formData, 'replacement_id');
  const nameEntry = formData.get('name');
  const name = typeof nameEntry === 'string' ? nameEntry : null;

  if (
    typeof action !== 'string' ||
    !actions.has(action) ||
    !Number.isSafeInteger(revision) ||
    revision < 1 ||
    tagId === undefined ||
    replacementId === undefined ||
    ((action === 'add' || action === 'rename') && (!name?.trim() || name.trim().length > 160)) ||
    ((action === 'rename' || action === 'merge' || action === 'delete') && tagId === null) ||
    (action === 'merge' && (!replacementId || replacementId === tagId)) ||
    (action === 'delete' && replacementId === tagId)
  ) {
    return { status: 'error', message: 'Choose a valid tag catalog change.' };
  }

  const supabase = await createClient();
  const { data: userData, error: authError } = await supabase.auth.getUser();
  if (authError || !userData.user) {
    return { status: 'error', message: 'Sign in to manage tags.' };
  }

  if (action === 'add') {
    const { data, error } = await supabase.rpc('create_or_get_tag', {
      p_name: name?.trim() ?? '',
      p_expected_revision: revision,
    });
    if (error?.code === '40001' || error?.code === 'PT409') {
      return {
        status: 'conflict',
        message: 'The tag catalog changed in another session. The latest values are loading.',
      };
    }
    if (error?.code === '23505') {
      return { status: 'error', message: 'A tag with that name already exists.' };
    }
    if (error?.code === '23514') {
      return { status: 'error', message: error.message };
    }
    if (error || !data || typeof data !== 'object') {
      return { status: 'error', message: 'Tag catalog could not be updated.' };
    }
    const result = data as { created?: boolean; revision?: number };
    if (!result.created) {
      return { status: 'error', message: 'A tag with that name already exists.' };
    }
    revalidatePath('/settings');
    revalidatePath('/recipes');
    revalidatePath('/recipes/[id]', 'page');
    revalidatePath('/publications');
    revalidatePath('/publications/[id]', 'page');
    return {
      status: 'saved',
      message: 'Tag added.',
      revision: result.revision ?? revision + 1,
    };
  }

  const { data: nextRevision, error } = await supabase.rpc('manage_tag_catalog', {
    p_action: action,
    p_expected_revision: revision,
    p_tag_id: tagId,
    p_name: name,
    p_replacement_id: replacementId,
  });

  if (error?.code === '40001' || error?.code === 'PT409') {
    return {
      status: 'conflict',
      message: 'The tag catalog changed in another session. The latest values are loading.',
    };
  }
  if (error?.code === '23505') {
    return { status: 'error', message: 'A tag with that name already exists.' };
  }
  if (error?.code === '23514') {
    return { status: 'error', message: error.message };
  }
  if (error) {
    return { status: 'error', message: 'Tag catalog could not be updated.' };
  }

  revalidatePath('/settings');
  revalidatePath('/recipes');
  revalidatePath('/recipes/[id]', 'page');
  revalidatePath('/publications');
  revalidatePath('/publications/[id]', 'page');
  return {
    status: 'saved',
    message: 'Tag catalog updated.',
    revision: typeof nextRevision === 'number' ? nextRevision : revision + 1,
  };
}

export async function manageTagSetValue(
  _previousState: TagCatalogActionState,
  formData: FormData,
): Promise<TagCatalogActionState> {
  const action = formData.get('action');
  const tagType = formData.get('tag_type');
  const revisionValue = formData.get('revision');
  const revision = typeof revisionValue === 'string' ? Number(revisionValue) : NaN;
  const tagId = getUuid(formData, 'tag_id');
  const nameEntry = formData.get('name');
  const name = typeof nameEntry === 'string' ? nameEntry.trim() : null;
  const orderedValues = formData.getAll('ordered_id');
  const orderedIds =
    orderedValues.length > 0 && orderedValues.every((value) => typeof value === 'string')
      ? orderedValues.map(String)
      : [];
  const expectedRecipeCountValue = formData.get('expected_recipe_count');
  const expectedPublicationCountValue = formData.get('expected_publication_count');
  const expectedRecipeCount =
    typeof expectedRecipeCountValue === 'string' ? Number(expectedRecipeCountValue) : NaN;
  const expectedPublicationCount =
    typeof expectedPublicationCountValue === 'string' ? Number(expectedPublicationCountValue) : NaN;

  if (
    typeof action !== 'string' ||
    !setActions.has(action) ||
    typeof tagType !== 'string' ||
    !isTagSetType(tagType) ||
    !Number.isSafeInteger(revision) ||
    revision < 1 ||
    tagId === undefined ||
    (action === 'add' && (!name || name.length > 160 || tagId !== null)) ||
    (action === 'add_existing' && tagId === null) ||
    (action === 'remove' && tagId === null) ||
    (action === 'reorder' &&
      (tagId !== null ||
        orderedIds.length === 0 ||
        orderedIds.some((id) => !uuidPattern.test(id)) ||
        new Set(orderedIds).size !== orderedIds.length)) ||
    (action === 'add_existing' &&
      (!Number.isSafeInteger(expectedRecipeCount) ||
        expectedRecipeCount < 0 ||
        !Number.isSafeInteger(expectedPublicationCount) ||
        expectedPublicationCount < 0))
  ) {
    return { status: 'error', message: 'Choose a valid tag set change.' };
  }

  const supabase = await createClient();
  const { data: userData, error: authError } = await supabase.auth.getUser();
  if (authError || !userData.user) {
    return { status: 'error', message: 'Sign in to manage tag sets.' };
  }

  const { data, error } = await supabase.rpc('manage_tag_set_value', {
    p_action: action,
    p_expected_revision: revision,
    p_tag_type: tagType,
    p_tag_id: tagId,
    p_name: name,
    p_ordered_ids: action === 'reorder' ? orderedIds : null,
    p_expected_recipe_count: action === 'add_existing' ? expectedRecipeCount : null,
    p_expected_publication_count: action === 'add_existing' ? expectedPublicationCount : null,
  });
  if (error?.code === 'PT409' || error?.code === '40001') {
    return {
      status: 'conflict',
      message:
        'The tag catalog or assignments changed in another session. The latest values are loading.',
    };
  }
  if (error?.code === '23505') {
    return { status: 'error', message: 'A tag with that name already exists.' };
  }
  if (error?.code === '23514') {
    return { status: 'error', message: error.message };
  }
  if (error || !data || typeof data !== 'object') {
    return { status: 'error', message: 'Tag set could not be updated.' };
  }

  const result = data as { revision?: unknown };
  if (typeof result.revision !== 'number' || !Number.isSafeInteger(result.revision)) {
    return { status: 'error', message: 'Tag set could not be updated.' };
  }

  revalidatePath('/settings');
  revalidatePath('/recipes');
  revalidatePath('/recipes/[id]', 'page');
  revalidatePath('/publications');
  revalidatePath('/publications/[id]', 'page');
  return {
    status: 'saved',
    revision: result.revision,
    message:
      action === 'add'
        ? 'Tag added to set.'
        : action === 'add_existing'
          ? 'Existing tag added to set.'
          : action === 'remove'
            ? 'Tag removed from set.'
            : 'Tag order updated.',
  };
}

export async function setTagSetColor(
  tagType: TagSetType,
  colorKey: TagColorKey,
  revision: number,
): Promise<TagCatalogActionState> {
  if (
    !isTagSetType(tagType) ||
    !colorKeys.has(colorKey) ||
    !Number.isSafeInteger(revision) ||
    revision < 1
  ) {
    return { status: 'error', message: 'Choose a valid tag set color.' };
  }

  const supabase = await createClient();
  const { data: userData, error: authError } = await supabase.auth.getUser();
  if (authError || !userData.user) {
    return { status: 'error', message: 'Sign in to manage tag sets.' };
  }

  const { data, error } = await supabase.rpc('set_tag_set_color', {
    p_tag_type: tagType,
    p_color_key: colorKey,
    p_expected_revision: revision,
  });
  if (error?.code === 'PT409' || error?.code === '40001') {
    return {
      status: 'conflict',
      message: 'The tag catalog changed in another session. The latest values are loading.',
    };
  }
  if (error?.code === '23514') return { status: 'error', message: error.message };
  if (error || typeof data !== 'number') {
    return { status: 'error', message: 'Tag set color could not be updated.' };
  }

  revalidatePath('/settings');
  revalidatePath('/recipes');
  revalidatePath('/recipes/[id]', 'page');
  revalidatePath('/publications');
  revalidatePath('/publications/[id]', 'page');
  return { status: 'saved', revision: data, message: 'Tag set color updated.' };
}

export async function createOrGetTag(name: string): Promise<TagCreateResult> {
  const normalizedName = name.trim();
  if (!normalizedName || normalizedName.length > 160) {
    return { error: 'Tag names must contain 1 to 160 characters.' };
  }

  const supabase = await createClient();
  const { data: userData, error: authError } = await supabase.auth.getUser();
  if (authError || !userData.user) {
    return { error: 'Sign in before adding a tag.' };
  }

  const { data, error } = await supabase.rpc('create_or_get_tag', {
    p_name: normalizedName,
    p_expected_revision: null,
  });
  if (error?.code === '23514') return { error: error.message };
  if (error || !data || typeof data !== 'object') {
    return { error: 'Tag could not be added. Try again.' };
  }

  const result = data as { id?: unknown; created?: unknown };
  if (typeof result.id !== 'string' || !uuidPattern.test(result.id)) {
    return { error: 'Tag could not be added. Try again.' };
  }

  const { data: tag, error: tagError } = await supabase
    .from('tags')
    .select('id, name, color_key, tag_type, sort_order')
    .eq('id', result.id)
    .maybeSingle();
  if (
    tagError ||
    !tag ||
    !isTagColorKey(tag.color_key) ||
    !isTagType(tag.tag_type) ||
    !Number.isSafeInteger(tag.sort_order)
  ) {
    return { error: 'Tag could not be loaded. Refresh and try again.' };
  }

  revalidatePath('/settings');
  return {
    tag: {
      id: tag.id,
      name: tag.name,
      color_key: tag.color_key,
      tag_type: tag.tag_type,
      sort_order: tag.sort_order,
    },
    created: result.created === true,
  };
}

export async function createOrGetTagInSet(
  name: string,
  tagType: TagSetType,
): Promise<TagCreateResult> {
  const normalizedName = name.trim().replace(/\s+/g, ' ');
  if (!isTagSetType(tagType) || !normalizedName || normalizedName.length > 160) {
    return { error: 'Tag names must contain 1 to 160 characters.' };
  }

  const supabase = await createClient();
  const { data: userData, error: authError } = await supabase.auth.getUser();
  if (authError || !userData.user) {
    return { error: 'Sign in before adding a tag.' };
  }

  const { data: revisionData, error: revisionError } = await supabase
    .from('tag_catalog_revisions')
    .select('revision')
    .eq('account_id', userData.user.id)
    .maybeSingle();
  if (revisionError || !Number.isSafeInteger(revisionData?.revision) || !revisionData) {
    return { error: 'The tag catalog could not be loaded. Refresh and try again.' };
  }

  const { data, error } = await supabase.rpc('manage_tag_set_value', {
    p_action: 'add',
    p_expected_revision: revisionData.revision,
    p_tag_type: tagType,
    p_tag_id: null,
    p_name: normalizedName,
    p_ordered_ids: null,
    p_expected_recipe_count: null,
    p_expected_publication_count: null,
  });
  if (error?.code === 'PT409' || error?.code === '40001') {
    return { error: 'The tag catalog changed in another session. Refresh and try again.' };
  }
  if (error?.code === '23514') {
    const message = error.message.toLocaleLowerCase();
    if (message.includes('ordinary tag')) {
      return {
        error: `That name already belongs to an ordinary tag. Choose it from Add or find a tag, or move it into ${getTagSetLabel(tagType)} in Settings.`,
      };
    }
    if (message.includes('another tag set')) {
      return {
        error:
          'That name already belongs to another tag set. Choose it from Add or find a tag instead.',
      };
    }
    if (message.includes('already exists')) {
      return {
        error: `That value is already in ${getTagSetLabel(tagType)}. Choose it from the list instead.`,
      };
    }
    return { error: message };
  }
  if (error?.code === '23505') {
    return {
      error: 'That name is already in use by another tag. Choose it from Add or find a tag.',
    };
  }
  if (error || !data || typeof data !== 'object') {
    return { error: `${getTagSetLabel(tagType)} could not be updated. Try again.` };
  }

  const result = data as { tag_id?: unknown };
  if (typeof result.tag_id !== 'string' || !uuidPattern.test(result.tag_id)) {
    return {
      error: `${getTagSetLabel(tagType)} was updated, but the new tag could not be loaded.`,
    };
  }

  revalidatePath('/settings');
  revalidatePath('/recipes');
  revalidatePath('/recipes/[id]', 'page');
  revalidatePath('/publications');
  revalidatePath('/publications/[id]', 'page');

  const { data: tag, error: tagError } = await supabase
    .from('tags')
    .select('id, name, color_key, tag_type, sort_order')
    .eq('id', result.tag_id)
    .maybeSingle();
  if (
    tagError ||
    !tag ||
    !isTagColorKey(tag.color_key) ||
    tag.tag_type !== tagType ||
    !Number.isSafeInteger(tag.sort_order)
  ) {
    return {
      error: `${getTagSetLabel(tagType)} was updated, but the new tag could not be loaded. Refresh and try again.`,
    };
  }

  return {
    tag: {
      id: tag.id,
      name: tag.name,
      color_key: tag.color_key,
      tag_type: tagType,
      sort_order: tag.sort_order,
    },
    created: true,
  };
}

export async function setTagColor(
  tagId: string,
  colorKey: TagColorKey,
  revision: number,
): Promise<TagCatalogActionState> {
  if (!uuidPattern.test(tagId) || !colorKeys.has(colorKey) || !Number.isSafeInteger(revision)) {
    return { status: 'error', message: 'Choose a valid tag color.' };
  }

  const supabase = await createClient();
  const { data: userData, error: authError } = await supabase.auth.getUser();
  if (authError || !userData.user) {
    return { status: 'error', message: 'Sign in to manage tags.' };
  }

  const { data, error } = await supabase.rpc('set_tag_color', {
    p_tag_id: tagId,
    p_color_key: colorKey,
    p_expected_revision: revision,
  });
  if (error?.code === '40001' || error?.code === 'PT409') {
    return {
      status: 'conflict',
      message: 'The tag catalog changed in another session. The latest values are loading.',
    };
  }
  if (error?.code === '23514') return { status: 'error', message: error.message };
  if (error || typeof data !== 'number') {
    return { status: 'error', message: 'Tag color could not be updated.' };
  }

  revalidatePath('/settings');
  revalidatePath('/recipes');
  revalidatePath('/recipes/[id]', 'page');
  revalidatePath('/publications');
  revalidatePath('/publications/[id]', 'page');
  return { status: 'saved', revision: data };
}
