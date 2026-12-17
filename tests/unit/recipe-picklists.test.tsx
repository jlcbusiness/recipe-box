import { beforeEach, describe, expect, it, vi } from 'vitest';

const { createClient, revalidatePath } = vi.hoisted(() => ({
  createClient: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock('next/cache', () => ({ revalidatePath }));
vi.mock('../../src/lib/supabase/server', () => ({ createClient }));

import {
  createOrGetRecipePicklistValue,
  manageRecipePicklist,
} from '../../src/app/actions/recipe-picklists';

describe('recipe picklist action', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects invalid action input before creating an authenticated client', async () => {
    const formData = new FormData();
    formData.set('action', 'add');
    formData.set('category', 'not-a-category');
    formData.set('revision', '1');

    await expect(manageRecipePicklist({}, formData)).resolves.toEqual({
      status: 'error',
      message: 'Choose a valid picklist change.',
    });
    expect(createClient).not.toHaveBeenCalled();
  });

  it.each(['food_type', 'meal_type', 'cuisine'])(
    'rejects retired %s picklist changes before creating an authenticated client',
    async (category) => {
      const formData = new FormData();
      formData.set('action', 'add');
      formData.set('category', category);
      formData.set('revision', '1');
      formData.set('value', 'Legacy value');

      await expect(manageRecipePicklist({}, formData)).resolves.toEqual({
        status: 'error',
        message: 'Choose a valid picklist change.',
      });
      expect(createClient).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['food_type', 'rose'],
    ['verdict', 'not-a-color'],
  ])(
    'rejects color updates for %s with choice %s before creating a client',
    async (category, value) => {
      const formData = new FormData();
      formData.set('action', 'color');
      formData.set('category', category);
      formData.set('revision', '1');
      formData.set('value_id', '11111111-1111-4111-8111-111111111111');
      formData.set('value', value);

      await expect(manageRecipePicklist({}, formData)).resolves.toEqual({
        status: 'error',
        message: 'Choose a valid picklist change.',
      });
      expect(createClient).not.toHaveBeenCalled();
    },
  );

  it.each(['verdict', 'enthusiasm'])(
    'sends a valid %s color choice through the revision-checked RPC',
    async (category) => {
      const rpc = vi.fn().mockResolvedValue({ data: 4, error: null });
      const getUser = vi
        .fn()
        .mockResolvedValue({ data: { user: { id: 'account-id' } }, error: null });
      createClient.mockResolvedValue({ auth: { getUser }, rpc });
      const formData = new FormData();
      formData.set('action', 'color');
      formData.set('category', category);
      formData.set('revision', '3');
      formData.set('value_id', '11111111-1111-4111-8111-111111111111');
      formData.set('value', 'teal');

      await expect(manageRecipePicklist({}, formData)).resolves.toEqual({
        status: 'saved',
        message: 'Recipe picklist updated.',
      });
      expect(rpc).toHaveBeenCalledWith('manage_recipe_picklist', {
        p_action: 'color',
        p_category: category,
        p_expected_revision: 3,
        p_value_id: '11111111-1111-4111-8111-111111111111',
        p_value: 'teal',
        p_ordered_ids: [],
        p_source_ids: [],
        p_target_id: null,
        p_replacement_id: null,
        p_clear_optional: false,
      });
    },
  );

  it('authenticates and forwards the submitted operation to the owner-scoped RPC', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: 4, error: null });
    const getUser = vi
      .fn()
      .mockResolvedValue({ data: { user: { id: 'account-id' } }, error: null });
    createClient.mockResolvedValue({ auth: { getUser }, rpc });
    const formData = new FormData();
    formData.set('action', 'add');
    formData.set('category', 'preparation');
    formData.set('revision', '3');
    formData.set('value', 'Soup');

    await expect(manageRecipePicklist({}, formData)).resolves.toEqual({
      status: 'saved',
      message: 'Recipe picklist updated.',
    });
    expect(getUser).toHaveBeenCalledOnce();
    expect(rpc).toHaveBeenCalledWith('manage_recipe_picklist', {
      p_action: 'add',
      p_category: 'preparation',
      p_expected_revision: 3,
      p_value_id: null,
      p_value: 'Soup',
      p_ordered_ids: [],
      p_source_ids: [],
      p_target_id: null,
      p_replacement_id: null,
      p_clear_optional: false,
    });
  });

  it.each(['40001', 'PT409'])('reports stale revision %s and requests a refresh', async (code) => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { code } });
    const getUser = vi
      .fn()
      .mockResolvedValue({ data: { user: { id: 'account-id' } }, error: null });
    createClient.mockResolvedValue({ auth: { getUser }, rpc });
    const formData = new FormData();
    formData.set('action', 'reorder');
    formData.set('category', 'equipment');
    formData.set('revision', '2');

    await expect(manageRecipePicklist({}, formData)).resolves.toEqual({
      status: 'conflict',
      message: 'This picklist changed in another session. The latest values are loading.',
    });
  });

  it('validates category and non-empty value before creating an in-editor picklist value', async () => {
    await expect(createOrGetRecipePicklistValue('verdict' as never, 'Great')).resolves.toEqual({
      error: 'Choose a valid picklist category.',
    });
    await expect(createOrGetRecipePicklistValue('equipment', '   ')).resolves.toEqual({
      error: 'Enter a value before adding.',
    });
    expect(createClient).not.toHaveBeenCalled();
  });

  it('reuses a case-insensitively matching picklist value without creating a duplicate', async () => {
    const existingRow = {
      id: '11111111-1111-4111-8111-111111111111',
      category: 'equipment' as const,
      value: 'Dutch oven',
      display_value: 'Dutch oven',
      sort_order: 3,
      is_protected: false,
      opinion_color_key: null,
    };
    const rpc = vi.fn();
    const getUser = vi
      .fn()
      .mockResolvedValue({ data: { user: { id: 'account-id' } }, error: null });
    const order = vi.fn().mockResolvedValue({ data: [existingRow], error: null });
    const eqCategory = vi.fn().mockReturnValue({ order });
    const eqAccount = vi.fn().mockReturnValue({ eq: eqCategory });
    const select = vi.fn().mockReturnValue({ eq: eqAccount });
    const from = vi.fn().mockReturnValue({ select });
    createClient.mockResolvedValue({ auth: { getUser }, from, rpc });

    await expect(createOrGetRecipePicklistValue('equipment', '  dutch   OVEN ')).resolves.toEqual({
      value: existingRow,
      created: false,
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('adds a normalized Things unit using the current category revision and returns it', async () => {
    const createdRow = {
      id: '22222222-2222-4222-8222-222222222222',
      category: 'informal_unit' as const,
      value: 'bunch',
      display_value: 'bunch',
      sort_order: 8,
      is_protected: false,
      opinion_color_key: null,
    };
    const rpc = vi.fn().mockResolvedValue({ data: 2, error: null });
    const getUser = vi
      .fn()
      .mockResolvedValue({ data: { user: { id: 'account-id' } }, error: null });
    let valuesCallCount = 0;
    const from = vi.fn((table: string) => {
      if (table === 'recipe_picklist_values') {
        valuesCallCount += 1;
        const rows = valuesCallCount === 1 ? [] : [createdRow];
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                order: () => Promise.resolve({ data: rows, error: null }),
              }),
            }),
          }),
        };
      }
      return {
        select: () => ({
          eq: () => ({
            eq: () => ({
              maybeSingle: () => Promise.resolve({ data: { revision: 1 }, error: null }),
            }),
          }),
        }),
      };
    });
    createClient.mockResolvedValue({ auth: { getUser }, from, rpc });

    await expect(createOrGetRecipePicklistValue('informal_unit', '  bunch  ')).resolves.toEqual({
      value: createdRow,
      created: true,
    });
    expect(rpc).toHaveBeenCalledWith('manage_recipe_picklist', {
      p_action: 'add',
      p_category: 'informal_unit',
      p_expected_revision: 1,
      p_value_id: null,
      p_value: 'bunch',
      p_ordered_ids: [],
      p_source_ids: [],
      p_target_id: null,
      p_replacement_id: null,
      p_clear_optional: false,
    });
    expect(revalidatePath).toHaveBeenCalledWith('/settings');
  });

  it('adds a normalized Preparation value using the current category revision', async () => {
    const createdRow = {
      id: '33333333-3333-4333-8333-333333333333',
      category: 'preparation' as const,
      value: 'finely chopped',
      display_value: 'finely chopped',
      sort_order: 9,
      is_protected: false,
      opinion_color_key: null,
    };
    const rpc = vi.fn().mockResolvedValue({ data: 2, error: null });
    const getUser = vi
      .fn()
      .mockResolvedValue({ data: { user: { id: 'account-id' } }, error: null });
    let valuesCallCount = 0;
    const from = vi.fn((table: string) => {
      if (table === 'recipe_picklist_values') {
        valuesCallCount += 1;
        const rows = valuesCallCount === 1 ? [] : [createdRow];
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                order: () => Promise.resolve({ data: rows, error: null }),
              }),
            }),
          }),
        };
      }
      return {
        select: () => ({
          eq: () => ({
            eq: () => ({
              maybeSingle: () => Promise.resolve({ data: { revision: 1 }, error: null }),
            }),
          }),
        }),
      };
    });
    createClient.mockResolvedValue({ auth: { getUser }, from, rpc });

    await expect(
      createOrGetRecipePicklistValue('preparation', '  finely   chopped  '),
    ).resolves.toEqual({ value: createdRow, created: true });
    expect(rpc).toHaveBeenCalledWith('manage_recipe_picklist', {
      p_action: 'add',
      p_category: 'preparation',
      p_expected_revision: 1,
      p_value_id: null,
      p_value: 'finely chopped',
      p_ordered_ids: [],
      p_source_ids: [],
      p_target_id: null,
      p_replacement_id: null,
      p_clear_optional: false,
    });
    expect(revalidatePath).toHaveBeenCalledWith('/settings');
  });

  it('surfaces an error without claiming success when picklist creation fails', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { message: 'db error' } });
    const getUser = vi
      .fn()
      .mockResolvedValue({ data: { user: { id: 'account-id' } }, error: null });
    const from = vi.fn((table: string) => {
      if (table === 'recipe_picklist_values') {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                order: () => Promise.resolve({ data: [], error: null }),
              }),
            }),
          }),
        };
      }
      return {
        select: () => ({
          eq: () => ({
            eq: () => ({
              maybeSingle: () => Promise.resolve({ data: { revision: 1 }, error: null }),
            }),
          }),
        }),
      };
    });
    createClient.mockResolvedValue({ auth: { getUser }, from, rpc });

    await expect(createOrGetRecipePicklistValue('equipment', 'Galette')).resolves.toEqual({
      error: 'Picklist value could not be added. Try again.',
    });
  });
});
