-- TEST Harbor Builders: a sample project with six weeks behind it, to see the pages with something on them.
-- Some of it went to plan, some was late, and a date moved. Everything in it is made up.
-- Its first weeks are fixed, up to Dec 22, 2026. Running it twice changes nothing.
--
--   npx wrangler d1 execute builtonce --local --file tests/sample/harbor.sql
--
-- To take it all out again:
--   DELETE FROM activity WHERE project_id = 'livetestproject';
--   DELETE FROM projects WHERE id = 'livetestproject';
--   DELETE FROM clients WHERE id = 'livetestclient';

INSERT OR IGNORE INTO clients (id, name, company, source) VALUES ('livetestclient', 'Maria Chen', 'TEST Harbor Builders', 'Live test');
INSERT OR IGNORE INTO client_users (id, client_id, name, email, role) VALUES ('livetestmaria', 'livetestclient', 'Maria Chen', 'maria@harbor.example', 'owner');
INSERT OR IGNORE INTO client_users (id, client_id, name, email, role) VALUES ('livetestdevon', 'livetestclient', 'Devon Hill', 'devon@harbor.example', 'member');
INSERT OR IGNORE INTO projects (id, client_id, name, type, status, start_date, requirements_json, requirements_source, requirements_updated_at) VALUES ('livetestproject', 'livetestclient', 'TEST Harbor Builders — Crew app', 'mobile_app', 'active', '2026-11-14', '{"summary": "A phone app that gives each crew its schedule and sends photos and hours back to the office.", "goals": ["Foremen stop calling the office for the next job"], "users": ["Foremen", "Office manager"], "features": [{"id": "crew-schedule", "title": "Crew schedule", "detail": "Today''s jobs and the week ahead, with the address and gate code.", "priority": "must", "description": "", "done": [], "files": []}, {"id": "site-photos", "title": "Site photos", "detail": "Photos save to the job they were taken on.", "priority": "must", "description": "", "done": [], "files": []}, {"id": "timesheets", "title": "Timesheets", "detail": "Crews enter hours by cost code and the office approves them.", "priority": "must", "description": "", "done": [], "files": []}, {"id": "equipment", "title": "Equipment tracking", "detail": "Who has which machine, and when it''s due back.", "priority": "could", "description": "", "done": [], "files": []}], "integrations": ["QuickBooks"], "constraints": ["Stay under $16,000"], "risks": ["Some foremen have very old phones"], "questions": ["Who approves hours when the office manager is away?", "Which phones do the foremen carry?"], "suggested_type": "mobile_app"}', 'manual', '2026-11-19T15:00:00Z');
INSERT OR IGNORE INTO phases (id, project_id, position, name, weeks, hours, price_cents, status) VALUES ('livetestphase0', 'livetestproject', 0, 'Discovery', 1, 8, 0, 'done');
INSERT OR IGNORE INTO phases (id, project_id, position, name, weeks, hours, price_cents, status) VALUES ('livetestphase1', 'livetestproject', 1, 'Design', 2, 16, 0, 'done');
INSERT OR IGNORE INTO phases (id, project_id, position, name, weeks, hours, price_cents, status) VALUES ('livetestphase2', 'livetestproject', 2, 'Build', 4, 60, 0, 'in_progress');
INSERT OR IGNORE INTO phases (id, project_id, position, name, weeks, hours, price_cents, status) VALUES ('livetestphase3', 'livetestproject', 3, 'Launch', 1, 10, 0, 'planned');
INSERT OR IGNORE INTO requirement_progress (project_id, requirement_id, status, updated_at) VALUES ('livetestproject', 'crew-schedule', 'ready', '2026-12-14T15:00:00Z');
INSERT OR IGNORE INTO requirement_progress (project_id, requirement_id, status, updated_at) VALUES ('livetestproject', 'site-photos', 'done', '2026-12-17T15:00:00Z');
INSERT OR IGNORE INTO requirement_progress (project_id, requirement_id, status, updated_at) VALUES ('livetestproject', 'timesheets', 'building', '2026-12-14T15:00:00Z');

-- The design ran four days over, and the build was cut to match.
UPDATE phases SET description = 'We spend a day with the crews and agree what the first version does.', deliverables = 'A walk through a normal day
A list of what the app has to do' WHERE id = 'livetestphase0' AND description IS NULL;
UPDATE phases SET description = 'Every screen drawn and approved before it''s built.', deliverables = 'Schedule screens
Photo screens
Timesheet screens' WHERE id = 'livetestphase1' AND description IS NULL;
UPDATE phases SET description = 'The app is built in parts, and each one goes to the foremen as soon as it works.', deliverables = 'Sign-in
Crew schedule
Site photos
Timesheets' WHERE id = 'livetestphase2' AND description IS NULL;
UPDATE phases SET description = 'The app goes to every crew, with a walkthrough for the office.', deliverables = 'Set up on every phone
A walkthrough for the office' WHERE id = 'livetestphase3' AND description IS NULL;
UPDATE phases SET weeks = 2.57 WHERE id = 'livetestphase1' AND weeks = 2;
UPDATE phases SET weeks = 3.43 WHERE id = 'livetestphase2' AND weeks = 4;
UPDATE projects SET shared_requirements_json = requirements_json, requirements_shared_at = '2026-11-19T15:00:00Z', approved_requirements_json = requirements_json, requirements_approved_at = '2026-11-24T15:00:00Z', requirements_approved_by = 'Maria Chen' WHERE id = 'livetestproject' AND shared_requirements_json IS NULL;
INSERT INTO activity (project_id, kind, message, created_at) SELECT 'livetestproject', 'phase', 'Phase “Discovery” marked done', '2026-11-20T15:00:00Z' WHERE NOT EXISTS (SELECT 1 FROM activity WHERE project_id = 'livetestproject' AND message = 'Phase “Discovery” marked done');
INSERT INTO activity (project_id, kind, message, created_at) SELECT 'livetestproject', 'phase', 'Phase “Design” marked done', '2026-12-10T15:00:00Z' WHERE NOT EXISTS (SELECT 1 FROM activity WHERE project_id = 'livetestproject' AND message = 'Phase “Design” marked done');

