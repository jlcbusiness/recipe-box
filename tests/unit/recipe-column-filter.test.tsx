import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RecipeColumnFilter } from '../../src/app/recipes/find/recipe-column-filter';
import type { RecipeSearchFilter } from '../../src/lib/recipes/search';

afterEach(cleanup);

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function close() {
    this.open = false;
  };
});

describe('recipe column comparison filters', () => {
  it('keeps non-tag Select all behavior when the tag result mode is All', () => {
    const { container } = render(
      <RecipeColumnFilter
        action="/recipes/find"
        baseFilters={[]}
        baseQuery=""
        columnSelections={{}}
        direction="asc"
        field="state"
        fieldLabel="State"
        options={[
          { value: 'want_to_try', label: 'Want to try' },
          { value: 'tried', label: 'Tried' },
        ]}
        sort="name"
        tagResultMode="all"
        view="details"
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Filter State' }));

    expect(container.querySelector<HTMLInputElement>('input[name="column_state"]')?.value).toBe(
      '__all__',
    );
    expect(container.querySelector('input[name="column_tags_result"]')).toBeNull();
    expect(screen.queryByRole('combobox', { name: 'Result' })).toBeNull();
  });

  it('keeps the popover open for its portaled picklist and preserves unrelated filters', () => {
    const queryFilter: RecipeSearchFilter = {
      field: 'made_count',
      operator: 'equals',
      value: 1,
    };
    const { container } = render(
      <RecipeColumnFilter
        action="/recipes/find"
        baseFilters={[queryFilter]}
        baseQuery=""
        columnSelections={{}}
        comparisonKind="number"
        direction="asc"
        field="made_count"
        fieldLabel="Made"
        options={[]}
        sort="name"
        view="details"
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Filter Made' }));
    fireEvent.click(screen.getByRole('combobox', { name: 'Made comparison' }));
    const atLeastOption = screen.getByRole('option', { name: 'At least' });
    fireEvent.pointerDown(atLeastOption, { pointerId: 1 });
    fireEvent.click(atLeastOption);
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Made value' }), {
      target: { value: '2' },
    });

    expect(screen.getByRole('button', { name: 'Filter Made' }).getAttribute('aria-expanded')).toBe(
      'true',
    );
    const filters = Array.from(
      container.querySelectorAll<HTMLInputElement>('input[name="filter"]'),
    ).map((input) => JSON.parse(input.value) as RecipeSearchFilter);
    expect(filters).toEqual([
      queryFilter,
      {
        field: 'column_made_count',
        operator: 'at_least',
        value: 2,
      },
    ]);
  });
});

describe('recipe tag column filters', () => {
  it('offers equal-width scope and Result controls and applies All selections', () => {
    const { container } = render(
      <RecipeColumnFilter
        action="/recipes/find"
        baseFilters={[]}
        baseQuery=""
        columnSelections={{}}
        direction="asc"
        field="tags"
        fieldLabel="Tags"
        options={[
          { value: 'Aardvark', label: 'Aardvark' },
          { value: 'Blueberry', label: 'Blueberry' },
          { value: 'Clementine', label: 'Clementine' },
        ]}
        selectedValues={['Aardvark', 'Blueberry']}
        sort="name"
        view="details"
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Filter Tags' }));

    expect(screen.getByRole('combobox', { name: 'Tag type scope' })).toBeTruthy();
    expect(screen.getByRole('combobox', { name: 'Result' })).toBeTruthy();
    expect(screen.getByRole('combobox', { name: 'Tag type scope' }).textContent).toContain(
      'All Tags Types',
    );
    fireEvent.click(screen.getByRole('combobox', { name: 'Result' }));
    fireEvent.click(screen.getByRole('option', { name: /^All$/ }));

    const submitted = Array.from(
      container.querySelectorAll<HTMLInputElement>(
        'form input[name="column_tags"], form input[name="column_tags_result"]',
      ),
    ).map(({ name, value }) => [name, value]);
    expect(submitted).toEqual([
      ['column_tags_result', 'all'],
      ['column_tags', 'Aardvark'],
      ['column_tags', 'Blueberry'],
    ]);
  });

  it('resolves mixed Blank and tag selections through the staged choice dialog', () => {
    const { container } = render(
      <RecipeColumnFilter
        action="/recipes/find"
        baseFilters={[]}
        baseQuery=""
        columnSelections={{}}
        direction="asc"
        field="tags"
        fieldLabel="Tags"
        options={[
          { value: '__blank__', label: 'Blank' },
          { value: 'Aardvark', label: 'Aardvark' },
        ]}
        selectedValues={['__blank__', 'Aardvark']}
        sort="name"
        view="details"
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Filter Tags' }));
    fireEvent.click(screen.getByRole('combobox', { name: 'Result' }));
    fireEvent.click(screen.getByRole('option', { name: /^All$/ }));

    expect(screen.getByRole('dialog', { name: 'Choose tags for All results' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Keep selected tags' }));

    expect((screen.getByRole('checkbox', { name: 'Blank' }) as HTMLInputElement).checked).toBe(
      false,
    );
    expect((screen.getByRole('checkbox', { name: 'Aardvark' }) as HTMLInputElement).checked).toBe(
      true,
    );
    expect((screen.getByRole('checkbox', { name: 'Blank' }) as HTMLInputElement).disabled).toBe(
      true,
    );

    const submitted = Array.from(
      container.querySelectorAll<HTMLInputElement>(
        'form input[name="column_tags"], form input[name="column_tags_result"]',
      ),
    ).map(({ name, value }) => [name, value]);
    expect(submitted).toEqual([
      ['column_tags_result', 'all'],
      ['column_tags', 'Aardvark'],
    ]);
  });
});
