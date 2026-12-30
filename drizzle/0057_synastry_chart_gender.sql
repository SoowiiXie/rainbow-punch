-- 自願記錄的排盤性別，與會員主檔性別分開；舊資料維持 NULL。
ALTER TABLE synastry_profiles ADD COLUMN chart_gender TEXT CHECK (chart_gender IN ('male','female'));
