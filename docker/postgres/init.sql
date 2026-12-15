-- Runs once, when the local volume is first created. `lamp` (development) is created
-- by POSTGRES_DB; the test suites use their own databases so they never touch it, and
-- each other's: `lamp_test` for the pipeline, `lamp_api_test` for the API.
CREATE DATABASE lamp_test OWNER lamp;
CREATE DATABASE lamp_api_test OWNER lamp;
