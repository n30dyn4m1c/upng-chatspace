/**
 * Build-time stand-in for `re2js` (see vite.config.ts).
 *
 * Firestore 12 bundles the re2js regex engine (~50 KB gzipped) for its
 * Pipelines API: the `like`, `regexContains` and `regexMatch` expressions.
 * This app never uses Pipelines, so the engine is dead weight for campus
 * phones. Firestore calls it inside a try/catch that turns a failure into
 * an evaluation error, so even an unexpected call fails safely.
 */
export const RE2JS = {
  compile(): never {
    throw new Error('re2js is not bundled: Firestore Pipelines regex functions are unavailable')
  }
}
