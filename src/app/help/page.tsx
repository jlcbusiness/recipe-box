import { redirect } from 'next/navigation';
import { createClient } from '../../lib/supabase/server';
import { PrivateShell } from '../private-shell';

export const metadata = {
  title: 'Help',
};

export default async function HelpPage() {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();

  if (error || !data.user) {
    redirect('/');
  }

  const { data: account, error: accountError } = await supabase
    .from('accounts')
    .select('hand_preference, content_generation')
    .eq('id', data.user.id)
    .maybeSingle();

  if (accountError || !account) {
    throw new Error('Unable to load account settings.');
  }

  return (
    <PrivateShell
      avatarUrl={data.user.user_metadata.avatar_url ?? data.user.user_metadata.picture}
      email={data.user.email ?? 'Unknown email'}
      contentGeneration={account.content_generation}
      handPreference={account.hand_preference === 'left' ? 'left' : 'right'}
      navigation={[
        { href: '/publications', label: 'Library' },
        { href: '/settings', label: 'Settings' },
      ]}
    >
      <main aria-labelledby="page-title" className="help-main">
        <h1 id="page-title">Help</h1>
        <section aria-labelledby="instruction-encoding-title">
          <h2 id="instruction-encoding-title">Instruction encoding</h2>
          <p>
            Type these forms in an instruction. Confirmed photo and ingredient references are linked
            when the recipe is saved.
          </p>
          <dl className="help-encoding-list">
            <div>
              <dt>Ingredient</dt>
              <dd>
                Type <code>#</code> and choose an ingredient suggestion. If there is more than one
                section, the reference includes the section in its code; for example,{' '}
                <code>#sugar-sauce</code>. If an ingredient is divided, the two parts are referenced
                in the code with <code>-1</code> and <code>-2</code> at the end. For instance,{' '}
                <code>#sugar-sauce-1</code>. Ordinary unconfirmed text remains unlinked.
              </dd>
            </div>
            <div>
              <dt>Pairs With</dt>
              <dd>
                Type <code>#</code> and choose a recipe suggestion to create a recipe link. Ordinary
                unconfirmed text remains unlinked.
              </dd>
            </div>
            <div>
              <dt>Duration</dt>
              <dd>
                Surround a duration with equals signs, for example <code>=10 minutes=</code> or{' '}
                <code>=one hour=</code>.
              </dd>
            </div>
            <div>
              <dt>Temperature</dt>
              <dd>
                Use <code>F!400</code> or <code>C!200</code>. The private reader converts numeric
                temperatures to your preferred unit. Mark stove heat as <code>!medium low!</code>,
                it is shown without the delimiters.
              </dd>
            </div>
            <div>
              <dt>Photo</dt>
              <dd>
                <p>
                  Type <code>+p</code> to open a four-column photo picker at the instruction caret.
                  Choose a thumbnail to insert <code>+photoNN</code>; its two-digit code stays the
                  same when photos are reordered. You can also type a valid <code>+photoNN</code>{' '}
                  directly. Press <code>Escape</code> to close the picker without removing{' '}
                  <code>+p</code>, so you can edit or retry it.
                </p>
                <p>
                  Add modifiers after <code>+photoNN</code> in any order. For example,{' '}
                  <code>+photo37-w240-left-steponly-topspace</code> requests a 240px left-aligned
                  photo, limits wrapping to that step, and adds one instruction-text line-height of
                  space above it. Use <code>-w&lt;width&gt;</code> for new widths; it defaults to
                  200px. Older saved numeric width suffixes remain readable. Photos float right by
                  default; <code>-left</code> floats left, <code>-center</code> centers the photo on
                  its own line, <code>-steponly</code> keeps later steps below it, and{' '}
                  <code>-nowrap</code> puts it on its own line.
                </p>
                <p>
                  <code>-topspace</code> is the only spacing modifier; existing bottom spacing stays
                  unchanged, with no bottom-spacing modifier. <code>-left</code> and{' '}
                  <code>-center</code> cannot be combined, nor can <code>-steponly</code> and{' '}
                  <code>-nowrap</code>. Widths are bounded by the available space, and floated
                  photos become left-aligned blocks on narrow screens.
                </p>
              </dd>
            </div>
            <div>
              <dt>Markdown</dt>
              <dd>
                Use <code>**bold**</code>, <code>*italic*</code>, <code>~~strikethrough~~</code>,{' '}
                <code>`code`</code>, <code>[label](https://example.com)</code>, headings with{' '}
                <code># </code>, and ordered or unordered list markers.
              </dd>
            </div>
          </dl>
        </section>
        <section aria-labelledby="nutrition-title">
          <h2 id="nutrition-title">Recipe nutrition</h2>
          <p>
            Ingredient Settings provide default nutrition values and the average measures used to
            match Count or Things amounts. The recipe editor loads these values when it opens;
            refresh an open editor after changing Settings elsewhere. Changes made from an
            ingredient row are saved to that recipe only and do not change the Settings profile.
            Recipe nutrition is an estimate based on entered values and compatible ingredient
            amounts; no nutrition data is fetched from outside Recipe Box.
          </p>
          <p>
            An ingredient&apos;s nutrition icon turns green when its serving size matches the recipe
            amount and every standard field has a value. Enter 0 for nutrients the ingredient does
            not contain, or use Zero Empty Fields to fill every blank field with 0. A red icon means
            some fields are still blank or the recipe amount cannot be matched to the serving size.
            For Count or Things amounts, set a matching average measure in Ingredient Settings. The
            recipe estimate is calculated only when every ingredient is green. Shaded fields come
            from Settings or the calculation; typing your own value replaces them, and clearing it
            restores the shaded value.
          </p>
          <p>
            Recipe nutrition is edited per serving. Enter a positive Serves value to enable Edit.
            Calculated values are divided by Serves, and values entered in the recipe nutrition pane
            are scaled to the full recipe when saved. Changing Serves changes the displayed
            per-serving value of a saved recipe override.
          </p>
        </section>
        <section aria-labelledby="things-amounts-title">
          <h2 id="things-amounts-title">Things amounts</h2>
          <p>
            When a Things amount is one, enter <code>a</code> to explicitly choose an article, such
            as <code>a dash</code>. Entering <code>1</code> stays numeric; it is not automatically
            changed to <code>a</code>. Use <code>1 bunch</code> when you mean one specific bunch,
            since <code>a bunch</code> can also mean “a lot.”
          </p>
          <p>
            The saved amount remains numeric and scales normally. Readers show <code>a</code> only
            when the effective Things amount is exactly one. Standard view uses “of” (
            <code>a dash of salt</code>); Ingredients-First omits “of” (<code>a dash</code>) because
            the ingredient appears in its own column.
          </p>
          <p>
            To add a Things unit that is not listed, type its name and choose Add. That adds the
            unit to your account&apos;s Things picklist; its assignment to the recipe remains a
            draft until you save the recipe.
          </p>
        </section>
        <section aria-labelledby="account-reset-title">
          <h2 id="account-reset-title">Backups and account reset</h2>
          <p>
            Export database downloads a ZIP backup of your content and settings, but it does not
            include recipe or publication history. Keep it somewhere safe if you may want to restore
            your recipes. Wipe all account data on the App data page removes active and trashed
            recipes and publications and their history; tags, ingredients and nutrition data; custom
            picklists and explorer state; personal preferences; and managed media and export
            archives. Your sign-in identity, account, and admin or owner access remain. The empty
            Recipe Tin and shipped picklist defaults are restored.
          </p>
          <p>
            Reset revokes public recipe links, and importing a backup does not reactivate old public
            links. ZIP files already downloaded to your devices are not deleted.
          </p>
          <p>
            After reset, the browser you used clears its private offline copies. Settings reports if
            this browser cannot clear them. Other signed-in devices clear old snapshots the next
            time they reconnect; a device kept offline can continue showing its cached data until
            then.
          </p>
          <p>
            Database records are removed immediately, but managed media and export archives are
            queued for daily background cleanup. Settings shows whether deletion is pending and lets
            you check again later; reset remains incomplete until managed files are deleted.
          </p>
        </section>
        <section aria-labelledby="keyboard-shortcuts-title">
          <h2 id="keyboard-shortcuts-title">Keyboard shortcuts</h2>
          <p>
            Focus the relevant control before using a shortcut. <code>Ctrl</code> means the Control
            key.
          </p>
          <br />
          <div className="help-shortcut-groups">
            <div>
              <h3>Moving between controls</h3>
              <ul>
                <li>
                  <code>Tab</code> moves forward; <code>Shift+Tab</code> moves backward.
                </li>
                <li>
                  <code>Enter</code> or <code>Space</code> activates a focused button or option.
                </li>
              </ul>
            </div>
            <div>
              <h3>Editing ingredients</h3>
              <ul>
                <li>
                  In the desktop ingredient table, <code>Enter</code> on a cell starts editing; a
                  printable character starts with that character.
                </li>
                <li>
                  <code>Ctrl+ArrowUp</code> or <code>Ctrl+ArrowDown</code> moves an ingredient row.
                </li>
                <li>
                  In suggestions, <code>ArrowUp</code> and <code>ArrowDown</code> change the
                  highlighted option. <code>Enter</code> accepts it or commits typed text when no
                  list is open.
                </li>
                <li>
                  <code>Tab</code> accepts the active suggestion and moves to the next ingredient
                  cell.
                </li>
                <li>
                  In an inline ingredient editor, <code>Enter</code> commits and <code>Escape</code>{' '}
                  cancels.
                </li>
                <li>
                  Measurement picklists use <code>ArrowUp</code>/<code>ArrowDown</code> to open or
                  move, <code>Home</code>/<code>End</code> to choose the first or last option,
                  <code>Enter</code>/<code>Space</code> to open or choose, and <code>Escape</code>{' '}
                  to close.
                </li>
                <li>
                  On mobile, <code>Enter</code> applies a regular row or accepts a suggestion;
                  <code>Escape</code> closes the editor or cancels a suggestion edit.
                </li>
              </ul>
            </div>
            <div>
              <h3>Editing instructions</h3>
              <ul>
                <li>
                  Type <code>#</code> to open ingredient suggestions; use <code>ArrowUp</code> or{' '}
                  <code>ArrowDown</code>, then <code>Enter</code> to choose.
                </li>
                <li>
                  <code>Ctrl+.</code> inserts a degree symbol at the caret, replacing selected text.
                </li>
                <li>
                  <code>Enter</code> creates the next step; <code>Shift+Enter</code> inserts a line
                  break in the current step.
                </li>
                <li>
                  <code>Ctrl+ArrowUp</code> or <code>Ctrl+ArrowDown</code> moves an instruction
                  step.
                </li>
                <li>
                  <code>Escape</code> closes ingredient suggestions and keeps the typed{' '}
                  <code>#</code> text; otherwise it cancels a new step or restores the existing step
                  text.
                </li>
                <li>
                  In the instruction photo picker, <code>Tab</code> moves through photo choices;
                  <code>Enter</code> or <code>Space</code> inserts the focused photo.{' '}
                  <code>Escape</code> closes it without removing <code>+p</code> and returns the
                  caret after the trigger.
                </li>
              </ul>
            </div>
            <div>
              <h3>Picklists and photos</h3>
              <ul>
                <li>
                  <code>Escape</code> closes an open recipe picklist and returns focus to its
                  trigger.
                </li>
                <li>
                  <code>Tab</code> reaches numbered photo buttons; <code>Enter</code> or{' '}
                  <code>Space</code> temporarily selects a featured photo without changing its
                  primary status or order.
                </li>
                <li>
                  In photo management, focus starts on the pane heading; <code>Enter</code> or{' '}
                  <code>Space</code> makes a focused photo the default. The first photo is the
                  default initially.
                </li>
                <li>
                  <code>Ctrl+ArrowLeft</code>/<code>Ctrl+ArrowRight</code> moves a photo
                  horizontally; <code>Ctrl+ArrowUp</code>/<code>Ctrl+ArrowDown</code> moves it one
                  row. Moves beyond the grid do nothing, and focus stays on the moved photo.
                </li>
                <li>
                  <code>Ctrl+V</code> or <code>Command+V</code> pastes an image in the open
                  photo-management pane.
                </li>
                <li>
                  On mobile, the photo paste target is skipped by <code>Tab</code> but can be tapped
                  to open the device Paste menu.
                </li>
              </ul>
            </div>
          </div>
        </section>
      </main>
    </PrivateShell>
  );
}
