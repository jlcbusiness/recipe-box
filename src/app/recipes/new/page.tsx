import { redirect } from 'next/navigation';
import {
  getIngredients,
  getPublications,
  getRecipeLinkOptions,
  getRecipePicklists,
  getTagSetColors,
  getTags,
} from '../../../lib/recipes/data';
import { createClient } from '../../../lib/supabase/server';
import { PrivateBreadcrumbs } from '../../private-breadcrumbs';
import { RecipeForm } from '../recipe-form';

export const metadata = {
  title: 'Add Recipe',
};

export default async function NewRecipePage({
  searchParams,
}: {
  searchParams: Promise<{ publication?: string }>;
}) {
  const { publication: requestedPublicationId } = await searchParams;
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) {
    redirect('/');
  }

  const { data: account, error: accountError } = await supabase
    .from('accounts')
    .select('public_username')
    .eq('id', data.user.id)
    .maybeSingle();
  if (accountError) {
    throw new Error('Unable to load account settings.');
  }

  const [picklists, ingredients, publications, recipeOptions, tags, tagSetColors] =
    await Promise.all([
      getRecipePicklists(supabase),
      getIngredients(supabase),
      getPublications(supabase),
      getRecipeLinkOptions(supabase),
      getTags(supabase),
      getTagSetColors(supabase),
    ]);
  const initialPublicationId = publications.some(({ id }) => id === requestedPublicationId)
    ? requestedPublicationId
    : (publications.find(({ publication_type }) => publication_type === 'collection')?.id ?? null);
  const initialPublication = publications.find(({ id }) => id === initialPublicationId);

  return (
    <main className="recipes-main" aria-labelledby="page-title">
      {initialPublication && (
        <PrivateBreadcrumbs
          className="private-breadcrumbs-add-recipe"
          parents={[
            { label: 'Library', href: '/publications' },
            {
              label: initialPublication.name,
              href: `/publications/${initialPublication.id}`,
              publicationType: initialPublication.publication_type,
            },
          ]}
        />
      )}
      <h1 id="page-title">Add Recipe</h1>
      <RecipeForm
        ingredients={ingredients}
        initialPublicationId={initialPublicationId}
        picklists={picklists}
        publications={publications}
        publicUsername={account?.public_username ?? null}
        recipeOptions={recipeOptions}
        tags={tags}
        tagSetColors={tagSetColors}
      />
    </main>
  );
}
