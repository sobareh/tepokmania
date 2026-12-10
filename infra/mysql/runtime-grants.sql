-- Run via the local root socket after creation of the Prisma tables.
GRANT SELECT, INSERT ON tepokmania_prod.Player TO 'tepokmania_runtime'@'%';
GRANT SELECT, INSERT ON tepokmania_prod.DepositTransaction TO 'tepokmania_runtime'@'%';
GRANT SELECT, INSERT ON tepokmania_prod.MabarSession TO 'tepokmania_runtime'@'%';
GRANT SELECT, INSERT ON tepokmania_prod.MabarDetail TO 'tepokmania_runtime'@'%';
GRANT SELECT, INSERT ON tepokmania_prod.CashTransaction TO 'tepokmania_runtime'@'%';
GRANT SELECT ON tepokmania_prod.BalanceAdjustment TO 'tepokmania_runtime'@'%';
GRANT SELECT ON tepokmania_prod.Setting TO 'tepokmania_runtime'@'%';
GRANT INSERT ON tepokmania_prod.AuditLog TO 'tepokmania_runtime'@'%';
GRANT SELECT, INSERT, UPDATE (result) ON tepokmania_prod.IdempotencyRecord TO 'tepokmania_runtime'@'%';
GRANT SELECT, INSERT, DELETE ON tepokmania_prod.PinRateLimit TO 'tepokmania_runtime'@'%';
GRANT SELECT, UPDATE (id) ON tepokmania_prod.PinRateLimitLock TO 'tepokmania_runtime'@'%';

GRANT SELECT, INSERT ON tepokmania_prod.Player TO 'tepokmania_import'@'%';
GRANT SELECT, INSERT ON tepokmania_prod.DepositTransaction TO 'tepokmania_import'@'%';
GRANT SELECT, INSERT ON tepokmania_prod.MabarSession TO 'tepokmania_import'@'%';
GRANT SELECT, INSERT ON tepokmania_prod.MabarDetail TO 'tepokmania_import'@'%';
GRANT SELECT, INSERT ON tepokmania_prod.CashTransaction TO 'tepokmania_import'@'%';
GRANT SELECT, INSERT ON tepokmania_prod.AuditLog TO 'tepokmania_import'@'%';
GRANT SELECT ON tepokmania_prod.IdempotencyRecord TO 'tepokmania_import'@'%';
GRANT SELECT, INSERT ON tepokmania_prod.LegacyImportBatch TO 'tepokmania_import'@'%';
GRANT SELECT, INSERT ON tepokmania_prod.LegacyImportRow TO 'tepokmania_import'@'%';
