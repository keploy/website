// Only staged files are formatted/linted, so the rest of the repo keeps its
// existing style and a commit never rewrites unrelated files.

/** @type {import('lint-staged').Configuration} */
module.exports = {
  '*.{js,jsx,mjs,json,md,css,scss}': 'prettier --write',
  '*.{ts,tsx}': [
    'eslint --fix',
    'prettier --write',
    // A function (instead of a string) keeps lint-staged from appending file
    // names: tsc ignores tsconfig.json when given explicit files, and the
    // project typecheck needs the tsconfig paths/JSX settings.
    () => 'tsc --noEmit',
  ],
};
