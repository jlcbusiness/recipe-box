import { Pencil } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { CSSProperties } from 'react';
import type { MediaAssetDisplay } from '../../../lib/media/data';
import { getRecipePhotos } from '../../../lib/media/data';
import { formatRecipeByline, resolveRecipeAuthor } from '../../../lib/recipes/author-rules';
import type { RecipeIngredient } from '../../../lib/recipes/data';
import {
  getPublications,
  getRecipe,
  getRecipePicklists,
  recipeStateLabels,
} from '../../../lib/recipes/data';
import {
  defaultInstructionEmphasis,
  getInstructionEmphasisColor,
  isInstructionEmphasisColor,
} from '../../../lib/recipes/instruction-emphasis';
import {
  getSafeInstructionHref,
  type InstructionInlineToken,
  parseInstructionMarkdown,
  type TemperatureSystem,
} from '../../../lib/recipes/instruction-markdown';
import {
  formatGroupedInteger,
  isMeasurementSystemPreference,
  type MeasurementSystemPreference,
} from '../../../lib/recipes/measurement-rules';
import { calculateRecipeNutrition } from '../../../lib/recipes/nutrition-rules';
import { formatRecipeDuration } from '../../../lib/recipes/recipe-rules';
import { createClient } from '../../../lib/supabase/server';
import { ExportAction } from '../../export-action';
import { ImageViewer } from '../../media/image-viewer';
import { RecipePhotoGallery } from '../../media/media-display';
import { OfflineSnapshotCapture } from '../../offline-snapshot-capture';
import { PrivateBreadcrumbs } from '../../private-breadcrumbs';
import { RecipeActionFeedbackProvider } from '../../recipe-action-feedback';
import { TagChips } from '../../tags/tag-controls';
import { InstructionList } from '../instruction-list';
import { PrepAheadCallout, PrepAheadTitleIndicator } from '../prep-ahead-callout';
import { RecipeDetailHeadingLayout } from '../recipe-detail-heading-layout';
import { RecipeDuplicateAction } from '../recipe-duplicate-action';
import { RecipeMadeAction } from '../recipe-made-action';
import { RecipeMarkerActions } from '../recipe-marker-actions';
import { RecipeOutputActions } from '../recipe-output-actions';
import { RecipeRatingAction } from '../recipe-rating-action';
import {
  RecipeInstructionMention,
  RecipeMakesValue,
  RecipeNutritionSection,
  RecipeReader,
  RecipeReaderProvider,
  RecipeServesControl,
} from '../recipe-reader';
import { RecipeShareActions } from '../recipe-share-actions';
import { RecipeSummaryLayout } from '../recipe-summary-layout';

type RecipeDetailPageProps = {
  params: Promise<{ id: string }>;
};

export async function generateMetadata({ params }: RecipeDetailPageProps) {
  const { id } = await params;
  const supabase = await createClient();
  const recipe = await getRecipe(supabase, id);
  return {
    title: recipe ? recipe.name : 'Recipe not found',
  };
}

function renderMarkdown(value: string) {
  const occurrences = new Map<string, number>();
  return value.split(/(\*\*[^*]+\*\*)/g).map((part) => {
    if (!part.startsWith('**') || !part.endsWith('**')) {
      return part;
    }

    const occurrence = occurrences.get(part) ?? 0;
    occurrences.set(part, occurrence + 1);
    return <strong key={`${part}-${occurrence}`}>{part.slice(2, -2)}</strong>;
  });
}

