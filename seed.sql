-- ------------------------------------------------------------------
-- Seed data: default admin + a demo tournament
-- Run with: npm run seed
-- Default admin login:  alan / alanlam1129
-- ------------------------------------------------------------------

-- 1) 預設管理員（INSERT OR IGNORE：已存在則跳過，避免 OR REPLACE 刪除
--    被報名紀錄參照的使用者而觸發 FOREIGN KEY 錯誤）
DELETE FROM tournaments WHERE title = 'Welcome Cup 2026';
INSERT OR IGNORE INTO users (username, member_id, password_hash, role)
VALUES ('alan', 'alan', 'alanlam1129', 'admin');

-- 2) 示範賽事（由預設管理員建立）
INSERT INTO tournaments (title, type, max_team_members, status, created_by)
SELECT 'Welcome Cup 2026', 'individual', 1, 'registration', id FROM users WHERE username = 'alan';