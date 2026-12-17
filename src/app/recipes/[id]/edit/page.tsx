import { X } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getRecipePhotos } from '../../../../lib/media/data';
import {
  getIngredients,
  getPublications,
  getRecipe,
  getRecipeLinkOptions,
  getRecipePicklists,
  getTagSetColors,
  getTags,
} from '../../../../lib/recipes/data';
import { createClient } from '../../../../lib/supabase/server';
import { PrivateBreadcrumbs } from '../../../private-breadcrumbs';
import { RecipeForm } from '../../recipe-form';

type EditRecipePageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string }>;
};

export async function generateMetadata({ params }: EditRecipePageProps) {
  const { id } = await params;
  const supabase = await createClient();
  const recipe = await getRecipe(supabase, id);
  return {
    title: recipe ? `${recipe.name} - Edit` : 'Edit Recipe',
  };
}

export default async function EditRecipePage({ params, searchParams }: EditRecipePageProps) {
  const [{ id }, { saved }] = await Promise.all([params, searchParams]);
  const supabase = await createClient();
  const [recipe, picklists, ingredients, publications, photos, tags, tagSetColors] =
    await Promise.all([
      getRecipe(supabase, id),
      getRecipePicklists(supabase),
      getIngredients(supabase),
      getPublications(supabase),
      getRecipePhotos(supabase, id),
      getTags(supabase),
      getTagSetColors(supabase),
    ]);
  if (!recipe) {
    notFound();
  }
  const recipeOptions = await getRecipeLinkOptions(supabase, recipe.id);
  const { data: authData } = await supabase.auth.getUser();
  let publicUsername: string | null = null;
  if (authData.user) {
    const { data: account, error: accountError } = await supabase
      .from('accounts')
      .select('public_username')
      .eq('id', authData.user.id)
      .maybeSingle();
    if (accountError) {
      throw new Error('Unable to load account settings.');
    }
    publicUsername = account?.public_username ?? null;
  }

  return (
    <main
      className={`recipes-main${recipe.publication?.publication_type === 'collection' ? ' recipe-tin-recipe-theme' : ''}`}
      aria-labelledby="page-title"
    >
      {recipe.publication && (
        <PrivateBreadcrumbs
          parents={[
            { label: 'Library', href: '/publications' },
            {
              label: recipe.publication.name,
              href: `/publications/${recipe.publication.id}`,
              publicationType: recipe.publication.publication_type,
            },
            { label: recipe.name, href: `/recipes/${recipe.id}` },
          ]}
        />
      )}
      <div className="recipe-edit-heading">
        <h1 id="page-title">Edit Recipe</h1>
        <Link
          aria-label="Back to view"
          className="recipe-secondary-link recipe-detail-action recipe-edit-back"
          href={`/recipes/${recipe.id}`}
          title="Back to view"
        >
          <X aria-hidden="true" size={24} />
        </Link>
      </div>
      <RecipeForm
        ingredients={ingredients}
        mediaAssets={photos}
        picklists={picklists}
        publications={publications}
        publicUsername={publicUsername}
        recipeOptions={recipeOptions}
        tags={tags}
        tagSetColors={tagSetColors}
        initialSaveNotice={saved === 'shortcut'}
        recipe={recipe}
      />
    </main>
  );
}