function renderInstructionMarkdown(
  value: string,
  ingredients: readonly RecipeIngredient[],
  unitSystems: {
    volume: MeasurementSystemPreference;
    weight: MeasurementSystemPreference;
  },
  temperatureSystem: TemperatureSystem,
  emphasisColors: {
    ingredient: string | undefined;
    temperature: string | undefined;
    duration: string | undefined;
  },
  photos: readonly MediaAssetDisplay[],
) {
  const ingredientsById = new Map(ingredients.map((ingredient) => [ingredient.id, ingredient]));
  const photosById = new Map(photos.map((photo) => [photo.id, photo]));
  const headingTags = [null, 'h1', 'h2', 'h3', 'h4', 'h5', 'h6'] as const;
  const renderInline = (tokens: InstructionInlineToken[], prefix: string) => {
    let precedingText = '';
    const photoOccurrences = new Map<string, number>();
    return tokens.flatMap((token, index) => {
      const key = `${prefix}-${index}`;
      switch (token.type) {
        case 'photo': {
          const photo = photosById.get(token.id);
          const occurrence = photoOccurrences.get(token.id) ?? 0;
          photoOccurrences.set(token.id, occurrence + 1);
          return photo
            ? [
                ...(token.lineBreakBefore ? [<br key={`${key}-photo-break`} />] : []),
                <ImageViewer
                  alt=""
                  buttonLabel="View instruction photo full size"
                  crop={photo.crop}
                  displayHeight={photo.display_height}
                  displayWidth={photo.display_width}
                  key={`${prefix}-photo-${token.id}-${occurrence}`}
                  height={photo.height}
                  minimumTextWidth={240}
                  src={photo.full_url}
                  triggerClassName={[
                    'recipe-instruction-photo',
                    token.alignment === 'left' ? 'is-left' : '',
                    token.alignment === 'center' ? 'is-center' : '',
                    token.stepOnly ? 'is-step-only' : '',
                    token.noWrap ? 'is-nowrap' : '',
                    token.topSpace ? 'is-topspace' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  triggerStyle={{ width: token.width ?? 200 }}
                  width={photo.width}
                />,
              ]
            : [];
        }
        case 'text': {
          precedingText += token.value;
          return token.value;
        }
        case 'strong':
          precedingText += token.value;
          return <strong key={key}>{token.value}</strong>;
        case 'emphasis':
          precedingText += token.value;
          return <em key={key}>{token.value}</em>;
        case 'strike':
          precedingText += token.value;
          return <del key={key}>{token.value}</del>;
        case 'code':
          precedingText += token.value;
          return <code key={key}>{token.value}</code>;
        case 'duration':
          precedingText += token.value;
          return (
            <span
              className={`recipe-instruction-duration${emphasisColors.duration ? '' : ' is-unemphasized'}`}
              key={key}
            >
              <span
                style={
                  {
                    '--instruction-emphasis-color': emphasisColors.duration ?? 'inherit',
                  } as CSSProperties
                }
              >
                {token.value}
              </span>
            </span>
          );
        case 'temperature':
          precedingText += token.value;
          return (
            <span
              className={`recipe-instruction-temperature${emphasisColors.temperature ? '' : ' is-unemphasized'}`}
              key={key}
            >
              <span
                style={
                  {
                    '--instruction-emphasis-color': emphasisColors.temperature ?? 'inherit',
                  } as CSSProperties
                }
              >
                {token.value}
              </span>
            </span>
          );
        case 'link': {
          precedingText += token.label;
          const href = getSafeInstructionHref(token.url);
          return href ? (
            <a className="recipe-instruction-link" href={href} key={key}>
              {token.label}
            </a>
          ) : (
            token.label
          );
        }
        case 'mention': {
          const ingredient = ingredientsById.get(token.id);
          if (!ingredient) {
            throw new Error(
              'Instruction mentions must reference an ingredient row in this recipe.',
            );
          }
          const startsSentence = !precedingText || /[.!?]["')\]]*\s*$/u.test(precedingText);
          const displayName = startsSentence
            ? ingredient.ingredient_name
            : ingredient.ingredient_name.toLocaleLowerCase();
          precedingText += displayName;
          return (
            <RecipeInstructionMention
              displayName={displayName}
              ingredient={ingredient}
              key={key}
              portionOrdinal={token.portionOrdinal}
              unitSystems={unitSystems}
              emphasisColor={emphasisColors.ingredient}
              emphasisEnabled={emphasisColors.ingredient !== undefined}
            />
          );
        }
        default: {
          const exhaustiveToken: never = token;
          return exhaustiveToken;
        }
      }
    });
  };

  return parseInstructionMarkdown(value, temperatureSystem).map((block, index) => {
    const key = `block-${index}`;
    if (block.type === 'heading') {
      const Heading = headingTags[block.level] ?? 'p';
      return (
        <Heading
          className={
            block.content.some((token) => token.type === 'photo')
              ? 'recipe-instruction-with-photo'
              : undefined
          }
          key={key}
        >
          {renderInline(block.content, key)}
        </Heading>
      );
    }
    if (block.type === 'list') {
      return <InstructionList key={key} list={block} prefix={key} renderInline={renderInline} />;
    }
    return (
      <p
        className={
          block.content.some((token) => token.type === 'photo')
            ? 'recipe-instruction-with-photo'
            : undefined
        }
        key={key}
      >
        {renderInline(block.content, key)}
      </p>
    );
  });
}

export default async function RecipeDetailPage({ params }: RecipeDetailPageProps) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: authData } = await supabase.auth.getUser();
  const [recipe, picklists, photos, publications] = await Promise.all([
    getRecipe(supabase, id),
    getRecipePicklists(supabase),
    getRecipePhotos(supabase, id),
    authData.user ? getPublications(supabase) : Promise.resolve([]),
  ]);
  let volumeSystem: MeasurementSystemPreference = 'us_customary';
  let weightSystem: MeasurementSystemPreference = 'us_customary';
  let temperatureSystem: TemperatureSystem = 'fahrenheit';
  let ingredientPresentation: 'standard' | 'ingredient_first' = 'standard';
  let privatePrintUsesColors = true;
  let includeInstructionPhotosInPrivatePrint = true;
  let repeatIngredientsInPrivatePrint = true;
  let includePrivateDetailsInPrivatePrint = false;
  let publicUsername: string | null = null;
  let emphasisColors = {
    ingredient: getInstructionEmphasisColor(defaultInstructionEmphasis.ingredient),
    temperature: getInstructionEmphasisColor(defaultInstructionEmphasis.temperature),
    duration: getInstructionEmphasisColor(defaultInstructionEmphasis.duration),
  };
  if (authData.user) {
    const { data: account } = await supabase
      .from('accounts')
      .select(
        'volume_system, weight_system, temperature_system, ingredient_presentation, ingredient_color, temperature_color, duration_color, private_print_uses_colors, include_instruction_photos_in_private_print, repeat_ingredients_in_private_print, include_private_details_in_private_print, public_username',
      )
      .eq('id', authData.user.id)
      .maybeSingle();
    publicUsername = account?.public_username ?? null;
    volumeSystem = isMeasurementSystemPreference(account?.volume_system)
      ? account.volume_system
      : 'us_customary';
    weightSystem = isMeasurementSystemPreference(account?.weight_system)
      ? account.weight_system
      : 'us_customary';
    temperatureSystem = account?.temperature_system === 'celsius' ? 'celsius' : 'fahrenheit';
    ingredientPresentation =
      account?.ingredient_presentation === 'ingredient_first' ? 'ingredient_first' : 'standard';
    emphasisColors = {
      ingredient: getInstructionEmphasisColor(
        isInstructionEmphasisColor(account?.ingredient_color)
          ? account.ingredient_color
          : defaultInstructionEmphasis.ingredient,
      ),
      temperature: getInstructionEmphasisColor(
        isInstructionEmphasisColor(account?.temperature_color)
          ? account.temperature_color
          : defaultInstructionEmphasis.temperature,
      ),
      duration: getInstructionEmphasisColor(
        isInstructionEmphasisColor(account?.duration_color)
          ? account.duration_color
          : defaultInstructionEmphasis.duration,
      ),
    };
    privatePrintUsesColors = account?.private_print_uses_colors !== false;
    includeInstructionPhotosInPrivatePrint =
      account?.include_instruction_photos_in_private_print !== false;
    repeatIngredientsInPrivatePrint = account?.repeat_ingredients_in_private_print !== false;
    includePrivateDetailsInPrivatePrint =
      account?.include_private_details_in_private_print === true;
  }
  if (!recipe) {
    notFound();
  }
  const nutritionPerServing = calculateRecipeNutrition(
    recipe.ingredients.map((ingredient) => ({
      measurements: ingredient.measurements.map((measurement) => ({
        type: measurement.measurement_type,
        amount: measurement.amount_min,
        maximum: measurement.amount_max,
        unitCode: measurement.unit_code,
        picklistValueId: measurement.picklist_value_id,
        picklistValue: measurement.picklist_value,
      })),
      profile: ingredient.nutrition_profile ?? null,
      servingSizeOverride: ingredient.nutrition_serving_size_override ?? null,
      nutrientOverrides: ingredient.nutrition_overrides ?? {},
      density: ingredient.density ?? null,
      equivalent: ingredient.nutrition_equivalent ?? null,
    })),
    recipe.serves,
    recipe.nutrition_overrides,
  ).perServing;
  const hasNutritionPerServing = nutritionPerServing?.calories !== undefined;
  const hasSupportingContent = Boolean(
    recipe.notes_markdown ||
      recipe.used_in.length > 0 ||
      recipe.pairings.length > 0 ||
      recipe.incoming_pairings.length > 0 ||
      recipe.references.length > 0,
  );
  const renderReferencesSection = (layout: 'desktop' | 'mobile' | 'single') => {
    if (recipe.references.length === 0) return null;
    const responsiveClass = layout === 'single' ? '' : ` recipe-detail-references-${layout}`;
    const titleId = layout === 'mobile' ? 'references-mobile-title' : 'references-title';
    return (
      <section
        className={`recipe-detail-section${responsiveClass}`}
        aria-labelledby={titleId}
        data-private-output-only
      >
        <h2 id={titleId}>References</h2>
        <ul className="recipe-relationship-list">
          {recipe.references.map((reference) => (
            <li key={reference.id}>
              {reference.reference_type === 'external_url' && reference.url ? (
                <a href={reference.url}>{reference.display_text}</a>
              ) : reference.reference_type === 'recipe' &&
                reference.linked_recipe_id &&
                reference.linked_recipe_is_active ? (
                <Link href={`/recipes/${reference.linked_recipe_id}`}>
                  {reference.display_text}
                </Link>
              ) : (
                reference.display_text
              )}
              {reference.is_protected_source && (
                <>
                  {' '}
                  <span className="recipe-reference-locked-label">(protected source)</span>
                </>
              )}
            </li>
          ))}
        </ul>
      </section>
    );
  };

  const valueFor = (valueId: string | null) =>
    picklists.find((value) => value.id === valueId)?.value;
  const assignedEquipment = (ids: string[]) =>
    ids
      .map(
        (valueId) =>
          picklists.find((value) => value.id === valueId && value.category === 'equipment')?.value,
      )
      .filter((value): value is string => Boolean(value))
      .map((value) => value.toLocaleLowerCase());
  const response =
    recipe.state === 'want_to_try'
      ? ['Enthusiasm', valueFor(recipe.enthusiasm_id)]
      : recipe.state === 'tried'
        ? ['Verdict', valueFor(recipe.verdict_id)]
        : recipe.state === 'will_not_try'
          ? ['Reason', recipe.reason]
          : null;
  const sections = [
    ['State', recipeStateLabels[recipe.state]],
    ...(response ? [response] : []),
    ['Occasion Details', recipe.occasion_details],
    ['Serves', recipe.serves === null ? null : formatGroupedInteger(recipe.serves)],
    [
      'Makes',
      recipe.makes_quantity === null || recipe.makes_thing === null
        ? null
        : `${recipe.makes_quantity} ${recipe.makes_thing}`,
    ],
    ['Equipment', assignedEquipment(recipe.equipment_ids).join(', ')],
  ].filter(([, value]) => Boolean(value));
  const times = [
    ...(recipe.total_time_minutes > 0
      ? [{ id: 'total-time', label: 'Total time', value: recipe.total_time_minutes, isTotal: true }]
      : []),
    ...recipe.time_entries
      .filter((entry) => entry.minutes > 0)
      .map((entry) => ({
        id: entry.id,
        label: entry.time_type,
        value: entry.minutes,
        isTotal: false,
      })),
  ];
  const unitSystems = { volume: volumeSystem, weight: weightSystem };
  const instructions = (recipe.prep_ahead_markdown.trim() || recipe.steps.length > 0) && (
    <section
      aria-labelledby="instructions-title"
      className="recipe-detail-section"
      key="recipe-instructions"
    >
      <h2 id="instructions-title">Instructions</h2>
      <PrepAheadCallout
        markdown={recipe.prep_ahead_markdown}
        ingredients={recipe.ingredients}
        unitSystems={unitSystems}
        emphasisColors={emphasisColors}
      />
      <ol className="recipe-instruction-list">
        {recipe.steps.map((step) => (
          <li key={step.id}>
            {renderInstructionMarkdown(
              step.content_markdown,
              recipe.ingredients,
              unitSystems,
              temperatureSystem,
              emphasisColors,
              photos,
            )}
          </li>
        ))}
      </ol>
    </section>
  );

  return (
    <main
      className={`recipes-main${recipe.publication?.publication_type === 'collection' ? ' recipe-tin-recipe-theme' : ''}${privatePrintUsesColors ? '' : ' no-print-emphasis-colors'}${includeInstructionPhotosInPrivatePrint ? '' : ' no-instruction-photos'}`}
      data-publication-theme={
        recipe.publication?.publication_type === 'collection'
          ? undefined
          : recipe.publication?.publication_type
      }
      aria-labelledby="page-title"
    >
      <OfflineSnapshotCapture recipeId={recipe.id} />
      <RecipeReaderProvider serves={recipe.serves}>
        <RecipeSummaryLayout hasPhotos={photos.length > 0}>
          <RecipeDetailHeadingLayout>
            <PrivateBreadcrumbs
              parents={
                recipe.publication
                  ? [
                      { label: 'Library', href: '/publications' },
                      {
                        label: recipe.publication.name,
                        href: `/publications/${recipe.publication.id}`,
                        publicationType: recipe.publication.publication_type,
                      },
                    ]
                  : []
              }
            />
            <div className="recipe-detail-title">
              <div className="recipe-detail-title-row">
                <h1 id="page-title">{recipe.name}</h1>
                <PrepAheadTitleIndicator markdown={recipe.prep_ahead_markdown} />
              </div>
            </div>
            <div className="recipe-detail-title-supporting">
              <p className="recipe-detail-author">
                {formatRecipeByline(
                  resolveRecipeAuthor(recipe.author_override, recipe.publication),
                )}
              </p>
              {recipe.publication &&
                recipe.publication.publication_type !== 'collection' &&
                (recipe.publication_page || recipe.recipe_url) && (
                  <p className="recipe-attribution">
                    {recipe.publication_page
                      ? `${recipe.publication.publication_type === 'book' ? `p. ${recipe.publication_page}` : recipe.publication_page}`
                      : ''}
                    {recipe.recipe_url && (
                      <a className="recipe-source-link" href={recipe.recipe_url}>
                        <span className="recipe-source-url-full">{recipe.recipe_url}</span>
                        <span className="recipe-source-url-mobile">View online</span>
                      </a>
                    )}
                  </p>
                )}
            </div>
            {recipe.tags.length > 0 && (
              <div className="recipe-detail-tags-row">
                <TagChips tags={recipe.tags} />
              </div>
            )}
            <div className="recipe-detail-heading-actions recipe-screen-only">
              <RecipeActionFeedbackProvider>
                <RecipeMarkerActions
                  starred={recipe.is_starred}
                  hearted={recipe.is_hearted}
                  recipeId={recipe.id}
                  version={recipe.version}
                />
                {recipe.state === 'tried' && (
                  <RecipeRatingAction
                    recipeId={recipe.id}
                    score={recipe.score}
                    version={recipe.version}
                  />
                )}
                <RecipeMadeAction
                  lastMadeAt={recipe.last_made_at}
                  madeCount={recipe.made_count}
                  reason={recipe.reason}
                  recipeId={recipe.id}
                  state={recipe.state}
                  version={recipe.version}
                />
                <RecipeShareActions
                  isPrivate={recipe.is_private}
                  publicId={recipe.public_id}
                  recipeId={recipe.id}
                  recipeName={recipe.name}
                  publicUsername={publicUsername}
                  version={recipe.version}
                />
                <RecipeOutputActions
                  defaultSettings={{
                    repeatIngredients: repeatIngredientsInPrivatePrint,
                    includeInstructionPhotos: includeInstructionPhotosInPrivatePrint,
                    useEmphasisColors: privatePrintUsesColors,
                    includePrivateDetails: includePrivateDetailsInPrivatePrint,
                  }}
                  exportAction={
                    <ExportAction
                      ariaLabel="Export recipe"
                      buttonLabel="Export recipe"
                      buttonClassName="recipe-secondary-button recipe-detail-action recipe-icon-action recipe-detail-export-trigger"
                      className="recipe-detail-export-action"
                      scope={{ type: 'recipe', id: recipe.id }}
                    />
                  }
                  isPublic={false}
                />
                <RecipeDuplicateAction
                  recipeId={recipe.id}
                  recipeName={recipe.name}
                  sourcePublicationId={recipe.publication?.id ?? null}
                  publications={publications}
                />
                <Link
                  aria-label="Edit"
                  className="recipe-primary-link recipe-edit-link recipe-detail-action recipe-icon-action"
                  href={`/recipes/${recipe.id}/edit`}
                  title="Edit recipe"
                >
                  <Pencil aria-hidden="true" size={16} strokeWidth={2} />
                </Link>
              </RecipeActionFeedbackProvider>
            </div>
          </RecipeDetailHeadingLayout>
          <RecipePhotoGallery photos={photos} />
          <section
            aria-labelledby="metadata-title"
            className="recipe-detail-section recipe-print-metadata"
          >
            <h2 id="metadata-title">Recipe details</h2>
            {sections.length > 0 && (
              <dl className="recipe-metadata">
                {sections.map(([label, value]) => {
                  const isPrivateEvaluationField = [
                    'State',
                    'Enthusiasm',
                    'Verdict',
                    'Reason',
                    'Occasion Details',
                  ].includes(label ?? '');
                  const remainsVisibleForWillNotTry =
                    recipe.state === 'will_not_try' && (label === 'State' || label === 'Reason');

                  return (
                    <div
                      className={
                        isPrivateEvaluationField && !remainsVisibleForWillNotTry
                          ? 'recipe-detail-private-field-hidden'
                          : undefined
                      }
                      data-private-output-only={isPrivateEvaluationField ? '' : undefined}
                      key={label}
                    >
                      <dt>{label}</dt>
                      {label === 'Serves' && recipe.serves !== null ? (
                        <RecipeServesControl serves={recipe.serves} />
                      ) : label === 'Makes' &&
                        recipe.makes_quantity !== null &&
                        recipe.makes_thing !== null ? (
                        <RecipeMakesValue
                          makesQuantity={recipe.makes_quantity}
                          makesThing={recipe.makes_thing}
                        />
                      ) : (
                        <dd>{value}</dd>
                      )}
                    </div>
                  );
                })}
              </dl>
            )}
            {recipe.score !== null && (
              <dl className="recipe-metadata recipe-detail-rating-print" data-private-output-only>
                <div>
                  <dt>Rating</dt>
                  <dd>
                    <span
                      className={`recipe-detail-score${recipe.score < 0 ? ' recipe-score-negative' : ''}`}
                    >
                      {recipe.score}
                    </span>
                  </dd>
                </div>
              </dl>
            )}
            {times.length > 0 && (
              <div className="recipe-detail-times recipe-print-metadata-times">
                <h3 className="recipe-detail-times-title">Time Breakdown</h3>
                <dl className="recipe-metadata recipe-time-list">
                  {times.map(({ id, label, value, isTotal }) => (
                    <div className={isTotal ? 'recipe-total-time' : undefined} key={id}>
                      <dt>{label}</dt>
                      <dd>{formatRecipeDuration(value)}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}
          </section>
        </RecipeSummaryLayout>
        {recipe.ingredients.length > 0 && (
          <RecipeReader
            defaultPresentation={ingredientPresentation}
            ingredients={recipe.ingredients}
            ingredientSets={recipe.ingredient_sets}
            instructions={instructions}
            recipeId={recipe.id}
            serves={recipe.serves}
            steps={recipe.steps}
            volumeSystem={volumeSystem}
            weightSystem={weightSystem}
          />
        )}
        {recipe.ingredients.length === 0 && instructions}
        {(hasSupportingContent || hasNutritionPerServing) && (
          <div
            className={`recipe-notes-nutrition${hasNutritionPerServing ? ' has-nutrition' : ''}${hasSupportingContent ? ' has-supporting-content' : ''}`}
          >
            {hasSupportingContent && (
              <div className="recipe-detail-supporting-content">
                {recipe.notes_markdown && (
                  <section
                    className="recipe-detail-section"
                    aria-labelledby="notes-title"
                    data-private-output-only
                  >
                    <h2 id="notes-title">Notes</h2>
                    <p className="recipe-notes">{renderMarkdown(recipe.notes_markdown)}</p>
                  </section>
                )}
                {recipe.used_in.length > 0 && (
                  <section
                    className="recipe-detail-section"
                    aria-labelledby="used-in-title"
                    data-private-output-only
                  >
                    <h2 id="used-in-title">Used in</h2>
                    <ul className="recipe-relationship-list">
                      {recipe.used_in.map((source) => (
                        <li key={source.recipe_id}>
                          {source.is_active ? (
                            <Link href={`/recipes/${source.recipe_id}`}>{source.recipe_name}</Link>
                          ) : (
                            source.recipe_name
                          )}
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
                {(recipe.pairings.length > 0 || recipe.incoming_pairings.length > 0) && (
                  <section
                    className="recipe-detail-section"
                    aria-labelledby="pairs-with-title"
                    data-private-output-only
                  >
                    <h2 id="pairs-with-title">Pairs With</h2>
                    {recipe.pairings.length > 0 && (
                      <ul className="recipe-relationship-list">
                        {recipe.pairings.map((pairing) => (
                          <li key={pairing.id}>
                            {pairing.linked_recipe_id && pairing.linked_recipe_is_active ? (
                              <Link href={`/recipes/${pairing.linked_recipe_id}`}>
                                {pairing.display_text}
                              </Link>
                            ) : (
                              pairing.display_text
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                    {recipe.incoming_pairings.length > 0 && (
                      <div className="recipe-incoming-pairings">
                        <h3>Paired with this recipe</h3>
                        <ul className="recipe-relationship-list">
                          {recipe.incoming_pairings.map((pairing) => (
                            <li key={pairing.source_recipe_id}>
                              {pairing.source_recipe_is_active ? (
                                <Link href={`/recipes/${pairing.source_recipe_id}`}>
                                  {pairing.source_recipe_name}
                                </Link>
                              ) : (
                                pairing.source_recipe_name
                              )}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </section>
                )}
                {renderReferencesSection(hasNutritionPerServing ? 'desktop' : 'single')}
              </div>
            )}
            {hasNutritionPerServing && <RecipeNutritionSection perServing={nutritionPerServing} />}
            {/* Keep only the breakpoint-appropriate copy visible for matching reading order. */}
            {hasNutritionPerServing && renderReferencesSection('mobile')}
          </div>
        )}
      </RecipeReaderProvider>
      <Link className="recipe-history-link" href={`/recipes/${recipe.id}/history`}>
        History
      </Link>
    </main>
  );
}
