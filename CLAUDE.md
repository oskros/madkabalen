# Madplan

## Status: UAT

The app is in user acceptance testing with a small group of invited families. Breaking changes are allowed: UI, settings, data shapes and behaviour can change without keeping backwards compatibility or migrating old client state. Say what changed in the changelog. This ends at 1.0.0.

## Releases

Every push to `main` deploys, so every push that users can notice is a release.

1. Bump `version` in `package.json` (SemVer; while on 0.x, minor for features, patch for fixes only).
2. Add a section at the top of `CHANGELOG.md`: `## X.Y.Z - YYYY-MM-DD`, with `### Nyt` and/or `### Rettet`. Written in Danish for the families testing the app, about what they notice, not how it was built. Include database and chat changes users can notice, even though the schema lives in another repo.
3. Commit, push, and once the Pages deploy succeeds, tag it: `git tag vX.Y.Z && git push origin vX.Y.Z`.

The version shows at the bottom of Indstillinger, linking to the changelog.
