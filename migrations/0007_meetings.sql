-- A meeting's transcript is a note with a date and what was found in it: requirements and next steps, checked before
-- they're added to the project.
ALTER TABLE notes ADD COLUMN met_on TEXT;
ALTER TABLE notes ADD COLUMN found_json TEXT;
ALTER TABLE notes ADD COLUMN applied_at TEXT;

-- What the team said it would do next. Only the team sees these; what the client needs to do is in project_tasks.
CREATE TABLE team_tasks (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  detail TEXT,
  due_on TEXT,
  done_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX idx_team_tasks_project ON team_tasks(project_id, done_at, due_on);
