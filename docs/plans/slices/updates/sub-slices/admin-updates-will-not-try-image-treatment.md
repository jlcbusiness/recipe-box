# Sub-slice: Mark Will not try tile images

**Admin Update:** `fe11867d-13b9-4f26-be37-6bfe5bbc312e`

**Status:** Implemented locally; focused Chromium and Fold 6 E2E coverage passes,
including the shared pot-with-red-X icon and transparent contain margins.

## Outcome and boundaries

On private recipe Grid cards, set the actual image to 55% opacity so it blends
with the card's white or pale-green background, then add a separate 45% white
overlay over the framed image. Show a prominent pot-with-red-X icon above it.
The pot body is opaque white; a full white underlay follows the complete pot
outline, including the lid, beneath the dark outline and full-opacity red X.
Keep other uses of the shared icon unchanged. Reuse its artwork from the
Made-unavailable indicator. Keep the underlying image source, framing, and
authored crop unchanged.

The scope follows the effort assessment's tile-image estimate. It excludes
recipe-detail hero images, public pages, print/download output, and editor
previews unless the user confirms broader intent. A no-photo card has no
overlay.

## Existing pattern and accessibility

Grid images use the shared framed-media renderer in a fixed, `contain` image
slot; the card itself remains one recipe link. Apply the treatment as a
decorative state cue, not as a button. Preserve the photo's existing
alternative text and keep **Will not try** text visible in card metadata so
State is not conveyed by red alone.

The photo sits on alternating white and pale-green cards. Apply 55% opacity
directly to the image so the card background blends through, then layer a
separate 45% white overlay above the image. Keep the overlay within the framed
image, not the full 144px `contain` slot, so the transparent margins still
reveal the card surface. The marker appears above the overlay, remains
decorative and full opacity, and does not intercept pointer, touch, or keyboard
activation of the card. Do not add decorative imagery.

## Acceptance mapped to tests

- E2E: a Will not try image has 55% opacity and a separate 45% white overlay;
  verify the composed pixels against both alternating card backgrounds.
  Other States remain unchanged.
- E2E: the icon's complete pot-and-lid outline has a white underlay, with a
  white-filled pot body and full-opacity red X.
- E2E: a Will not try card without a photo does not create an empty overlay
  area.
- E2E: verify source, crop/framing, alternative text, link navigation, and
  visible State remain intact; test portrait, landscape, and cropped photos at
  desktop and representative narrow widths. Verify the contain margins remain
  transparent.
- Accessibility: the overlay is hidden from the accessibility tree when
  decorative; the text State remains exposed.

See the [umbrella effort](../effort-4-difficulty-2-features.md) for shared
research and confirmed scope; broader image surfaces remain excluded.
