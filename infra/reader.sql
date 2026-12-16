-- Executed once by the PostgreSQL image on an empty volume.
DO $$
BEGIN
    EXECUTE format('CREATE ROLE atlas_reader LOGIN PASSWORD %L',
                   trim(pg_read_file('/run/secrets/reader')));
END $$;
ALTER ROLE atlas_reader SET default_transaction_read_only = on;
