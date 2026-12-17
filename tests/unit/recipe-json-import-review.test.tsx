import { beforeEach, describe, expect, it, vi } from 'vitest';

const { createClient, createAdminClient, readStoredRecipeJson, createPortableRecipeJsonData } =
  vi.hoisted(() => ({
    createClient: vi.fn(),
    createAdminClient: vi.fn(),
    readStoredRecipeJson: vi.fn(),
    createPortableRecipeJsonData: vi.fn(),
  }));

vi.mock('../../src/lib/supabase/server', () => ({ createClient }));
vi.mock('../../src/lib/supabase/admin', () => ({ createAdminClient }));
vi.mock('../../src/lib/recipe-json/server', () => ({
  readStoredRecipeJson,
  RecipeJsonUploadError: class RecipeJsonUploadError extends Error {
    status: number;
    constructor(message: string, status = 422) {
      super(message);
      this.status = status;
    }
  },
}));
vi.mock('../../src/lib/recipe-json/portable-data', () => ({ createPortableRecipeJsonData }));

import { POST as commitJson } from '../../src/app/api/imports/json/commit/route';
import { POST as previewJson } from '../../src/app/api/imports/json/preview/route';
import { exportTableNames, type PortableData } from '../../src/lib/exports/rules';

const accountId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const recipeId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const targetPublicationId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const existingTagId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const path = `${accountId}/imports/eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee.json`;

function emptyRecords() {
  return Object.fromEntries(
    exportTableNames.map((table) => [table, []]),
  ) as unknown as PortableData['records'];
}

function incomingData(): PortableData {
  return {
    format: 'recipe-box-data',
    schema_version: 2,
    scope: { type: 'recipe', id: recipeId },
    account_preferences: {},
    records: {
      ...emptyRecords(),
      recipes: [{ id: recipeId, publication_id: null, name: 'Lemon cake' }],
      tags: [
        { id: 'ffffffff-ffff-4fff-8fff-ffffffffffff', name: 'Breakfast', tag_type: 'food_type' },
      ],
      recipe_tags: [
        {
          recipe_id: recipeId,
          tag_id: 'ffffffff-ffff-4fff-8fff-ffffffffffff',
        },
      ],
    },
  };
}

function snapshot({ catalog = 4, assignments = 9, withTypedTag = false } = {}) {
  return {
    tag_revisions: { catalog, assignments },
    accountPreferences: {},
    records: {
      ...emptyRecords(),
      publications: [
        {
          id: targetPublicationId,
          publication_type: 'book',
          name: 'Baking Annual',
          trashed_at: null,
        },
      ],
      ...(withTypedTag
        ? {
            tags: [{ id: existingTagId, name: 'Breakfast', tag_type: 'ordinary' }],
            recipe_tags: [
              { recipe_id: '12121212-1212-4121-8121-121212121212', tag_id: existingTagId },
            ],
          }
        : {}),
    },
  };
}

function request(url: string, body: unknown) {
  return new Request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('Recipe JSON import review', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    createClient.mockResolvedValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({
          data: { user: { id: accountId } },
          error: null,
        }),
      },
    });
    readStoredRecipeJson.mockResolvedValue({ tags: [] });
    createPortableRecipeJsonData.mockReturnValue(incomingData());
  });

  it('returns typed-tag impact and revision tokens from the current snapshot', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: snapshot({ withTypedTag: true }), error: null });
    createAdminClient.mockReturnValue({ rpc });

    const response = await previewJson(
      request('http://localhost/api/imports/json/preview', {
        path,
        targetPublicationId,
        choices: {},
      }),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.tagRevisions).toEqual({ catalog: 4, assignments: 9 });
    expect(body.tagReviewReady).toBe(true);
    expect(body.tagTypeChanges).toEqual([
      {
        tagId: existingTagId,
        tagName: 'Breakfast',
        previousType: 'ordinary',
        nextType: 'food_type',
        recipeAssignmentCount: 1,
        publicationAssignmentCount: 0,
      },
    ]);
  });

  it('rejects a stale JSON review before calling the import commit RPC', async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: snapshot({ catalog: 5, assignments: 9 }),
      error: null,
    });
    createAdminClient.mockReturnValue({ rpc });

    const response = await commitJson(
      request('http://localhost/api/imports/json/commit', {
        path,
        targetPublicationId,
        choices: {},
        rootVersions: [],
        tagRevisions: { catalog: 4, assignments: 9 },
        tagTypeChanges: [],
      }),
    );

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({
      error: 'Tag values or assignments changed. Preview the JSON file again.',
    });
    expect(rpc).toHaveBeenCalledTimes(1);
  });
});
