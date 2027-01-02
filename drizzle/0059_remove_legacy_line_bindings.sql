-- 舊 Bot 綁定已停用；保留網站 LINE 登入與聯絡 ID。
DROP TABLE IF EXISTS line_bindings;
DELETE FROM audit_log WHERE action='line_binding.removed';
