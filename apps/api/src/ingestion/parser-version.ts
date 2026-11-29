/**
 * A version number for "how notes are cut into chunks".
 *
 * Why: if we improve the parser, existing chunks were made the old way. Bumping
 * this number makes the next sync re-read every file. Chunks whose text did not
 * change keep their embeddings, so it stays cheap.
 *
 * Example: change the chunk size from 1,500 to 1,200 -> set PARSER_VERSION = 2.
 */
/**
 * Bump when parsing or chunking changes in a way that alters chunk text. A new version makes
 * the next sync re-parse every file; chunks whose text is unchanged keep their embeddings.
 */
// v2: bare URLs no longer keep a trailing "**" (bold markdown around a link).
export const PARSER_VERSION = 2;
