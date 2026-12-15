-- Client portal: the people at a client who can sign in, their sessions, one-time links
-- (team invites and password resets) and the requests they send about their projects.

CREATE TABLE client_users (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  -- Stored lowercased. One account per email address.
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  -- owner (manages the team) | member
  role TEXT NOT NULL DEFAULT 'member',
  last_login_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX idx_client_users_client ON client_users(client_id);

-- The id is a SHA-256 of the cookie value; the cookie value itself is never stored.
CREATE TABLE client_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES client_users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX idx_client_sessions_user ON client_sessions(user_id);

-- One-time links. As with sessions, the id is a SHA-256 of the token in the link.
CREATE TABLE client_links (
  id TEXT PRIMARY KEY,
  -- invite | reset
  kind TEXT NOT NULL,
  client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  user_id TEXT REFERENCES client_users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  name TEXT,
  role TEXT NOT NULL DEFAULT 'member',
  created_by TEXT,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX idx_client_links_client ON client_links(client_id);

CREATE TABLE requests (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id TEXT REFERENCES client_users(id) ON DELETE SET NULL,
  -- change | bug | question
  kind TEXT NOT NULL DEFAULT 'change',
  title TEXT NOT NULL,
  -- open | in_progress | done | declined
  status TEXT NOT NULL DEFAULT 'open',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX idx_requests_project ON requests(project_id);
CREATE INDEX idx_requests_status ON requests(status, updated_at);

CREATE TABLE request_messages (
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
  -- client | team
  author TEXT NOT NULL,
  user_id TEXT REFERENCES client_users(id) ON DELETE SET NULL,
  author_name TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX idx_request_messages_request ON request_messages(request_id, created_at);
