-- More for clients to follow and do in a project: updates from the team, a to-do list, requirements they approve and
-- watch get built, comments pinned to a mockup, files in one place, and who on their side sees billing.

-- What got done, what's next, and whether it's on track. A draft until it's posted.
CREATE TABLE project_updates (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  -- on_track | at_risk | delayed
  health TEXT NOT NULL DEFAULT 'on_track',
  summary TEXT NOT NULL,
  -- One thing to a line.
  done TEXT,
  next TEXT,
  body TEXT,
  posted_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX idx_project_updates_project ON project_updates(project_id, posted_at);

-- What the team needs from the client: a logo, a login, a decision.
CREATE TABLE project_tasks (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  detail TEXT,
  due_on TEXT,
  done_at TEXT,
  done_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX idx_project_tasks_project ON project_tasks(project_id, done_at, due_on);

-- The requirements as the client approved them, to show what has changed since.
ALTER TABLE projects ADD COLUMN approved_requirements_json TEXT;
ALTER TABLE projects ADD COLUMN requirements_approved_at TEXT;
ALTER TABLE projects ADD COLUMN requirements_approved_by TEXT;

-- How far along each requirement is, by its id in the requirements. No row means it hasn't started.
CREATE TABLE requirement_progress (
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  requirement_id TEXT NOT NULL,
  -- building | ready | done
  status TEXT NOT NULL,
  -- The client who tried it and said it works.
  confirmed_by TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  PRIMARY KEY (project_id, requirement_id)
);

-- Files can also be on an update or a request, or on nothing at all: those are the project's own files, with who added them.
ALTER TABLE files ADD COLUMN update_id TEXT REFERENCES project_updates(id) ON DELETE CASCADE;
ALTER TABLE files ADD COLUMN request_message_id TEXT REFERENCES request_messages(id) ON DELETE CASCADE;
-- client | team
ALTER TABLE files ADD COLUMN author TEXT;
ALTER TABLE files ADD COLUMN author_name TEXT;
-- The version of the mockup it came with, so earlier ones can be looked back at.
ALTER TABLE files ADD COLUMN version INTEGER NOT NULL DEFAULT 1;
UPDATE files SET version = (SELECT i.version FROM project_items i WHERE i.id = files.item_id) WHERE item_id IS NOT NULL;

-- A comment can point at a spot on a screen, from 0 to 1 across and down. The team ticks it off when it's dealt with.
ALTER TABLE project_messages ADD COLUMN pin_file_id TEXT REFERENCES files(id) ON DELETE SET NULL;
ALTER TABLE project_messages ADD COLUMN pin_x REAL;
ALTER TABLE project_messages ADD COLUMN pin_y REAL;
ALTER TABLE project_messages ADD COLUMN pin_done_at TEXT;

-- urgent | normal
ALTER TABLE requests ADD COLUMN urgency TEXT NOT NULL DEFAULT 'normal';
-- The client who said it's fixed.
ALTER TABLE requests ADD COLUMN confirmed_by TEXT;
ALTER TABLE requests ADD COLUMN confirmed_at TEXT;

-- Whether someone sees prices, invoices and proposals. Owners always do.
ALTER TABLE client_users ADD COLUMN billing INTEGER NOT NULL DEFAULT 1;
ALTER TABLE client_links ADD COLUMN billing INTEGER NOT NULL DEFAULT 1;

-- The latest update each person has read, beside the last message.
ALTER TABLE project_seen ADD COLUMN updates_at TEXT;
