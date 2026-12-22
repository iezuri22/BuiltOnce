-- Attachments anywhere in a project, and comments on the thing they're about.

-- A file now belongs to a project, and to one part of it: a mockup or tutorial, a note, a message, or a requirement
-- (by its id in the requirements). SQLite can't loosen a column in place, so the two tables are remade with their rows.
CREATE TABLE files_new (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  item_id TEXT REFERENCES project_items(id) ON DELETE CASCADE,
  note_id TEXT REFERENCES notes(id) ON DELETE CASCADE,
  message_id INTEGER REFERENCES project_messages(id) ON DELETE CASCADE,
  requirement_id TEXT,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  size INTEGER NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
INSERT INTO files_new (id, project_id, item_id, name, type, size, position, created_at)
  SELECT f.id, i.project_id, f.item_id, f.name, f.type, f.size, f.position, f.created_at FROM files f JOIN project_items i ON i.id = f.item_id;

CREATE TABLE file_chunks_new (
  file_id TEXT NOT NULL REFERENCES files_new(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  data TEXT NOT NULL,
  PRIMARY KEY (file_id, position)
);
INSERT INTO file_chunks_new (file_id, position, data) SELECT c.file_id, c.position, c.data FROM file_chunks c JOIN files_new f ON f.id = c.file_id;

DROP TABLE file_chunks;
DROP TABLE files;
ALTER TABLE files_new RENAME TO files;
ALTER TABLE file_chunks_new RENAME TO file_chunks;
CREATE INDEX idx_files_project ON files(project_id);
CREATE INDEX idx_files_item ON files(item_id, position);

-- The thread a message belongs to: "requirements", "req:<id>", "note:<id>", "item:<id>" or "question".
-- Null is the project's general conversation. "about" stays the name people read.
ALTER TABLE project_messages ADD COLUMN topic TEXT;
UPDATE project_messages SET topic = 'item:' || (
    SELECT i.id FROM project_items i WHERE i.project_id = project_messages.project_id AND substr(i.title, 1, 200) = project_messages.about LIMIT 1
  )
  WHERE about IS NOT NULL;
UPDATE project_messages SET topic = 'question' WHERE about IS NOT NULL AND topic IS NULL;
CREATE INDEX idx_project_messages_topic ON project_messages(project_id, topic, id);
