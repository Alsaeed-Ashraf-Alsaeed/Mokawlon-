-- منصة مقاولون
-- Local development only. Production sets these from sops with the same
-- statements — which is why bootstrap.sql creates the roles without passwords
-- and no secret ever reaches git.
ALTER ROLE mokawlon_owner PASSWORD 'dev';
ALTER ROLE mokawlon_app   PASSWORD 'dev';
ALTER ROLE mokawlon_ro    PASSWORD 'dev';
ALTER ROLE mokawlon_worker PASSWORD 'dev';
