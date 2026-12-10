START TRANSACTION READ ONLY;

SELECT sourceDigest, approvalDigest, totals, createdAt FROM LegacyImportBatch WHERE id = 1;
SELECT action, metadata, createdAt FROM AuditLog
WHERE actor = 'MIGRATION' AND action = 'LEGACY_IMPORT';

SELECT (SELECT COUNT(*) FROM Player) AS players,
       (SELECT COUNT(*) FROM DepositTransaction) AS topUps,
       (SELECT COUNT(*) FROM MabarSession) AS sessions,
       (SELECT COUNT(*) FROM MabarDetail) AS mabarRows,
       (SELECT COUNT(*) FROM CashTransaction WHERE type = 'OUT') AS expenses,
       (SELECT COUNT(*) FROM LegacyImportRow WHERE batchId = 1) AS sourceRows;

SELECT sheet, disposition, COUNT(*) AS sourceRows
FROM LegacyImportRow WHERE batchId = 1 GROUP BY sheet, disposition ORDER BY sheet, disposition;

SELECT type, category, COUNT(*) AS transactionCount, SUM(amount) AS amount
FROM CashTransaction GROUP BY type, category ORDER BY type, category;

WITH top_ups AS (
  SELECT playerId, SUM(amount) AS amount FROM DepositTransaction GROUP BY playerId
), deposit_use AS (
  SELECT d.playerId, SUM(d.amount) AS amount
  FROM MabarDetail d JOIN MabarSession s ON s.id = d.sessionId
  WHERE s.paymentMethod = 'DEPOSIT' GROUP BY d.playerId
), player_ledger AS (
  SELECT p.name, COALESCE(t.amount, 0) AS topUp, COALESCE(u.amount, 0) AS depositUsage
  FROM Player p LEFT JOIN top_ups t ON t.playerId = p.id LEFT JOIN deposit_use u ON u.playerId = p.id
)
SELECT name, topUp, depositUsage, topUp - depositUsage AS balance, GREATEST(depositUsage - topUp, 0) AS arrears
FROM player_ledger ORDER BY name;

WITH player_movements AS (
  SELECT playerId, amount FROM DepositTransaction
  UNION ALL
  SELECT d.playerId, -d.amount FROM MabarDetail d JOIN MabarSession s ON s.id = d.sessionId
  WHERE s.paymentMethod = 'DEPOSIT'
), balances AS (
  SELECT playerId, SUM(amount) AS balance FROM player_movements GROUP BY playerId
)
SELECT COALESCE(SUM(balance), 0) AS totalPlayerBalance,
       COALESCE(SUM(GREATEST(-balance, 0)), 0) AS totalArrears,
       COUNT(CASE WHEN balance < 0 THEN 1 END) AS playersInArrears,
       (SELECT COALESCE(SUM(CASE WHEN type = 'IN' THEN amount ELSE -amount END), 0) FROM CashTransaction) AS cashBalance
FROM balances;

WITH session_charges AS (
  SELECT sessionId, SUM(amount) AS amount FROM MabarDetail GROUP BY sessionId
)
SELECT 'TOP_UP_RECEIPT_MISMATCH' AS finding, d.id AS sourceId
FROM DepositTransaction d LEFT JOIN CashTransaction c ON c.depositId = d.id
WHERE c.id IS NULL OR c.type <> 'IN' OR c.category <> 'DEPOSIT'
   OR c.amount <> d.amount OR c.transactionDate <> d.transactionDate
UNION ALL
SELECT 'CASH_SESSION_RECEIPT_MISMATCH', s.id
FROM MabarSession s LEFT JOIN session_charges a ON a.sessionId = s.id
LEFT JOIN CashTransaction c ON c.sessionId = s.id
WHERE s.paymentMethod = 'CASH' AND (c.id IS NULL OR a.amount IS NULL OR c.type <> 'IN'
   OR c.category <> 'CASH_MABAR' OR c.amount <> a.amount OR c.transactionDate <> s.sessionDate)
UNION ALL
SELECT 'DEPOSIT_SESSION_HAS_CASH_RECEIPT', s.id
FROM MabarSession s JOIN CashTransaction c ON c.sessionId = s.id WHERE s.paymentMethod = 'DEPOSIT';

ROLLBACK;
