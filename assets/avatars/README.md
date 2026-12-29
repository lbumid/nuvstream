# Profile avatar art

Eleven original characters for Nuvstream profiles, as 384 px WebP at quality 80.

## Licence

The images in this folder are released under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).
This covers only this folder; the code stays GPL-3.0-only.

They were generated with an AI image model. Purely AI-generated material may not be protected by
copyright at all, so CC0 gives up whatever rights there are.

## Provenance

Generated on 2026-12-28 with `gemini-nano-banana-3` (a built-in Nano Banana image generator), one
1024 px square master per character, then scaled and compressed for the app. The exact prompt and the
review notes for each image are in [provenance.json](provenance.json). The masters are not in the
repository.

## Review state

- Automated visual inspection only. The two-person "who is this?" test and the reverse image search
  were not recorded as done.
- `noor` and `yara` were generated with `kovi` as a reference and share its face. `maku` might be
  taken for a real person. The project owner was told and accepted all eleven as they are.
- Some names are also used by characters elsewhere; see `check4_nameSearch`.

## Adding one

Add `<id>.webp` here, an entry in `src/shared/services/profiles/avatars.ts` and a line in
`src/shared/ui/avatar-images.ts`. A test checks that the three agree.
