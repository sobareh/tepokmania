CREATE TABLE `LegacyImportBatch` (
    `id` TINYINT UNSIGNED NOT NULL,
    `sourceDigest` CHAR(64) NOT NULL,
    `approvalDigest` CHAR(64) NOT NULL,
    `totals` JSON NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (`id`),
    CONSTRAINT `LegacyImportBatch_singleton` CHECK (`id` = 1)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `LegacyImportRow` (
    `key` CHAR(64) NOT NULL,
    `batchId` TINYINT UNSIGNED NOT NULL,
    `sheet` VARCHAR(32) NOT NULL,
    `rowNumber` INTEGER NOT NULL,
    `digest` CHAR(64) NOT NULL,
    `disposition` VARCHAR(16) NOT NULL,
    `entityType` VARCHAR(32) NULL,
    `entityId` CHAR(36) NULL,
    PRIMARY KEY (`key`),
    UNIQUE KEY `LegacyImportRow_batchId_sheet_rowNumber_key` (`batchId`, `sheet`, `rowNumber`),
    CONSTRAINT `LegacyImportRow_batchId_fkey` FOREIGN KEY (`batchId`) REFERENCES `LegacyImportBatch` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
