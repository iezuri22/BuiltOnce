-- Built Once platform schema. Money is stored in cents; dates as ISO strings (UTC).

CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE clients (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  company TEXT,
  email TEXT,
  phone TEXT,
  website TEXT,
  source TEXT,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX idx_clients_email ON clients(email);

CREATE TABLE projects (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL REFERENCES clients(id),
  name TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'web_app',
  -- inquiry -> discovery -> proposal -> active -> complete (-> maintenance) | lost
  status TEXT NOT NULL DEFAULT 'inquiry',
  summary TEXT,
  budget TEXT,
  desired_timeline TEXT,
  start_date TEXT,
  hourly_rate_cents INTEGER,
  requirements_json TEXT,
  requirements_source TEXT,
  requirements_updated_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX idx_projects_client ON projects(client_id);
CREATE INDEX idx_projects_status ON projects(status);

CREATE TABLE notes (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'meeting',
  title TEXT,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX idx_notes_project ON notes(project_id);

CREATE TABLE phases (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  deliverables TEXT,
  weeks REAL NOT NULL DEFAULT 1,
  hours REAL NOT NULL DEFAULT 0,
  price_cents INTEGER NOT NULL DEFAULT 0,
  -- planned | in_progress | done
  status TEXT NOT NULL DEFAULT 'planned'
);
CREATE INDEX idx_phases_project ON phases(project_id, position);

CREATE TABLE quotes (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  number TEXT NOT NULL,
  -- draft | sent | accepted | declined | void
  status TEXT NOT NULL DEFAULT 'draft',
  token TEXT NOT NULL UNIQUE,
  intro TEXT,
  terms TEXT,
  total_cents INTEGER NOT NULL DEFAULT 0,
  valid_until TEXT,
  snapshot_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  sent_at TEXT,
  viewed_at TEXT,
  accepted_at TEXT,
  accepted_name TEXT,
  declined_at TEXT,
  decline_reason TEXT
);
CREATE INDEX idx_quotes_project ON quotes(project_id);

CREATE TABLE invoices (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  quote_id TEXT REFERENCES quotes(id),
  phase_id TEXT,
  number TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  -- draft (scheduled) | open | paid | void
  status TEXT NOT NULL DEFAULT 'draft',
  due_date TEXT,
  token TEXT NOT NULL UNIQUE,
  stripe_session_id TEXT,
  paid_at TEXT,
  paid_method TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX idx_invoices_project ON invoices(project_id);
CREATE INDEX idx_invoices_status ON invoices(status);

CREATE TABLE maintenance_plans (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  tier TEXT NOT NULL,
  name TEXT NOT NULL,
  monthly_cents INTEGER NOT NULL,
  hours_included REAL NOT NULL DEFAULT 0,
  scope TEXT,
  -- draft | pending | active | past_due | paused | canceled
  status TEXT NOT NULL DEFAULT 'pending',
  token TEXT NOT NULL UNIQUE,
  stripe_customer_id TEXT,
  stripe_subscription_id TEXT,
  current_period_end TEXT,
  started_at TEXT,
  canceled_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX idx_maint_project ON maintenance_plans(project_id);
CREATE INDEX idx_maint_sub ON maintenance_plans(stripe_subscription_id);

CREATE TABLE maintenance_logs (
  id TEXT PRIMARY KEY,
  plan_id TEXT NOT NULL REFERENCES maintenance_plans(id) ON DELETE CASCADE,
  work_date TEXT NOT NULL,
  hours REAL NOT NULL DEFAULT 0,
  description TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX idx_maint_logs_plan ON maintenance_logs(plan_id);

CREATE TABLE payments (
  id TEXT PRIMARY KEY,
  project_id TEXT,
  invoice_id TEXT,
  plan_id TEXT,
  amount_cents INTEGER NOT NULL,
  -- card | zelle | check | cash | other
  method TEXT NOT NULL,
  reference TEXT UNIQUE,
  paid_at TEXT NOT NULL
);
CREATE INDEX idx_payments_paid ON payments(paid_at);

CREATE TABLE prospects (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  company TEXT,
  email TEXT,
  website TEXT,
  source TEXT,
  -- to_contact | contacted | replied | call_booked | won | not_now
  status TEXT NOT NULL DEFAULT 'to_contact',
  next_follow_up TEXT,
  last_contacted TEXT,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE content (
  id TEXT PRIMARY KEY,
  -- case_study | article | linkedin | instagram | email | referral | outreach
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  slug TEXT UNIQUE,
  body TEXT NOT NULL,
  source_ref TEXT,
  -- draft | published
  status TEXT NOT NULL DEFAULT 'draft',
  published_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE activity (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id TEXT,
  kind TEXT NOT NULL,
  message TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX idx_activity_created ON activity(created_at);
