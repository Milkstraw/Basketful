# FIX — Photo field opens the library, not only the camera

|                   |                                                  |
| ----------------- | ------------------------------------------------ |
| **Phase / tasks** | Bug fix, outside the chains                      |
| **Spec**          | `PLAN.md` §4.4a ("Photo upload for manual recipes") |
| **Depends on**    | nothing                                          |
| **Blocks**        | nothing                                          |
| **Status**        | Done                                             |

## Context

- **Today:** "Add photo" / "Replace photo" on the recipe form opens the
  camera and nothing else on iOS. The hidden file input in
  `src/features/recipes/PhotoField.tsx` carries `capture="environment"`. That
  attribute tells mobile browsers to go straight to the camera, and iOS
  Safari then hides the Photo Library and Files choices. PLAN.md asks for
  "the phone's camera or library", but it also prints `capture="environment"`
  in its example markup, and that attribute blocks the library.
- **Found by:** the owner, adding a photo to a recipe entered by hand after
  an Allrecipes import was refused. The photo was in Photos, not in front of
  the camera.
- **Files touched:**
  - `src/features/recipes/PhotoField.tsx` — drop `capture`.
  - `src/features/recipes/PhotoField.test.tsx` — assert the input has no
    `capture` and still accepts images.
  - `PLAN.md` §4.4a — fix the example markup so it matches the intent.

## Goal

- Tapping "Add photo" or "Replace photo" offers the OS picker: Photo Library,
  Take Photo, and Choose File on iOS, and the equivalents on Android.

## Non-goals

- No drag-and-drop, paste-from-clipboard, or multiple photos.
- No change to resizing, upload, or storage paths.

## Acceptance Criteria

- [x] Given the recipe form, when the photo input renders, then it has
      `accept="image/*"` and no `capture` attribute.
- [x] When a file is chosen from any source, then it uploads exactly as a
      camera photo does. The existing upload test covers this.

## Edge Cases

- **null/empty:** cancelling the picker leaves `files` empty. `onFile`
  already ignores that.
- **duplicates/idempotency:** unchanged.
- **concurrency/race:** unchanged.
- **permissions/visibility:** the library picker needs no extra permission
  prompt. The camera choice still asks for camera access the way it did.

## Output / Deliverables

- **API / DB / UI changes:** one attribute removed. No schema change.
- **Test checklist:** `PhotoField.test.tsx`, a new case for the input attributes.
- **Rollback notes:** put the attribute back.

## Implementation notes

`accept="image/*"` also lets through HEIC from the iOS library. iOS converts
it to JPEG when handing it to the browser, and the canvas resize in
`photo.ts` re-encodes to JPEG either way.

## Open questions

- None.
