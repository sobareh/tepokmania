CREATE TABLE `BalanceAdjustment` (
    `id` CHAR(36) NOT NULL,
    `auditId` CHAR(36) NOT NULL,
    `playerId` CHAR(36) NOT NULL,
    `amount` BIGINT NOT NULL,
    `adjustmentDate` DATE NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (`id`),
    UNIQUE KEY `BalanceAdjustment_auditId_playerId_key` (`auditId`, `playerId`),
    KEY `BalanceAdjustment_playerId_adjustmentDate_createdAt_idx` (`playerId`, `adjustmentDate`, `createdAt`),
    CONSTRAINT `BalanceAdjustment_amount_nonzero` CHECK (`amount` <> 0),
    CONSTRAINT `BalanceAdjustment_auditId_fkey` FOREIGN KEY (`auditId`) REFERENCES `AuditLog` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT `BalanceAdjustment_playerId_fkey` FOREIGN KEY (`playerId`) REFERENCES `Player` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
