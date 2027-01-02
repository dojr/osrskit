-- 1 for those that were uploaded on the site, as there can only be so many.
ALTER TABLE screenshots ADD COLUMN uploaded INTEGER NOT NULL DEFAULT 0;
CREATE INDEX screenshots_uploaded ON screenshots (user_id) WHERE uploaded = 1;

-- What the automatic check made of a picture: "pass", or "review" if someone has
-- to look at it before others may see it. Empty for those it has not looked at,
-- which are the ones that did not come from the site.
ALTER TABLE screenshots ADD COLUMN verdict TEXT;
-- Its scores as JSON, to adjust the limits by. Empty if it could not look.
ALTER TABLE screenshots ADD COLUMN scores TEXT;

-- How many pictures were checked for someone on a day, such as "2026-12-27", as
-- deleting them makes room for more but does not undo that.
ALTER TABLE users ADD COLUMN scan_day TEXT;
ALTER TABLE users ADD COLUMN scans INTEGER NOT NULL DEFAULT 0;
