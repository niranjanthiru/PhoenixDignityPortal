-- Applied by `npm run db:migrate`. Safe to run repeatedly.
-- The form's answers stay in the sheet; statuses and delivery assignments live
-- here, keyed by request_id, the request's form timestamp (e.g. 2026-10-22T07:51:50).
-- color columns hold a key of CHIP_COLORS in lib/chip-colors.ts.

-- The statuses a request can have, edited from the app like a sheet dropdown's
-- list. The default one is shown for requests nobody has set a status on yet.
CREATE TABLE IF NOT EXISTS request_statuses (
  id         integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name       text NOT NULL,
  color      text NOT NULL,
  position   integer NOT NULL,
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- At most one default.
CREATE UNIQUE INDEX IF NOT EXISTS request_statuses_one_default
  ON request_statuses (is_default) WHERE is_default;

-- The starting list, matching the sheet's status dropdown. Only added to an
-- empty table, so re-running this never brings back removed statuses.
INSERT INTO request_statuses (name, color, position, is_default)
SELECT name, color, position, is_default FROM (VALUES
  ('PACKED & READY', 'green', 0, false),
  ('TEXTED BUT NO RESPONSE', 'red', 1, false),
  ('TEXTED, RESPONDED, READY FOR VOLUNTEER', 'blue', 2, false),
  ('VOLUNTEER ASSIGNED, READY TO PACK', 'purple', 3, false),
  ('DELIVERED', 'dark-blue', 4, false),
  ('PICKED UP', 'dark-green', 5, false),
  ('TOO EARLY TO PACK', 'dark-red', 6, false),
  ('NO LONGER WANTED', 'gray', 7, false),
  ('NEED TO TEXT YET', 'yellow', 8, true)
) AS seed(name, color, position, is_default)
WHERE NOT EXISTS (SELECT 1 FROM request_statuses);

-- Each request's status. No row means the default status, and removing a
-- status from the list puts its requests back on the default.
CREATE TABLE IF NOT EXISTS care_request_status (
  request_id text PRIMARY KEY,
  status_id  integer NOT NULL REFERENCES request_statuses (id) ON DELETE CASCADE,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by text NOT NULL
);

-- Databases created before statuses were editable stored the status's text
-- (checked against a fixed list). Move those rows over to status ids.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'care_request_status' AND column_name = 'status'
  ) THEN
    ALTER TABLE care_request_status
      ADD COLUMN IF NOT EXISTS status_id integer REFERENCES request_statuses (id) ON DELETE CASCADE;
    UPDATE care_request_status c SET status_id = s.id
      FROM request_statuses s WHERE s.name = c.status;
    DELETE FROM care_request_status WHERE status_id IS NULL;
    ALTER TABLE care_request_status DROP COLUMN status;
    ALTER TABLE care_request_status ALTER COLUMN status_id SET NOT NULL;
  END IF;
END
$$;

-- The people (or options like PICKUP) a request's delivery can be assigned to,
-- edited the same way.
CREATE TABLE IF NOT EXISTS delivery_assignees (
  id         integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name       text NOT NULL,
  color      text NOT NULL,
  position   integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- The starting list, matching the sheet's "Delivery assigned to" dropdown, also
-- only added to an empty table.
INSERT INTO delivery_assignees (name, color, position)
SELECT name, color, position FROM (VALUES
  ('NIRU', 'green', 0),
  ('BRIDGET', 'blue', 1),
  ('NORA', 'purple', 2),
  ('CRISTY', 'yellow', 3),
  ('PICKUP', 'cyan', 4),
  ('M''LYNNE', 'peach', 5),
  ('VANDIE', 'pink', 6),
  ('ANA', 'mint', 7),
  ('GREG', 'rose', 8),
  ('TOM', 'amber', 9),
  ('MELISSA', 'dark-cyan', 10),
  ('HARINI', 'dark-blue', 11),
  ('ALFREDO', 'dark-green', 12),
  ('TISHA', 'magenta', 13),
  ('JULIE', 'dark-orange', 14)
) AS seed(name, color, position)
WHERE NOT EXISTS (SELECT 1 FROM delivery_assignees);

-- Who each request's delivery is assigned to. No row means unassigned, and
-- removing someone from the list unassigns their requests.
CREATE TABLE IF NOT EXISTS care_request_assignment (
  request_id  text PRIMARY KEY,
  assignee_id integer NOT NULL REFERENCES delivery_assignees (id) ON DELETE CASCADE,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  updated_by  text NOT NULL
);

-- When each request was last printed (or marked as printed), and by whom. No
-- row means not printed. Printing selected requests from the app adds rows.
CREATE TABLE IF NOT EXISTS care_request_printed (
  request_id text PRIMARY KEY,
  printed_at timestamptz NOT NULL DEFAULT now(),
  printed_by text NOT NULL
);

-- Notes people leave on a request, oldest first. Only the author can edit or
-- delete a note (admins can delete any). request_id is the request's id from
-- the sheet, so notes survive rows being sorted.
CREATE TABLE IF NOT EXISTS care_request_notes (
  id         serial PRIMARY KEY,
  request_id text NOT NULL,
  body       text NOT NULL CHECK (length(body) BETWEEN 1 AND 5000),
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by text NOT NULL,
  updated_at timestamptz
);

CREATE INDEX IF NOT EXISTS care_request_notes_request_idx ON care_request_notes (request_id, created_at);

-- Audit trail: one row per thing someone did (signed in, changed a status,
-- added a note, edited a list, ...). Append-only: the trigger below rejects
-- updates and deletes. `details` holds what changed (e.g. from/to names), as
-- they were at the time, so entries stay readable after lists are renamed.
CREATE TABLE IF NOT EXISTS audit_log (
  id         bigserial PRIMARY KEY,
  at         timestamptz NOT NULL DEFAULT now(),
  actor      text NOT NULL,
  action     text NOT NULL,
  request_id text,
  details    jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS audit_log_at_idx ON audit_log (at DESC, id DESC);
CREATE INDEX IF NOT EXISTS audit_log_request_idx ON audit_log (request_id, at DESC) WHERE request_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS audit_log_actor_idx ON audit_log (actor, at DESC);

CREATE OR REPLACE FUNCTION audit_log_append_only() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'audit_log is append-only';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS audit_log_append_only ON audit_log;
CREATE TRIGGER audit_log_append_only BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION audit_log_append_only();

-- Archived requests: hidden from the main list (they show under "Archived"),
-- e.g. duplicates, spam or requests that no longer apply. No row means active.
CREATE TABLE IF NOT EXISTS care_request_archived (
  request_id  text PRIMARY KEY,
  archived_at timestamptz NOT NULL DEFAULT now(),
  archived_by text NOT NULL
);
