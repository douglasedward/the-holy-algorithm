-- Runs once, when the local volume is first created. `lamp` (development) is created
-- by POSTGRES_DB; the test suites use their own database so they never touch it.
CREATE DATABASE lamp_test OWNER lamp;
