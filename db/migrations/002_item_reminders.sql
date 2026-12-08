ALTER TABLE items
    MODIFY COLUMN status ENUM(
        'PENDING',
        'VALIDATED',
        'TO_CORRECT',
        'CLAIMED',
        'RECOVERED',
        'ARCHIVED',
        'DELETED'
    ) DEFAULT 'PENDING';

SET @has_reminder_sent = (
    SELECT COUNT(*)
    FROM information_schema.columns
    WHERE table_schema = DATABASE()
      AND table_name = 'items'
      AND column_name = 'reminder_sent'
);

SET @add_reminder_sent = IF(
    @has_reminder_sent = 0,
    'ALTER TABLE items ADD COLUMN reminder_sent BOOLEAN DEFAULT FALSE',
    'SELECT 1'
);

PREPARE add_reminder_sent_statement FROM @add_reminder_sent;
EXECUTE add_reminder_sent_statement;
DEALLOCATE PREPARE add_reminder_sent_statement;
