-- What a client sees and does in a project beyond its plan and bills: shared notes and requirements,
-- mockups to approve, messages with the team, links to the product, and tutorials.

-- A note is private to the team until it's shared.
ALTER TABLE notes ADD COLUMN shared_at TEXT;

-- The requirements as the client last saw them. The working copy in requirements_json stays private.
ALTER TABLE projects ADD COLUMN shared_requirements_json TEXT;
ALTER TABLE projects ADD COLUMN requirements_shared_at TEXT;

-- The last client message the team has opened.
ALTER TABLE projects ADD COLUMN team_seen_message INTEGER NOT NULL DEFAULT 0;

CREATE TABLE project_items (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  -- mockup | link | tutorial
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT,
  url TEXT,
  -- mockups: review | approved | changes. links: live | preview.
  status TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  position INTEGER NOT NULL DEFAULT 0,
  -- Private to the team until it's shared.
  shared_at TEXT,
  -- Who approved a mockup or asked for changes, and when.
  answered_by TEXT,
  answered_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX idx_project_items_project ON project_items(project_id, kind, position);

-- Images and PDFs. Kept in the database so there's no storage account to set up.
CREATE TABLE files (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL REFERENCES project_items(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  size INTEGER NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX idx_files_item ON files(item_id, position);

-- A file's contents as base64, split up because a D1 row holds 2 MB at most.
CREATE TABLE file_chunks (
  file_id TEXT NOT NULL REFERENCES files(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  data TEXT NOT NULL,
  PRIMARY KEY (file_id, position)
);

-- One running conversation for each project.
CREATE TABLE project_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  -- client | team
  author TEXT NOT NULL,
  user_id TEXT REFERENCES client_users(id) ON DELETE SET NULL,
  author_name TEXT NOT NULL,
  -- What it's about, when it was written beside something: a mockup's name, or "Requirements".
  about TEXT,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX idx_project_messages_project ON project_messages(project_id, id);

-- The last message each person has opened in each project.
CREATE TABLE project_seen (
  user_id TEXT NOT NULL REFERENCES client_users(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  message_id INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, project_id)
);
