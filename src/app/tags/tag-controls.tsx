'use client';

import { Check, Plus, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { useEffect, useId, useLayoutEffect, useRef, useState, useTransition } from 'react';
import type { TagOption, TagSetColorMap } from '../../lib/recipes/data';
import { getTagColorStyle, tagColorMeta } from '../../lib/recipes/tag-colors';
import {
  getTagSetLabel,
  sortTagsForDisplay,
  type TagSetType,
  tagSetOptions,
} from '../../lib/recipes/tag-types';
import { createOrGetTag, createOrGetTagInSet } from '../actions/tag-catalog';
import { getViewportBounds } from '../picklist';
import styles from './tag-controls.module.css';

function normalizeTagSearch(value: string) {
  return value.trim().replace(/\s+/g, ' ').toLocaleLowerCase();
}

function getSetButtonStyle(colorKey: keyof typeof tagColorMeta) {
  const color = tagColorMeta[colorKey];
  return {
    backgroundColor: `color-mix(in srgb, ${color.fill} 20%, transparent)`,
    borderColor: `color-mix(in srgb, ${color.border} 60%, transparent)`,
    color: color.text,
  };
}

export function TagMultiSelect({
  tags,
  tagSetColors,
  selectedIds = [],
  allowTagSets = true,
}: {
  tags: TagOption[];
  tagSetColors: TagSetColorMap;
  selectedIds?: string[];
  allowTagSets?: boolean;
}) {
  const controlId = useId();
  const listId = `${controlId}-tag-options`;
  const setOptionsId = `${controlId}-tag-set-options`;
  const [availableTags, setAvailableTags] = useState(tags);
  const [selected, setSelected] = useState(() => [...new Set(selectedIds)]);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [inputWidth, setInputWidth] = useState(96);
  const [isOpen, setIsOpen] = useState(false);
  const [openSetType, setOpenSetType] = useState<TagSetType | null>(null);
  const [setPickerQuery, setSetQuery] = useState('');
  const [activeSetIndex, setActiveSetIndex] = useState(0);
  const [setPopoverPosition, setSetPopoverPosition] = useState<{
    left: number;
    top: number;
    width: number;
    maxHeight: number;
  } | null>(null);
  const [message, setMessage] = useState('');
  const [isPending, startTransition] = useTransition();
  const setSearchRef = useRef<HTMLInputElement>(null);
  const setPopoverRef = useRef<HTMLFieldSetElement>(null);
  const setButtonsRef = useRef<HTMLDivElement>(null);
  const setTriggerRefs = useRef<Record<TagSetType, HTMLButtonElement | null>>({
    food_type: null,
    meal_type: null,
    cuisine: null,
  });
  const isSetPopoverPositioned = setPopoverPosition !== null;

  useLayoutEffect(() => {
    if (!openSetType) {
      setSetPopoverPosition(null);
      return;
    }
    const tagType = openSetType;

    function positionSetPopover() {
      const trigger = setTriggerRefs.current[tagType];
      const buttons = setButtonsRef.current;
      const popover = setPopoverRef.current;
      if (!trigger || !buttons || !popover) return;

      const bounds = trigger.getBoundingClientRect();
      const viewport = getViewportBounds();
      const dialog = trigger.closest('dialog');
      const dialogBounds = dialog?.getBoundingClientRect();
      const boundary =
        dialog && dialogBounds
          ? {
              left: dialogBounds.left + dialog.clientLeft,
              top: dialogBounds.top + dialog.clientTop,
              width: dialog.clientWidth,
              height: dialog.clientHeight,
            }
          : viewport;
      const buttonsBounds = buttons.getBoundingClientRect();
      const width = Math.min(360, boundary.width - 24);
      const idealHeight = Math.min(popover.scrollHeight, boundary.height * 0.7);
      const aboveSpace = Math.max(0, buttonsBounds.top - boundary.top - 8);
      const belowSpace = Math.max(0, boundary.top + boundary.height - buttonsBounds.bottom - 8);
      const opensAbove = aboveSpace >= idealHeight || aboveSpace >= belowSpace;
      const availableSpace = opensAbove ? aboveSpace : belowSpace;
      const maxHeight = Math.max(0, Math.min(idealHeight, availableSpace));
      const left = Math.max(
        boundary.left + 12,
        Math.min(bounds.left, boundary.left + boundary.width - width - 12),
      );

      setSetPopoverPosition({
        left: left - buttonsBounds.left,
        top: opensAbove ? -maxHeight - 4 : buttonsBounds.height + 4,
        width,
        maxHeight,
      });
    }

    const visualViewport = window.visualViewport;
    positionSetPopover();
    window.addEventListener('resize', positionSetPopover);
    window.addEventListener('scroll', positionSetPopover, true);
    visualViewport?.addEventListener('resize', positionSetPopover);
    visualViewport?.addEventListener('scroll', positionSetPopover);
    return () => {
      window.removeEventListener('resize', positionSetPopover);
      window.removeEventListener('scroll', positionSetPopover, true);
      visualViewport?.removeEventListener('resize', positionSetPopover);
      visualViewport?.removeEventListener('scroll', positionSetPopover);
    };
  }, [openSetType]);

  useLayoutEffect(() => {
    if (openSetType && isSetPopoverPositioned) setSearchRef.current?.focus();
  }, [openSetType, isSetPopoverPositioned]);

  useEffect(() => {
    if (!openSetType) return;
    const tagType = openSetType;

    function closeOnOutsidePointer(event: PointerEvent) {
      const target = event.target;
      if (
        target instanceof Node &&
        !setPopoverRef.current?.contains(target) &&
        !setTriggerRefs.current[tagType]?.contains(target)
      ) {
        setOpenSetType(null);
        setSetQuery('');
        setMessage('');
      }
    }

    document.addEventListener('pointerdown', closeOnOutsidePointer);
    return () => document.removeEventListener('pointerdown', closeOnOutsidePointer);
  }, [openSetType]);

  const selectedTags = sortTagsForDisplay(
    selected
      .map((id) => availableTags.find((tag) => tag.id === id))
      .filter((tag): tag is TagOption => Boolean(tag)),
  );
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const exactMatch = availableTags.find((tag) => tag.name.toLocaleLowerCase() === normalizedQuery);
  const selectableTags = allowTagSets
    ? availableTags
    : availableTags.filter((tag) => tag.tag_type === 'ordinary');
  const hasUnavailableSetMatch =
    !allowTagSets && exactMatch !== undefined && exactMatch.tag_type !== 'ordinary';
  const suggestions = selectableTags
    .filter(
      (tag) =>
        !selected.includes(tag.id) &&
        normalizedQuery.length > 0 &&
        tag.name.toLocaleLowerCase().includes(normalizedQuery),
    )
    .sort((left, right) => {
      const leftRank = left.name.toLocaleLowerCase().startsWith(normalizedQuery) ? 0 : 1;
      const rightRank = right.name.toLocaleLowerCase().startsWith(normalizedQuery) ? 0 : 1;
      return leftRank - rightRank || left.name.localeCompare(right.name);
    })
    .slice(0, 8);
  const canCreate =
    normalizedQuery.length > 0 &&
    !exactMatch &&
    !availableTags.some((tag) => tag.name.toLocaleLowerCase() === normalizedQuery);
  const options = [
    ...suggestions.map((tag) => ({ kind: 'tag' as const, tag })),
    ...(canCreate ? [{ kind: 'create' as const, name: query.trim() }] : []),
  ];
  const normalizedSetQuery = normalizeTagSearch(setPickerQuery);
  const setExactMatch = openSetType
    ? availableTags.find(
        (tag) =>
          tag.tag_type === openSetType && normalizeTagSearch(tag.name) === normalizedSetQuery,
      )
    : undefined;
  const setNameConflict = openSetType
    ? availableTags.find(
        (tag) =>
          tag.tag_type !== openSetType && normalizeTagSearch(tag.name) === normalizedSetQuery,
      )
    : undefined;
  const setMatches = openSetType
    ? availableTags
        .filter(
          (tag) =>
            tag.tag_type === openSetType &&
            !selected.includes(tag.id) &&
            (!normalizedSetQuery || normalizeTagSearch(tag.name).includes(normalizedSetQuery)),
        )
        .sort(
          (left, right) =>
            left.sort_order - right.sort_order ||
            left.name.localeCompare(right.name) ||
            left.id.localeCompare(right.id),
        )
    : [];
  const setPickerOptions = [
    ...setMatches.map((tag) => ({ kind: 'tag' as const, tag })),
    ...(openSetType && normalizedSetQuery.length > 0 && !setExactMatch && !setNameConflict
      ? [{ kind: 'create' as const, name: setPickerQuery.trim() }]
      : []),
  ];
  const setPickerMessage =
    openSetType && setNameConflict
      ? setNameConflict.tag_type === 'ordinary'
        ? 'That name already belongs to an ordinary tag. Choose it from Add or find a tag, or move it into this set in Settings.'
        : 'That name already belongs to another tag set. Choose it from Add or find a tag instead.'
      : openSetType && setExactMatch && selected.includes(setExactMatch.id)
        ? `${setExactMatch.name} is already selected.`
        : openSetType && setPickerQuery && setPickerOptions.length === 0
          ? `No matching ${getTagSetLabel(openSetType)} values.`
          : openSetType && !setPickerQuery && setMatches.length === 0
            ? `All ${getTagSetLabel(openSetType)} values are already selected.`
            : '';

  function selectTag(tag: TagOption) {
    setSelected((current) => (current.includes(tag.id) ? current : [...current, tag.id]));
    setQuery('');
    setIsOpen(false);
    setOpenSetType(null);
    setSetQuery('');
    setMessage('');
  }

  function closeSetPicker() {
    const tagType = openSetType;
    setOpenSetType(null);
    setSetQuery('');
    setMessage('');
    if (tagType) {
      window.requestAnimationFrame(() => setTriggerRefs.current[tagType]?.focus());
    }
  }

  function toggleSetPicker(tagType: TagSetType) {
    if (openSetType === tagType) {
      closeSetPicker();
      return;
    }
    setIsOpen(false);
    setQuery('');
    setOpenSetType(tagType);
    setSetQuery('');
    setActiveSetIndex(0);
    setMessage('');
  }

  function chooseOption(index: number) {
    const option = options[index];
    if (!option) return;
    if (option.kind === 'tag') {
      selectTag(option.tag);
      return;
    }

    setMessage('');
    startTransition(async () => {
      const result = await createOrGetTag(option.name);
      const tag = result.tag;
      if (!tag) {
        setMessage(result.error ?? 'Tag could not be added.');
        return;
      }
      setAvailableTags((current) =>
        current.some((availableTag) => availableTag.id === tag.id) ? current : [...current, tag],
      );
      selectTag(tag);
      if (result.created) setMessage(`Created ${tag.name}.`);
    });
  }

  function chooseSetOption(index: number) {
    const option = setPickerOptions[index];
    const tagType = openSetType;
    if (!option || !tagType) return;
    if (option.kind === 'tag') {
      setSelected((current) =>
        current.includes(option.tag.id) ? current : [...current, option.tag.id],
      );
      closeSetPicker();
      return;
    }

    setMessage('');
    startTransition(async () => {
      const result = await createOrGetTagInSet(option.name, tagType);
      const tag = result.tag;
      if (!tag) {
        setMessage(result.error ?? `${getTagSetLabel(tagType)} could not be updated.`);
        return;
      }
      setAvailableTags((current) =>
        current.some((availableTag) => availableTag.id === tag.id) ? current : [...current, tag],
      );
      setSelected((current) => (current.includes(tag.id) ? current : [...current, tag.id]));
      closeSetPicker();
      setMessage(`Added ${tag.name} to ${getTagSetLabel(tagType)}.`);
    });
  }

  return (
    <fieldset className={styles.multiSelect}>
      <legend>Tags</legend>
      <ul aria-label="Tags" className={styles.chips}>
        {selectedTags.map((tag) => (
          <li
            className={styles.chip}
            data-border-pattern={
              tagSetOptions.find((option) => option.type === tag.tag_type)?.borderPattern
            }
            data-tag-type={tag.tag_type}
            key={tag.id}
            style={getTagColorStyle(tag.color_key)}
          >
            <span>{tag.name}</span>
            <button
              aria-label={`Remove ${tag.name}`}
              className={styles.removeButton}
              title={`Remove ${tag.name}`}
              type="button"
              onClick={() => {
                setSelected((current) => current.filter((id) => id !== tag.id));
                setMessage('');
              }}
            >
              <X aria-hidden="true" size={14} />
            </button>
          </li>
        ))}
        {allowTagSets && (
          <li className={styles.setPickerGroup}>
            <div className={styles.setButtons} ref={setButtonsRef}>
              {tagSetOptions.map((option) => (
                <button
                  aria-controls={openSetType === option.type ? setOptionsId : undefined}
                  aria-expanded={openSetType === option.type}
                  aria-label={`Add ${option.label}`}
                  className={styles.setButton}
                  data-border-pattern={option.borderPattern}
                  data-tag-type={option.type}
                  disabled={isPending}
                  key={option.type}
                  ref={(element) => {
                    setTriggerRefs.current[option.type] = element;
                  }}
                  style={getSetButtonStyle(tagSetColors[option.type])}
                  title={`Add ${option.label}`}
                  type="button"
                  onClick={() => toggleSetPicker(option.type)}
                >
                  <Plus aria-hidden="true" size={14} />
                  <span>add {option.label.toLocaleLowerCase()}</span>
                </button>
              ))}
              {openSetType && (
                <fieldset
                  className={styles.setPopover}
                  ref={setPopoverRef}
                  style={{
                    left: setPopoverPosition?.left ?? 0,
                    top: setPopoverPosition?.top ?? 0,
                    width: setPopoverPosition?.width,
                    maxHeight: setPopoverPosition?.maxHeight,
                    visibility: setPopoverPosition ? 'visible' : 'hidden',
                  }}
                >
                  <legend className="visually-hidden">
                    {getTagSetLabel(openSetType)} tag picker
                  </legend>
                  <input
                    aria-activedescendant={
                      setPickerOptions.length > 0 ? `${setOptionsId}-${activeSetIndex}` : undefined
                    }
                    aria-autocomplete="list"
                    aria-controls={setOptionsId}
                    aria-expanded="true"
                    aria-label={`Search ${getTagSetLabel(openSetType)}`}
                    autoComplete="off"
                    className={`${styles.input} ${styles.setSearchInput}`}
                    disabled={isPending}
                    placeholder={`search ${getTagSetLabel(openSetType).toLocaleLowerCase()}`}
                    ref={setSearchRef}
                    role="combobox"
                    value={setPickerQuery}
                    onChange={(event) => {
                      setSetQuery(event.currentTarget.value);
                      setActiveSetIndex(0);
                      setMessage('');
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'ArrowDown' && setPickerOptions.length > 0) {
                        event.preventDefault();
                        setActiveSetIndex((current) => (current + 1) % setPickerOptions.length);
                      } else if (event.key === 'ArrowUp' && setPickerOptions.length > 0) {
                        event.preventDefault();
                        setActiveSetIndex(
                          (current) =>
                            (current - 1 + setPickerOptions.length) % setPickerOptions.length,
                        );
                      } else if (event.key === 'Enter' && setPickerOptions.length > 0) {
                        event.preventDefault();
                        chooseSetOption(activeSetIndex);
                      } else if (event.key === 'Escape') {
                        closeSetPicker();
                      }
                    }}
                  />
                  <div
                    aria-label={`${getTagSetLabel(openSetType)} options`}
                    className={styles.setOptions}
                    id={setOptionsId}
                    role="listbox"
                  >
                    {setPickerOptions.map((option, index) => (
                      <button
                        aria-selected={index === activeSetIndex}
                        className={`${styles.option} ${index === activeSetIndex ? styles.optionActive : ''}`}
                        data-border-pattern={
                          option.kind === 'tag'
                            ? tagSetOptions.find((set) => set.type === option.tag.tag_type)
                                ?.borderPattern
                            : undefined
                        }
                        id={`${setOptionsId}-${index}`}
                        key={option.kind === 'tag' ? option.tag.id : `create-${option.name}`}
                        role="option"
                        type="button"
                        onPointerDown={(event) => event.preventDefault()}
                        onClick={() => chooseSetOption(index)}
                      >
                        {option.kind === 'tag' ? (
                          <>
                            <span
                              className={styles.optionSwatch}
                              data-border-pattern={
                                tagSetOptions.find((set) => set.type === option.tag.tag_type)
                                  ?.borderPattern
                              }
                              style={getTagColorStyle(option.tag.color_key)}
                            />
                            <span>{option.tag.name}</span>
                            {index === activeSetIndex && <Check aria-hidden="true" size={16} />}
                          </>
                        ) : (
                          <>
                            <Plus aria-hidden="true" size={16} />
                            <span>
                              Add “{option.name}” to {getTagSetLabel(openSetType)}
                            </span>
                          </>
                        )}
                      </button>
                    ))}
                  </div>
                  {setPickerMessage && (
                    <p className={styles.empty} role="status">
                      {setPickerMessage}
                    </p>
                  )}
                </fieldset>
              )}
            </div>
          </li>
        )}
        <li className={styles.pickerItem}>
          <div className={styles.picker}>
            <input
              aria-activedescendant={
                isOpen && options.length > 0 ? `${listId}-${activeIndex}` : undefined
              }
              aria-autocomplete="list"
              aria-controls={listId}
              aria-expanded={isOpen && options.length > 0}
              aria-label="Add or find a tag"
              autoComplete="off"
              className={styles.input}
              disabled={isPending}
              placeholder="add tag"
              role="combobox"
              style={{ width: `${inputWidth}px` }}
              value={query}
              onChange={(event) => {
                const input = event.currentTarget;
                setQuery(input.value);
                const context = document.createElement('canvas').getContext('2d');
                if (context) {
                  context.font = getComputedStyle(input).font;
                  setInputWidth(
                    Math.max(96, Math.ceil(context.measureText(input.value).width + 12)),
                  );
                }
                setActiveIndex(0);
                setIsOpen(true);
                setMessage('');
              }}
              onFocus={() => {
                setOpenSetType(null);
                setSetQuery('');
                setIsOpen(true);
              }}
              onKeyDown={(event) => {
                if (event.key === 'ArrowDown' && options.length > 0) {
                  event.preventDefault();
                  setActiveIndex((current) => (current + 1) % options.length);
                } else if (event.key === 'ArrowUp' && options.length > 0) {
                  event.preventDefault();
                  setActiveIndex((current) => (current - 1 + options.length) % options.length);
                } else if (event.key === 'Enter' && isOpen && options.length > 0) {
                  event.preventDefault();
                  chooseOption(activeIndex);
                } else if (event.key === 'Escape') {
                  setIsOpen(false);
                  setQuery('');
                  setMessage('');
                }
              }}
            />
            {isOpen && options.length > 0 && (
              <div className={styles.options} id={listId} role="listbox">
                {options.map((option, index) => (
                  <button
                    aria-selected={index === activeIndex}
                    className={`${styles.option} ${index === activeIndex ? styles.optionActive : ''}`}
                    id={`${listId}-${index}`}
                    key={option.kind === 'tag' ? option.tag.id : `create-${option.name}`}
                    role="option"
                    type="button"
                    onPointerDown={(event) => event.preventDefault()}
                    onClick={() => chooseOption(index)}
                  >
                    {option.kind === 'tag' ? (
                      <>
                        <span
                          className={styles.optionSwatch}
                          data-border-pattern={
                            tagSetOptions.find((set) => set.type === option.tag.tag_type)
                              ?.borderPattern
                          }
                          style={getTagColorStyle(option.tag.color_key)}
                        />
                        <span>{option.tag.name}</span>
                        {index === activeIndex && <Check aria-hidden="true" size={16} />}
                      </>
                    ) : (
                      <>
                        <Plus aria-hidden="true" size={16} />
                        <span>Create tag “{option.name}”</span>
                      </>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
        </li>
      </ul>
      {selected.map((id) => (
        <input key={id} name="tag_ids" type="hidden" value={id} />
      ))}
      {(message || (exactMatch && selected.includes(exactMatch.id))) && (
        <p className={styles.status} role="status">
          {message || `${exactMatch?.name} is already selected.`}
        </p>
      )}
      {isOpen && normalizedQuery && options.length === 0 && (
        <p className={styles.empty} role={hasUnavailableSetMatch ? 'status' : undefined}>
          {hasUnavailableSetMatch
            ? 'Only ordinary tags can be assigned to publications.'
            : 'No matching tags.'}
        </p>
      )}
    </fieldset>
  );
}

export function TagChips({
  tags,
  trailingActions,
}: {
  tags: TagOption[];
  trailingActions?: ReactNode;
}) {
  if (tags.length === 0 && !trailingActions) return null;

  return (
    <ul
      aria-label="Tags"
      className={`${styles.chips} ${trailingActions ? styles.chipsWithActions : ''}`}
    >
      {sortTagsForDisplay(tags).map((tag) => (
        <li
          className={`${styles.chip} ${styles.displayChip}`}
          data-border-pattern={
            tagSetOptions.find((option) => option.type === tag.tag_type)?.borderPattern
          }
          data-tag-type={tag.tag_type}
          key={tag.id}
          style={getTagColorStyle(tag.color_key)}
        >
          {tag.name}
        </li>
      ))}
      {trailingActions && <li className={styles.trailingActions}>{trailingActions}</li>}
    </ul>
  );
}