-- To-dos: on time, late, and still open past their date.
INSERT OR IGNORE INTO project_tasks (id, project_id, title, detail, due_on, done_at, done_by, created_at) VALUES ('livetesttask1', 'livetestproject', 'Send us the list of cost codes', 'The spreadsheet you use for payroll is fine. Crews pick from it when they enter hours.', '2026-12-18', NULL, NULL, '2026-12-15T17:00:00Z');
INSERT OR IGNORE INTO project_tasks (id, project_id, title, detail, due_on, done_at, done_by, created_at) VALUES ('livetesttask2', 'livetestproject', 'Pick two foremen for the first test', 'They''ll have the app for a week before anyone else, and tell us what''s hard to use.', '2026-12-21', NULL, NULL, '2026-12-15T17:00:00Z');
UPDATE project_tasks SET detail = 'The spreadsheet you use for payroll is fine. Crews pick from it when they enter hours.' WHERE id = 'livetesttask1' AND detail IS NULL;
UPDATE project_tasks SET detail = 'They''ll have the app for a week before anyone else, and tell us what''s hard to use.' WHERE id = 'livetesttask2' AND detail IS NULL;
INSERT OR IGNORE INTO project_tasks (id, project_id, title, detail, due_on, done_at, done_by, created_at) VALUES ('livetesttask3', 'livetestproject', 'Send us a week of old schedules', NULL, '2026-11-20', '2026-11-19T15:00:00Z', 'Maria Chen', '2026-11-17T17:00:00Z');
INSERT OR IGNORE INTO project_tasks (id, project_id, title, detail, due_on, done_at, done_by, created_at) VALUES ('livetesttask4', 'livetestproject', 'Send us the crew list', 'Name, phone number and foreman for each crew.', '2026-11-23', '2026-11-27T15:00:00Z', 'Devon Hill', '2026-11-17T17:00:00Z');
INSERT OR IGNORE INTO project_tasks (id, project_id, title, detail, due_on, done_at, done_by, created_at) VALUES ('livetesttask5', 'livetestproject', 'Choose a name for the app', NULL, '2026-12-04', '2026-12-03T15:00:00Z', 'Maria Chen', '2026-12-01T17:00:00Z');
INSERT OR IGNORE INTO project_tasks (id, project_id, title, detail, due_on, done_at, done_by, created_at) VALUES ('livetesttask6', 'livetestproject', 'Order two phones for the test', 'One iPhone and one Android, so we can try both on site.', '2026-12-11', '2026-12-14T15:00:00Z', 'Devon Hill', '2026-12-01T17:00:00Z');
INSERT OR IGNORE INTO project_tasks (id, project_id, title, detail, due_on, done_at, done_by, created_at) VALUES ('livetesttask7', 'livetestproject', 'Approve the app icon', NULL, '2026-12-22', '2026-12-21T15:00:00Z', 'Maria Chen', '2026-12-15T17:00:00Z');
INSERT OR IGNORE INTO team_tasks (id, project_id, title, detail, due_on, done_at, created_at) VALUES ('livetestours1', 'livetestproject', 'Fix the order photos appear in', 'They sort by when they were sent. They should sort by when they were taken.', '2026-12-18', NULL, '2026-12-15T17:00:00Z');
UPDATE team_tasks SET detail = 'They sort by when they were sent. They should sort by when they were taken.' WHERE id = 'livetestours1' AND detail IS NULL;
INSERT OR IGNORE INTO team_tasks (id, project_id, title, detail, due_on, done_at, created_at) VALUES ('livetestours2', 'livetestproject', 'Draw the schedule screens', NULL, '2026-11-24', '2026-11-23T15:00:00Z', '2026-11-17T17:00:00Z');
INSERT OR IGNORE INTO team_tasks (id, project_id, title, detail, due_on, done_at, created_at) VALUES ('livetestours3', 'livetestproject', 'Set up sign-in for the foremen', 'A code by text the first time, and the phone remembers after that.', '2026-12-16', '2026-12-17T15:00:00Z', '2026-12-01T17:00:00Z');
INSERT OR IGNORE INTO team_tasks (id, project_id, title, detail, due_on, done_at, created_at) VALUES ('livetestours4', 'livetestproject', 'Try the schedule on older phones', NULL, '2026-12-18', '2026-12-18T15:00:00Z', '2026-12-08T17:00:00Z');

