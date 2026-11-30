# Recipe Box keyboard guide

This guide lists Recipe Box keyboard controls. Focus the relevant control before using a shortcut. `Ctrl` means the
Control key.

## Moving between controls

- Press `Tab` to move forward and `Shift+Tab` to move backward through controls.
- Press `Enter` or `Space` to activate a focused button or option.

## Editing ingredients

- In the desktop ingredient table, press `Enter` on a cell to edit it. Type a printable character to start editing with
  that character.
- Press `Ctrl+ArrowUp` or `Ctrl+ArrowDown` in an ingredient row to move it up or down.
- In ingredient suggestions, use `ArrowUp` and `ArrowDown` to change the highlighted suggestion. Press `Enter` to accept
  it, or to commit the typed value when there is no suggestion list.
- Press `Tab` in an open suggestion list to accept the active suggestion and move to the next ingredient cell, when
  suggestions have been typed or navigated.
- In an inline ingredient text editor, press `Enter` to commit or `Escape` to cancel.
- In measurement picklists, use `ArrowUp` and `ArrowDown` to open or move through options. Press `Home` or `End` to
  select the first or last option. Press `Enter` or `Space` to open the list or choose the active option. Press `Escape`
  to close it.
- In the mobile ingredient editor, press `Enter` in a regular input to apply the row, or `Escape` to close the editor.
  In the ingredient suggestion input, `Enter` accepts the suggestion or typed value, and `Escape` cancels that edit.

## Editing instructions

- Type `#` to show ingredients already on the recipe. Typing a query searches the account-wide ingredient catalog,
  including when `#` is inserted directly before an existing word. Use `ArrowUp` and `ArrowDown` to select an option,
  then press `Enter` to link it or create an unmatched ingredient.
- Mark a duration by typing one `=` on either side, such as `=10 minutes=` or `=an hour=`. The delimiters stay visible
  while editing and are omitted from the recipe view. Delete them to remove the emphasis; unmarked times stay ordinary
  text.
- Press `Ctrl+.` in an instruction to insert `°` at the caret, replacing any selected text.
- Press `Enter` in an instruction to insert a new step after it and focus the new step.
- Press `Shift+Enter` to insert a line break within the current instruction.
- Press `Ctrl+ArrowUp` or `Ctrl+ArrowDown` to move the current instruction up or down.
- Press `Escape` while ingredient suggestions are open to close them and keep the typed `#` text. Otherwise, it discards
  a new step or restores an existing step to its text when editing began.
- Instruction numbers reflect their current order and update after reordering.

## Instruction encoding

- Type `+p` to open the recipe photo picker, or type a photo code such as `+photo37`.
- Add `-w<width>` for a pixel width, such as `+photo37-w240`. The default is 200px; existing numeric suffixes
  such as `-240` remain readable.
- Add `-left` or `-center` to choose alignment. Add `-steponly` to keep text from later instruction steps below
  the photo.
- Add `-nowrap` to put the photo on its own line so prose does not flow beside it. `-steponly` and `-nowrap` cannot be combined.
- Photo modifiers can be entered in any order, and the editor preserves their entered order through save and reopen.
  `-left` and `-center` cannot be combined.
- Use `F!400` or `C!200` for temperatures, `!medium low!` for stove heat, and `=10 minutes=` for a duration.
- In instruction text, type `#` and choose a suggestion to link an ingredient. In Pairs With, choose a recipe
  suggestion to create a recipe link; ordinary text remains unlinked.
- Markdown supports `**bold**`, `*italic*`, `~~strikethrough~~`, `` `code` ``,
  `[label](https://example.com)`, headings, and ordered or unordered lists.

## Recipe picklists

- Press `Escape` while a recipe picklist is open to close it and return focus to its trigger.

## Browsing recipe photos

- Use `Tab` and `Shift+Tab` to reach the numbered photo buttons beneath the featured image.
- Press `Enter` or `Space` on a photo button to show that photo as the featured image. Selection is temporary and does
  not change the recipe's primary photo or stored photo order.

## Managing recipe photos

- When the photo-management pane opens, focus starts on its heading. Use `Tab` and `Shift+Tab` to reach its controls and
  photo buttons.
- Focus a photo and press `Enter` or `Space` to make it the default; the first photo is the default.
- Press `Ctrl+ArrowLeft` or `Ctrl+ArrowRight` to move the focused photo one position horizontally. Press `Ctrl+ArrowUp`
  or `Ctrl+ArrowDown` to move it one row, based on the current grid width. Moves that would go beyond the first or last
  photo do nothing.
- Focus remains on the moved photo after a reorder, so you can press another `Ctrl+Arrow` without selecting it again.
- With the photo-management pane open, press `Ctrl+V` or `Command+V` to paste an image. On mobile, the tap-and-hold
  paste target is skipped by `Tab` navigation but can be tapped directly to use the device's Paste menu.
