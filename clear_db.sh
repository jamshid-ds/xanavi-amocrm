#!/bin/bash
# Clear all data from SQLite database

sqlite3 main.db <<'SQL'
DELETE FROM call_quality_scores;
DELETE FROM dynamic_column_values;
DELETE FROM analysis_tasks;
DELETE FROM instagram_chats;
DELETE FROM calls;
DELETE FROM dynamic_columns;
DELETE FROM users;
VACUUM;

SELECT '✅ Database cleared!';
SELECT '';
SELECT 'Remaining counts:';
SELECT 'Users: ' || COUNT(*) FROM users;
SELECT 'Calls: ' || COUNT(*) FROM calls;
SELECT 'Dynamic columns: ' || COUNT(*) FROM dynamic_columns;
SELECT 'Column values: ' || COUNT(*) FROM dynamic_column_values;
SELECT 'Analysis tasks: ' || COUNT(*) FROM analysis_tasks;
SELECT 'Instagram chats: ' || COUNT(*) FROM instagram_chats;
SELECT 'Quality scores: ' || COUNT(*) FROM call_quality_scores;
SQL
