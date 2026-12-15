-- Clients sign in without a password: we email a one-time link and a 6-digit code.
-- Also a billing link per client, for clients who'd rather not use the portal.

ALTER TABLE client_users DROP COLUMN password_hash;
-- Set the first time someone signs in with a link or code we emailed them.
ALTER TABLE client_users ADD COLUMN email_verified_at TEXT;

-- client_links is rebuilt: a sign-up has no client until its email is confirmed, so client_id becomes
-- optional, and links can now carry a code and the sign-up's details. Unused invites carry over;
-- password reset links don't.
CREATE TABLE client_links_new (
  id TEXT PRIMARY KEY,
  -- invite | login | signup
  kind TEXT NOT NULL,
  client_id TEXT REFERENCES clients(id) ON DELETE CASCADE,
  user_id TEXT REFERENCES client_users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  name TEXT,
  role TEXT NOT NULL DEFAULT 'member',
  -- SHA-256 of the link id and its 6-digit code. Null for links that have no code (invites, links made in admin).
  code_hash TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  -- JSON: where to go after signing in, or the details of a sign-up.
  payload TEXT,
  created_by TEXT,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
INSERT INTO client_links_new (id, kind, client_id, user_id, email, name, role, created_by, expires_at, used_at, created_at)
  SELECT id, kind, client_id, user_id, email, name, role, created_by, expires_at, used_at, created_at FROM client_links WHERE kind = 'invite';
DROP TABLE client_links;
ALTER TABLE client_links_new RENAME TO client_links;
CREATE INDEX idx_client_links_client ON client_links(client_id);
CREATE INDEX idx_client_links_email ON client_links(email, kind, created_at);

-- /b/<token>: one page with a client's invoices, proposals and care plans. Made when first needed.
ALTER TABLE clients ADD COLUMN billing_token TEXT;
CREATE UNIQUE INDEX idx_clients_billing_token ON clients(billing_token);
