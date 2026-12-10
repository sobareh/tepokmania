CREATE DATABASE IF NOT EXISTS tepokmania_test CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_cs;
CREATE DATABASE IF NOT EXISTS tepokmania_e2e CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_cs;
GRANT ALL ON tepokmania_test.* TO 'tepokmania'@'%';
GRANT ALL ON tepokmania_e2e.* TO 'tepokmania'@'%';
