-- Run via the local root socket on the approved Tepokmania instance.
-- Substitute securely generated hexadecimal passwords in a private copy.
CREATE DATABASE tepokmania_prod CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_cs;

CREATE USER 'tepokmania_ddl'@'%' IDENTIFIED BY '__DDL_PASSWORD__' REQUIRE SSL;
CREATE USER 'tepokmania_import'@'%' IDENTIFIED BY '__IMPORT_PASSWORD__' REQUIRE SSL;
CREATE USER 'tepokmania_runtime'@'%' IDENTIFIED BY '__RUNTIME_PASSWORD__' REQUIRE SSL WITH MAX_USER_CONNECTIONS 40;
CREATE USER 'tepokmania_backup'@'%' IDENTIFIED BY '__BACKUP_PASSWORD__' REQUIRE SSL;

GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, DROP, INDEX, REFERENCES
ON tepokmania_prod.* TO 'tepokmania_ddl'@'%';
GRANT SELECT ON tepokmania_prod.* TO 'tepokmania_backup'@'%';
