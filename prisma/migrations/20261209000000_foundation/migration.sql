-- CreateTable
CREATE TABLE `Player` (
    `id` CHAR(36) NOT NULL,
    `name` VARCHAR(80) NOT NULL,
    `normalizedName` VARCHAR(120) NOT NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Player_normalizedName_key`(`normalizedName`),
    INDEX `Player_isActive_normalizedName_idx`(`isActive`, `normalizedName`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `MabarSession` (
    `id` CHAR(36) NOT NULL,
    `sessionDate` DATE NOT NULL,
    `paymentMethod` ENUM('DEPOSIT', 'CASH') NOT NULL,
    `pricePerShuttle` BIGINT NULL,
    `legacyReference` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `MabarSession_sessionDate_createdAt_idx`(`sessionDate`, `createdAt`),
    INDEX `MabarSession_legacyReference_idx`(`legacyReference`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `MabarDetail` (
    `id` CHAR(36) NOT NULL,
    `sessionId` CHAR(36) NOT NULL,
    `playerId` CHAR(36) NOT NULL,
    `quantity` INTEGER NULL,
    `amount` BIGINT NOT NULL,

    INDEX `MabarDetail_playerId_idx`(`playerId`),
    UNIQUE INDEX `MabarDetail_sessionId_playerId_key`(`sessionId`, `playerId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `DepositTransaction` (
    `id` CHAR(36) NOT NULL,
    `playerId` CHAR(36) NOT NULL,
    `amount` BIGINT NOT NULL,
    `transactionDate` DATE NOT NULL,
    `idempotencyKey` CHAR(36) NOT NULL,
    `legacySourceKey` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `DepositTransaction_idempotencyKey_key`(`idempotencyKey`),
    UNIQUE INDEX `DepositTransaction_legacySourceKey_key`(`legacySourceKey`),
    INDEX `DepositTransaction_playerId_transactionDate_createdAt_idx`(`playerId`, `transactionDate`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CashTransaction` (
    `id` CHAR(36) NOT NULL,
    `type` ENUM('IN', 'OUT') NOT NULL,
    `category` ENUM('DEPOSIT', 'CASH_MABAR', 'SHUTTLECOCK', 'OPERASIONAL', 'OTHER') NOT NULL,
    `amount` BIGINT NOT NULL,
    `transactionDate` DATE NOT NULL,
    `description` VARCHAR(200) NOT NULL,
    `depositId` CHAR(36) NULL,
    `sessionId` CHAR(36) NULL,
    `legacySourceKey` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `CashTransaction_depositId_key`(`depositId`),
    UNIQUE INDEX `CashTransaction_sessionId_key`(`sessionId`),
    UNIQUE INDEX `CashTransaction_legacySourceKey_key`(`legacySourceKey`),
    INDEX `CashTransaction_transactionDate_type_idx`(`transactionDate`, `type`),
    INDEX `CashTransaction_type_idx`(`type`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Setting` (
    `key` VARCHAR(64) NOT NULL,
    `value` BIGINT NOT NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AuditLog` (
    `id` CHAR(36) NOT NULL,
    `actor` ENUM('ADMIN_PIN', 'MIGRATION') NOT NULL,
    `action` VARCHAR(50) NOT NULL,
    `entityType` VARCHAR(50) NOT NULL,
    `entityId` CHAR(36) NOT NULL,
    `metadata` JSON NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `AuditLog_entityType_entityId_idx`(`entityType`, `entityId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `IdempotencyRecord` (
    `key` CHAR(36) NOT NULL,
    `fingerprint` CHAR(64) NOT NULL,
    `result` JSON NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `PinRateLimit` (
    `id` CHAR(36) NOT NULL,
    `clientKey` CHAR(64) NOT NULL,
    `expiresAt` DATETIME(3) NOT NULL,

    INDEX `PinRateLimit_expiresAt_idx`(`expiresAt`),
    INDEX `PinRateLimit_clientKey_expiresAt_idx`(`clientKey`, `expiresAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `PinRateLimitLock` (
    `id` INTEGER NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `MabarDetail` ADD CONSTRAINT `MabarDetail_sessionId_fkey` FOREIGN KEY (`sessionId`) REFERENCES `MabarSession`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MabarDetail` ADD CONSTRAINT `MabarDetail_playerId_fkey` FOREIGN KEY (`playerId`) REFERENCES `Player`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DepositTransaction` ADD CONSTRAINT `DepositTransaction_playerId_fkey` FOREIGN KEY (`playerId`) REFERENCES `Player`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CashTransaction` ADD CONSTRAINT `CashTransaction_depositId_fkey` FOREIGN KEY (`depositId`) REFERENCES `DepositTransaction`(`id`);

-- AddForeignKey
ALTER TABLE `CashTransaction` ADD CONSTRAINT `CashTransaction_sessionId_fkey` FOREIGN KEY (`sessionId`) REFERENCES `MabarSession`(`id`);

-- Ledger constraints supplement the Prisma schema.
ALTER TABLE `Player` MODIFY `normalizedName` VARCHAR(120) COLLATE utf8mb4_bin NOT NULL;
ALTER TABLE `MabarSession` ADD CONSTRAINT `MabarSession_positive_price` CHECK (`pricePerShuttle` IS NULL OR `pricePerShuttle` > 0);
ALTER TABLE `MabarDetail` ADD CONSTRAINT `MabarDetail_positive_values` CHECK (`amount` > 0 AND (`quantity` IS NULL OR `quantity` > 0));
ALTER TABLE `DepositTransaction` ADD CONSTRAINT `DepositTransaction_positive_amount` CHECK (`amount` > 0);
ALTER TABLE `CashTransaction` ADD CONSTRAINT `CashTransaction_positive_amount` CHECK (`amount` > 0);
ALTER TABLE `CashTransaction` ADD CONSTRAINT `CashTransaction_category_direction` CHECK (
    (`type` = 'IN' AND `category` = 'DEPOSIT' AND `depositId` IS NOT NULL AND `sessionId` IS NULL)
    OR (`type` = 'IN' AND `category` = 'CASH_MABAR' AND `depositId` IS NULL AND `sessionId` IS NOT NULL)
    OR (`type` = 'OUT' AND `category` IN ('SHUTTLECOCK', 'OPERASIONAL', 'OTHER') AND `depositId` IS NULL AND `sessionId` IS NULL)
);
ALTER TABLE `Setting` ADD CONSTRAINT `Setting_positive_tariff` CHECK (`key` <> 'price_per_shuttle' OR `value` BETWEEN 1 AND 1000000);

INSERT INTO `Setting` (`key`, `value`, `updatedAt`) VALUES ('price_per_shuttle', 4500, UTC_TIMESTAMP(3));
INSERT INTO `PinRateLimitLock` (`id`) VALUES (1);
