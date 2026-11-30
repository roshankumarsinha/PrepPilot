-- Postgres only allows IMMUTABLE functions in generated columns, and array_to_string is
-- marked STABLE (because it works on any array type). For text[] the result never changes,
-- so this wrapper is safe to mark IMMUTABLE. Used by chunks.tsv (keyword search).
CREATE OR REPLACE FUNCTION preppilot_join_text(parts text[])
RETURNS text
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
RETURN array_to_string(parts, ' ');