-- Weekly updates.
INSERT OR IGNORE INTO project_updates (id, project_id, health, summary, done, next, posted_at, created_at) VALUES ('livetestupdate0', 'livetestproject', 'on_track', 'Discovery is finished and the first version is agreed.', 'A day on site with two crews', 'Schedule screens', '2026-11-20T20:00:00Z', '2026-11-20T19:00:00Z');
INSERT OR IGNORE INTO project_updates (id, project_id, health, summary, done, next, posted_at, created_at) VALUES ('livetestupdate1', 'livetestproject', 'on_track', 'The schedule screens are approved, so photos are next.', 'App colors and logo in place', 'Photo screens', '2026-11-25T20:00:00Z', '2026-11-25T19:00:00Z');
INSERT OR IGNORE INTO project_updates (id, project_id, health, summary, done, next, posted_at, created_at) VALUES ('livetestupdate2', 'livetestproject', 'at_risk', 'The photo screens need another round, so design will run a few days over.', 'Gate codes added to each job', 'Photo screens, second version', '2026-12-04T20:00:00Z', '2026-12-04T19:00:00Z');
INSERT OR IGNORE INTO project_updates (id, project_id, health, summary, done, next, posted_at, created_at) VALUES ('livetestupdate3', 'livetestproject', 'delayed', 'Design finished late and sign-in moves to next week. Launch is still January 8.', 'The office can add and move jobs', 'Sign-in for the foremen
Crew schedule on real phones', '2026-12-11T20:00:00Z', '2026-12-11T19:00:00Z');
INSERT OR IGNORE INTO project_updates (id, project_id, health, summary, done, next, posted_at, created_at) VALUES ('livetestupdate4', 'livetestproject', 'on_track', 'Crews have the schedule on their phones and photos are coming in from site.', 'Sign-in works on every phone
Photos save to the right job', 'Timesheets', '2026-12-18T20:00:00Z', '2026-12-18T19:00:00Z');

-- Mockups and a request.
INSERT OR IGNORE INTO project_items (id, project_id, kind, title, status, position, shared_at, answered_at, answered_by, created_at, updated_at) VALUES ('livetestmockup0', 'livetestproject', 'mockup', 'Schedule screens', 'approved', 0, '2026-11-23T15:00:00Z', '2026-11-25T15:00:00Z', 'Maria Chen', '2026-11-23T15:00:00Z', '2026-11-25T15:00:00Z');
INSERT OR IGNORE INTO project_items (id, project_id, kind, title, status, position, shared_at, answered_at, answered_by, created_at, updated_at) VALUES ('livetestmockup1', 'livetestproject', 'mockup', 'Photo screens', 'approved', 1, '2026-11-30T15:00:00Z', '2026-12-09T15:00:00Z', 'Maria Chen', '2026-11-30T15:00:00Z', '2026-12-09T15:00:00Z');
INSERT OR IGNORE INTO project_items (id, project_id, kind, title, status, position, shared_at, answered_at, answered_by, created_at, updated_at) VALUES ('livetestmockup2', 'livetestproject', 'mockup', 'Timesheet screens', 'changes', 2, '2026-12-16T15:00:00Z', '2026-12-17T15:00:00Z', 'Maria Chen', '2026-12-16T15:00:00Z', '2026-12-17T15:00:00Z');
INSERT OR IGNORE INTO requests (id, project_id, user_id, kind, title, status, created_at, updated_at) VALUES ('livetestrequest', 'livetestproject', 'livetestdevon', 'change', 'Make the address bigger on the schedule', 'done', '2026-12-14T15:00:00Z', '2026-12-16T15:00:00Z');
INSERT OR IGNORE INTO request_messages (id, request_id, author, user_id, author_name, body, created_at) VALUES ('livetestrequestm', 'livetestrequest', 'client', 'livetestdevon', 'Devon Hill', 'Hard to read in the sun. Can the address be bigger?', '2026-12-14T15:00:00Z');

-- Meetings, with what each one changed and the follow-up the client got.
INSERT OR IGNORE INTO notes (id, project_id, kind, title, body, met_on, created_at, applied_at, found_json) VALUES ('livetestkickoff', 'livetestproject', 'meeting', 'Kickoff', 'Ifeanyi Ezurike: Walk us through a normal morning.

Devon Hill: The office texts everyone where to go, and half of them call back anyway.

Ifeanyi Ezurike: Who keeps the schedule today?

Maria Chen: I do, in a spreadsheet. Photos come in on my phone and I lose track of which job they were.

Ifeanyi Ezurike: Can you send us a week of old schedules and the crew list?

Maria Chen: Yes, this week.', '2026-11-17', '2026-11-17T17:00:00Z', '2026-11-17T17:30:00Z', '{"source": "ai", "recap": "", "followup": "Decided:\n- Who keeps the schedule today? Maria, in a spreadsheet. The app takes its place.\n\nWhat''s changing:\n- Added: Crew schedule\n- Added: Site photos\n\nWhat we need from you:\n- Send us a week of old schedules, by Nov 20\n- Send us the crew list, by Nov 23", "posted": "livetestpost0", "comparison": "Everyone agrees the schedule comes first, then photos.", "changes": [{"kind": "question", "id": "Who keeps the schedule today?", "title": "Who keeps the schedule today?", "was": "", "to": "answered", "due_on": null, "note": "Maria, in a spreadsheet. The app takes its place.", "quote": "I do, in a spreadsheet.", "sure": true}], "features": [{"match": "crew-schedule", "isNew": true, "title": "Crew schedule", "detail": "Today''s jobs and the week ahead, with the address and gate code.", "priority": "must", "description": "", "done": [], "quote": ""}, {"match": "site-photos", "isNew": true, "title": "Site photos", "detail": "Photos save to the job they were taken on.", "priority": "must", "description": "", "done": [], "quote": ""}], "steps": [{"owner": "client", "title": "Send us a week of old schedules", "detail": "", "due_on": "2026-11-20", "quote": ""}, {"owner": "client", "title": "Send us the crew list", "detail": "", "due_on": "2026-11-23", "quote": ""}], "risks": []}');
INSERT OR IGNORE INTO notes (id, project_id, kind, title, body, met_on, created_at, shared_at) VALUES ('livetestpost0', 'livetestproject', 'meeting', 'Recap: Kickoff', 'Decided:
- Who keeps the schedule today? Maria, in a spreadsheet. The app takes its place.

What''s changing:
- Added: Crew schedule
- Added: Site photos

What we need from you:
- Send us a week of old schedules, by Nov 20
- Send us the crew list, by Nov 23', '2026-11-17', '2026-11-17T18:00:00Z', '2026-11-17T18:00:00Z');
INSERT OR IGNORE INTO notes (id, project_id, kind, title, body, met_on, created_at, applied_at, found_json) VALUES ('livetestdesign', 'livetestproject', 'meeting', 'Design review', 'Ifeanyi Ezurike: These are the photo screens.

Devon Hill: I''d never find the job. I want to open the job first, then take the picture.

Ifeanyi Ezurike: That''s a fair change. It means another round, so design finishes on the eighth instead of the fourth.

Maria Chen: Fine, better now than later.

Devon Hill: Do we have to sign in every morning?

Ifeanyi Ezurike: No. Once, and the phone remembers you.', '2026-12-01', '2026-12-01T17:00:00Z', '2026-12-01T17:30:00Z', '{"source": "ai", "recap": "", "followup": "Decided:\n- Do foremen have to sign in every day? No. Once, and the phone remembers them.\n\nSchedule:\n- Design now finishes Dec 8 (was Dec 4)\n\nWhat''s changing:\n- More detail: Site photos\n\nWhat we need from you:\n- Choose a name for the app, by Dec 4\n- Order two phones for the test, by Dec 11", "posted": "livetestpost1", "comparison": "The photo screens need another round, which adds four days to design.", "changes": [{"kind": "phase", "id": "livetestphase1", "title": "Design", "was": "by Dec 4", "to": "moved", "due_on": "2026-12-08", "note": "The photo screens need another round.", "quote": "That''s a fair change. It means another round, so design finishes on the eighth instead of the fourth.", "sure": true}, {"kind": "question", "id": "Do foremen have to sign in every day?", "title": "Do foremen have to sign in every day?", "was": "", "to": "answered", "due_on": null, "note": "No. Once, and the phone remembers them.", "quote": "No. Once, and the phone remembers you.", "sure": true}], "features": [{"match": "site-photos", "isNew": false, "title": "Site photos", "detail": "Foremen open the job first, then take the picture.", "priority": "must", "description": "", "done": [], "quote": ""}], "steps": [{"owner": "client", "title": "Choose a name for the app", "detail": "", "due_on": "2026-12-04", "quote": ""}, {"owner": "client", "title": "Order two phones for the test", "detail": "", "due_on": "2026-12-11", "quote": ""}, {"owner": "team", "title": "Set up sign-in for the foremen", "detail": "", "due_on": "2026-12-11", "quote": ""}], "risks": ["Design running over eats into the build"]}');
INSERT OR IGNORE INTO notes (id, project_id, kind, title, body, met_on, created_at, shared_at) VALUES ('livetestpost1', 'livetestproject', 'meeting', 'Recap: Design review', 'Decided:
- Do foremen have to sign in every day? No. Once, and the phone remembers them.

Schedule:
- Design now finishes Dec 8 (was Dec 4)

What''s changing:
- More detail: Site photos

What we need from you:
- Choose a name for the app, by Dec 4
- Order two phones for the test, by Dec 11', '2026-12-01', '2026-12-01T18:00:00Z', '2026-12-01T18:00:00Z');
INSERT OR IGNORE INTO notes (id, project_id, kind, title, body, met_on, created_at, applied_at, found_json) VALUES ('livetestweekly', 'livetestproject', 'call', 'Weekly call', 'Ifeanyi Ezurike: Photo screens are ready for another look.

Maria Chen: I''ll go through them tomorrow.

Ifeanyi Ezurike: Sign-in needs a few more days. It''ll be the sixteenth.

Devon Hill: Who can see the photos my crew takes?

Maria Chen: Your crew and the office. Nobody else.', '2026-12-08', '2026-12-08T17:00:00Z', '2026-12-08T17:30:00Z', '{"source": "ai", "recap": "", "followup": "Decided:\n- Who can see a crew''s photos? That crew and the office.", "posted": "livetestpost2", "comparison": "Sign-in is five days behind. The launch date holds.", "changes": [{"kind": "ours", "id": "livetestours3", "title": "Set up sign-in for the foremen", "was": "by Dec 11", "to": "moved", "due_on": "2026-12-16", "note": "It needs a few more days.", "quote": "Sign-in needs a few more days. It''ll be the sixteenth.", "sure": true}, {"kind": "question", "id": "Who can see a crew''s photos?", "title": "Who can see a crew''s photos?", "was": "", "to": "answered", "due_on": null, "note": "That crew and the office.", "quote": "Your crew and the office. Nobody else.", "sure": true}], "features": [], "steps": [{"owner": "team", "title": "Try the schedule on older phones", "detail": "", "due_on": "2026-12-18", "quote": ""}], "risks": ["Sign-in is needed before the first test"]}');
INSERT OR IGNORE INTO notes (id, project_id, kind, title, body, met_on, created_at, shared_at) VALUES ('livetestpost2', 'livetestproject', 'call', 'Recap: Weekly call', 'Decided:
- Who can see a crew''s photos? That crew and the office.', '2026-12-08', '2026-12-08T18:00:00Z', '2026-12-08T18:00:00Z');
INSERT OR IGNORE INTO notes (id, project_id, kind, title, body, met_on, created_at, applied_at, found_json) VALUES ('livetestfirst', 'livetestproject', 'call', 'Weekly call', 'Ifeanyi Ezurike: Thanks for making time. Let''s go through what''s left before launch.

Maria Chen: Sure. The big one for us is timesheets. The office has to approve hours before payroll runs.

Ifeanyi Ezurike: Right. For that we need your list of cost codes. Could you get those over by Friday?

Maria Chen: Yes, I''ll dig them out. Honestly, a report of hours by job would be useful too, but let''s leave that for now.

Devon Hill: The photos come up in the wrong order on my phone, by the way.

Ifeanyi Ezurike: Okay, we''ll fix that this week. And we still need you to pick two foremen for the first test.

Maria Chen: We have to keep this under sixteen thousand, just so you know.', '2026-12-15', '2026-12-15T17:00:00Z', '2026-12-15T17:30:00Z', '{"source": "ai", "recap": "", "followup": "Ready for you to try:\n- Crew schedule\n\nWhat''s changing:\n- Being built: Timesheets\n\nWhat we need from you:\n- Send us the list of cost codes, by Dec 18\n- Pick two foremen for the first test, by Dec 21\n- Approve the app icon, by Dec 22", "posted": "livetestpost3", "comparison": "Timesheets are what''s left before launch, and they wait on the cost codes.", "changes": [{"kind": "requirement", "id": "crew-schedule", "title": "Crew schedule", "was": "Being built", "to": "ready", "due_on": null, "note": "", "quote": "", "sure": true}], "features": [], "steps": [{"owner": "client", "title": "Send us the list of cost codes", "detail": "", "due_on": "2026-12-18", "quote": ""}, {"owner": "client", "title": "Pick two foremen for the first test", "detail": "", "due_on": "2026-12-21", "quote": ""}, {"owner": "client", "title": "Approve the app icon", "detail": "", "due_on": "2026-12-22", "quote": ""}, {"owner": "team", "title": "Fix the order photos appear in", "detail": "", "due_on": "2026-12-18", "quote": ""}], "risks": ["Timesheets can''t be tested without the cost codes"]}');
UPDATE notes SET found_json = '{"source": "ai", "recap": "", "followup": "Ready for you to try:\n- Crew schedule\n\nWhat''s changing:\n- Being built: Timesheets\n\nWhat we need from you:\n- Send us the list of cost codes, by Dec 18\n- Pick two foremen for the first test, by Dec 21\n- Approve the app icon, by Dec 22", "posted": "livetestpost3", "comparison": "Timesheets are what''s left before launch, and they wait on the cost codes.", "changes": [{"kind": "requirement", "id": "crew-schedule", "title": "Crew schedule", "was": "Being built", "to": "ready", "due_on": null, "note": "", "quote": "", "sure": true}], "features": [], "steps": [{"owner": "client", "title": "Send us the list of cost codes", "detail": "", "due_on": "2026-12-18", "quote": ""}, {"owner": "client", "title": "Pick two foremen for the first test", "detail": "", "due_on": "2026-12-21", "quote": ""}, {"owner": "client", "title": "Approve the app icon", "detail": "", "due_on": "2026-12-22", "quote": ""}, {"owner": "team", "title": "Fix the order photos appear in", "detail": "", "due_on": "2026-12-18", "quote": ""}], "risks": ["Timesheets can''t be tested without the cost codes"]}' WHERE id = 'livetestfirst' AND found_json IS NULL;
INSERT OR IGNORE INTO notes (id, project_id, kind, title, body, met_on, created_at, shared_at) VALUES ('livetestpost3', 'livetestproject', 'call', 'Recap: Weekly call', 'Ready for you to try:
- Crew schedule

What''s changing:
- Being built: Timesheets

What we need from you:
- Send us the list of cost codes, by Dec 18
- Pick two foremen for the first test, by Dec 21
- Approve the app icon, by Dec 22', '2026-12-15', '2026-12-15T18:00:00Z', '2026-12-15T18:00:00Z');

-- Pictures: the screens, and photos from the site.
INSERT OR IGNORE INTO files (id, project_id, name, type, size, item_id, author, created_at) VALUES ('livetestscreen0', 'livetestproject', 'schedule.png', 'image/png', 721, 'livetestmockup0', 'team', '2026-11-23T15:00:00Z');
INSERT OR IGNORE INTO file_chunks (file_id, position, data) VALUES ('livetestscreen0', 0, 'iVBORw0KGgoAAAANSUhEUgAAAPAAAAHgBAMAAABp2v2OAAAAG1BMVEX////z9vvd4+6/yNkPdm5aSMISOMQKFjMMFTDqIV/zAAACcUlEQVR42u3dP04bQRQH4GdAQmlMfAJQxA0QV+A8dElJCbfIEVKnokeWcoAo8gmQOxD54xRgGS1StB7vzmR3vm1wgz/NG783aPnJO/kYZa69AIPBYDAYDAaDRwMfrF/cJPzy4aVSg8HgmuCJWxFgMBgMBoPB4O7/ypwpNRgMBoPBL9fB5mWOA3K1fAvPfuQo8PGy+YfA5D7P1h4193iaZ2v/vG+sONOCN0su3k7TXOC61sX7+PT0162RCQYP/jyOiIjrtLd5vFJqMNgA+aTUYDAY3HZknnX31r+/KTW47naaKzUYDAaDwcXO4++LWla8/+7559ND5pUW/3CtTjKBx41S56r13psXqw9Z3PWCXwfJ8v7HXIINDAaDU25FSDf1I0s3FWun+tJNF/H02cgEgwd/HkdEWrpp+2iTPQaDRzlApJvAYDC49cjsKN00V2qwdpJuAoPBYDC44Hn8dVHLiqWber+km0K6CQwGg4dwK0K6qR9ZuqlYO9WXbjo///nFyASDB38eR0RCuikp2mSPweBRDhDpJjAYDG49MndPN/37K5vsMbiidpJuAoPBYDC43Hl8t6hlxdJNvV/STSHdBAaDwUO4FSHd1I8s3VSsnTyZzsgEgwd5HkfEtumm1GiTPQaDRzlApJvAYDC49cjcLd00V2qwdkpqCKUGg8FgMLjj89iT6XpfqXRTts+UdJORCQaDwW1uRUg39SNLNxVrJ0+mMzLB4EGexxGxVbpph2iTPQaDRzlApJvAYDC49chMTje1/MomewyuqJ2km8BgMBgMLnceezJd7yuVbsr2mZJuMjLBYDAYDAaDwWAw+D+C/wKwE4VWvQN/ZgAAAABJRU5ErkJggg==');
INSERT OR IGNORE INTO files (id, project_id, name, type, size, item_id, author, created_at) VALUES ('livetestscreen1', 'livetestproject', 'photos.png', 'image/png', 938, 'livetestmockup1', 'team', '2026-12-08T15:00:00Z');
INSERT OR IGNORE INTO file_chunks (file_id, position, data) VALUES ('livetestscreen1', 0, 'iVBORw0KGgoAAAANSUhEUgAAAPAAAAHgBAMAAABp2v2OAAAAJFBMVEX////z9vvd4+6dtMipsb3DrpC3ooqKpr1/m4ASOMQKFjMMFTBEfNDlAAADQUlEQVR42u3cP3LaQBTH8YcEJknhxCewhxNoxo1LiqR3k9RUqdOFUkfgCNSp6NNwBE6Q4QQZN5mIfyKFAJnFmeG9XS/+81VhAaO3H35vEZLBcuOHnGZJBBgYGBgYGBgYGPjFwM3tjS+G4ndDWg0MDPya4AYfRQADAwMDAwMDA4c/y7yg1cDAwMDAwJulWd+McYBc3x3CF79iNPjyzj0RaPyOM7Xv3Tk+jzO15QcncaTAdeST707nscBtr3nnAgYGBracgYiI/NSP8OeWVgMDA5/0nesTrQYGBgYG3i3p22o9/xs56clbvb6KBF46rY7V6+TgxroTxd0Gvv+lZtxPb/k2FRgYGBj4iN+PlYfFclqtP+rKluP/Hph1rWpag+489alPVdDVlnW9T/oSS+C6IrEGrkq6+rIu+zEwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDDwY8BTfelURMb6svE+XKoHKEVEluqypdvqqSWwIfLYhUtLYH3k3fZc/QMMHGyp//r+u65wNqjW17qy1cRN3FY+4832qbIsPWj1N22vqoJMW5Y5cFs9SW1L4LoisQauSjJ9WcZ+DAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDPwY8EBfOhCRib5ssg/P1APMRERW6rKV2+qBJbAh8sSFZ5bA+si77blOAhg42FJfJ/FZV7gYVeuvurL50E3cUj7jzfZnyrKzg1bfantVFfS0ZT0HbqknqWUJXFck1sBVSU9f1mM/BgYGBgYGBgYGBgYGBgYGBgYGBgYGBgYGBgYGBgZ+AnDTXnpzI1JOoydOr0VEkk7sxLt/k9kxhjYmTr1HsJWl2b07nYhwtnfvKhqcBhgj8Q9si5z4B7YNkgQIbIr8nN6r0yCjJCE6bek1x2PTFFuGodW2F7XhZU2rXw88iiYO9+FFLHfutnoUN3ANL+IGNlwn8SZ/6NE+u1N4uDj6QVrtC+dHPhYcLkJM8fOa4zxAp01wEaDTtlbn/oFtcOEf2Pjiyr0DG+Ei9zkw+exOhWejPa5b3B6W+xH34ypov/4ZNTEn9MDAwMDAwMDAwMCnh/8BDflqjaE4pZMAAAAASUVORK5CYII=');
INSERT OR IGNORE INTO files (id, project_id, name, type, size, item_id, author, created_at) VALUES ('livetestscreen2', 'livetestproject', 'timesheets.png', 'image/png', 711, 'livetestmockup2', 'team', '2026-12-16T15:00:00Z');
INSERT OR IGNORE INTO file_chunks (file_id, position, data) VALUES ('livetestscreen2', 0, 'iVBORw0KGgoAAAANSUhEUgAAAPAAAAHgBAMAAABp2v2OAAAAElBMVEX////z9vvm7vwSOMQKFjMMFTDRt5MbAAACcElEQVR42u3bwW0bMRAFUFpIAU4HhCvJIS24Sl1SQGoRtgP7bmCTix0LEkAqznC8Wb45GQTkB+56xtz90N338jl1KGAwGAwGg8Fg8G7gL28//PzIh7+51GAweCb4zqsIMBgMBoPBYHD8KfOrSw0Gg8Fg8Gu9va9+yvtHfO8eg8Fg8Mdm9YAt1YuFU86Or9zysPN7XDtL2mm2Pn68+XMvPzY7QEoppby+Yfn17B6DwbufXMfoX//kUoN3BC+dpf3teL3a8inpBLKe/FWDwWBwTEnM08/VUhgwGAze/qwesKXafHaSwoRV7Sxpp9n6+NYU5hgNh5cUBgyeZ3JJYcDgRi2dJSlMoCyFAYPB4KCSwqSfq6UwYDAYvP1ZPWBLtfnsJIUJq9pZ0k6z9fFNKcw/fw1m8AAppUhhwOCZJpcUBgxu1NJZksIEylIYMBgMDiopTPq5WgoDBoPB25/VA7ZUm89OUpiwqp0l7TRbH9+QwhyHwOElhQGD55lcUhgwuFFLZ0kKEyhLYcBgMDiopDDp52opDBgMBm9/Vg/YUm0+O0lhwqp2lrTTbH3cS2FivgYzeICUUqQwYPBMk0sKAwY3auksSWECZSkMGAwGB5UUJv1cLYUBg8Hg7c/qAVuqzWcnKUxY1c6Sdpqtj9spzHEcHF5SGDB4nsklhQGDG7V0lqQwgbIUBgwGg4NKCgMGg8FgMBgMBv/H8NnLl4cE7v1d0CHVPUuVD8nX/NqrSfe2XsCH7L/mT2+nmiZWkwsMBoPBYDAYDAaD/xZe0sRlIztes8D18h4vuVf6HV5zN3x2j08p7p8LKzEHg8FgMBgM3jH8G6SNZtf/dMKAAAAAAElFTkSuQmCC');
INSERT OR IGNORE INTO files (id, project_id, name, type, size, requirement_id, position, author, created_at) VALUES ('livetestsite0', 'livetestproject', 'site-1.png', 'image/png', 452, 'site-photos', 0, 'team', '2026-12-17T15:00:00Z');
INSERT OR IGNORE INTO file_chunks (file_id, position, data) VALUES ('livetestsite0', 0, 'iVBORw0KGgoAAAANSUhEUgAAAUAAAADwBAMAAACDA6BYAAAAFVBMVEXf5u6pxNqosLiPmqaKemNvfIpLWmsNli2vAAABaklEQVR42u3byW3CQBQG4GeWe+gAuYJIboECcnGVXCiBBpCoANFBcs96yAFL2GCzGDT+3hEN5vP8swFyNovnrlEAAgICAgICAgICAgICAgICAgI21OSaN5d3Y32uRAwImAowu82P6OVhXTixJp1vJGJAQEBAQEBAQEBAQEBAQEBAwA41eeSHL+pf/lqL2BjsXEsRAwIOciepLADTt+R7sM2+aZIAXjsG8/o2P3s9CAiYyl58Zt9M87BQGoN9R7yJiIjxqx4EBPSt7uiMOcq7nzFF3G/EpR4E7GEMFnrQTtK9NpcPHREDAgICAgIO4bBQiBhw4JOk4enG3w8RAwICAtpJ2tfu/4bnIgYEBAQEBHRYqK1cxICAgICAgICAgAMEZtUH+t4b2rzE6T9rdg03P69es4j43ra/pogBn3KS6EFAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEDAFIB/jRQiqm/YT3gAAAAASUVORK5CYII=');
INSERT OR IGNORE INTO files (id, project_id, name, type, size, requirement_id, position, author, created_at) VALUES ('livetestsite1', 'livetestproject', 'site-2.png', 'image/png', 680, 'site-photos', 1, 'team', '2026-12-17T15:00:00Z');
INSERT OR IGNORE INTO file_chunks (file_id, position, data) VALUES ('livetestsite1', 0, 'iVBORw0KGgoAAAANSUhEUgAAAUAAAADwBAMAAACDA6BYAAAAD1BMVEXE09/JqXqwjVx9cFiNb0WYF/yuAAACVElEQVR42u3c0U3DMBDGcX9JB6ALVFVXYAGEMnYeOklVsUAZABUeikQjkuDYd3aK/vcEQVx+vc9uUC0RAkVRFEVRFEVR1H+qjW07Wfu6ED6Ohv1ae19odue1TnDz8v1Fb9aycfGFbpUTHKisFqIcxmcac+PmM4pZHvFaxtw6+kzeb+QTr91ClMPuNd3Nrb0vnA6GMcs23n7mYh3ggHIXZ2cllHG85o8Vmccb9cMywKl4TWOWR7yWMcvG16fN2BEYe+vsmOUVr1XMcovXKGY5xmsSc+PvG5o69wmmzCMjZuX4FtyqSxXKOd7shSj3eDNfmwrEm/XrKhFvTgBK8yX+bZLQQ4XiTW6jcuNL69QW9oXr2/7nm8PJZoJG8Sa108KGJh9Z3Qfyl1Al403pqcLxLm6r0vEujVnF413YW1aLOTPmPgXY+Y0vfgCqEu+Ce6hSvNEpqVa8sYNoK/sGz+axT2NVMd6oaajq+CIG0q7ANxuz5l7N9RxK1WFqKprxnULBavbjQk3HW9Q3FN4txMkJFoz3V8z97C7uaozvfojDfazxTV/FdxP2EW/Ur+dQq3bHmCfJNoTP95Vca8LKCyBAgAABAgQIECBAgAABAgQIECBAgAABAgQI0KlGD3IO9Ty/zjCJGCDARweO/tuGS8XzYiIGCBAgQIAAAQIECBAgQIAAAQIECBAgQIAAAQK8FefF2RN8Hrl4qeh5YpMAXFmNnhdvmSBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIEOADA78Atia8XCfQ4JEAAAAASUVORK5CYII=');
INSERT OR IGNORE INTO files (id, project_id, name, type, size, requirement_id, position, author, created_at) VALUES ('livetestsite2', 'livetestproject', 'site-3.png', 'image/png', 448, 'site-photos', 2, 'team', '2026-12-17T15:00:00Z');
INSERT OR IGNORE INTO file_chunks (file_id, position, data) VALUES ('livetestsite2', 0, 'iVBORw0KGgoAAAANSUhEUgAAAUAAAADwBAMAAACDA6BYAAAAFVBMVEXf5u6osLiPsMyPmqaThWxvfIpLWmvycH+lAAABZklEQVR42u3cwa2CQBAA0FnUu7RgBSa0QAFerNIW/uE3YGInWoDGf/rRAygqmIW8OSkiedlZZlhISKvIO4oABAQEBAQEBAQEBAQEBAQEBARsifknf64HY51/pRgQcCrA1M9N9PpWFx7UpOc7STEgICAgICAgICAgICAgICAgICDgiIDzfg7zI8WAgICAgICAgENebrVHefc53b5cT1IMCAgIqJN0j31EVFIMCAgICAjoYqEtKiP41YG9HJwkgICAgBPsJF2q/luxi4iIxWbIVnds3pyW5mBuc7Bs3qfzIwNlBhAw+zXJk6qf96Lp2F/3sOx8KbavAvcRETFbO4sBAQEBR9hJtmNudaU5OJY5WBlBQEBAQEBAQEBAQMDvrUnuXzHZ8tSyePAaymIV//c8m39795hSDJhLpNoIAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAk4M+Aejsxv4MW3vUQAAAABJRU5ErkJggg==');
INSERT OR IGNORE INTO files (id, project_id, name, type, size, requirement_id, position, author, created_at) VALUES ('livetestsite3', 'livetestproject', 'site-4.png', 'image/png', 678, 'site-photos', 3, 'team', '2026-12-17T15:00:00Z');
INSERT OR IGNORE INTO file_chunks (file_id, position, data) VALUES ('livetestsite3', 0, 'iVBORw0KGgoAAAANSUhEUgAAAUAAAADwBAMAAACDA6BYAAAAD1BMVEW5x9LJqXqwjVyNb0Vvaly8XElEAAACUklEQVR42u3ZQU7DMBCFYb+ka0RXoK4QJ0DkClw/Uk+A2BWxaS8AZVEkGpEGx56xo+qfFQQx+TLPTqomBIqiKIqiKIqiqGuq1radrH1dCJ/b5V5v6EIIzd37UifYPv380Ju1bFx8oVvkBAcqq4Uoh/GZxty4+Yxilke8ljG3jj6T+4184rVbiHLYvaa7ubX3hd3GMGbZxttPHKwDHFDO4uyshDKO1/yxIvN4o/5YBngpXtOY5RGvZcyy8fVpM3YExp46O2Z5xWsVs9ziNYpZjvGaxNz4+4amzn2CKfPIiFk5vhmn6lKFco43eyHKPd7Ma1OBeLP+XSXizQlAab7EzyYJPVQo3uQ2Kje+tE5tYV84ftz//rLZ2UzQKN6kdprZ0OQrq/NA/hOqZLwpPVU43tltVTreuTGreLwze8tqMWfG3KcAO7/xxQ9AVeKdcQ5Vijc6JdWKN3YQbWXf4Nk89m2sKsYbNQ1VHV/EQNoF+CZj1tTVHA+hVK0vTUUTvn0oWLodF+pyvEV9Q+HZQrw4wYLx/om5n9zFXY3xnQ9xuI81vumr+E7CPuJG/XwItepmG/MkWY8swVrHmrDwAggQIECAAAECBAgQIECAAAECBAgQIECAAAECdKrRFzmP9Txfb0QMEOCVAVdjB/cV3xcTMUCAAAECBAgQIECAAAECBAgQIECAAAECBAgQ4Kl4X5w9wZeRg68Vl9wDmwTgwmq1sNsMEQMECBAgQIAAAQIECBAgQIAAAQIECBAgQIAAAQIECBAgQIAAAQIECBAgQIAAAWbXN67WvCHpsDJnAAAAAElFTkSuQmCC');
UPDATE projects SET requirements_json = json_set(requirements_json, '$.features[1].files', json('["livetestsite0", "livetestsite1", "livetestsite2", "livetestsite3"]')) WHERE id = 'livetestproject' AND json_extract(requirements_json, '$.features[1].id') = 'site-photos' AND json_array_length(requirements_json, '$.features[1].files') = 0;
UPDATE projects SET shared_requirements_json = json_set(shared_requirements_json, '$.features[1].files', json('["livetestsite0", "livetestsite1", "livetestsite2", "livetestsite3"]')) WHERE id = 'livetestproject' AND json_extract(shared_requirements_json, '$.features[1].id') = 'site-photos' AND json_array_length(shared_requirements_json, '$.features[1].files') = 0;
UPDATE projects SET approved_requirements_json = json_set(approved_requirements_json, '$.features[1].files', json('["livetestsite0", "livetestsite1", "livetestsite2", "livetestsite3"]')) WHERE id = 'livetestproject' AND json_extract(approved_requirements_json, '$.features[1].id') = 'site-photos' AND json_array_length(approved_requirements_json, '$.features[1].files') = 0;
