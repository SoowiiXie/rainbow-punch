// 測試共用：把隊員的賽務資料補到可以報名賽事的程度（合成資料，只補空白欄位，不覆蓋既有內容）。
export function completeRaceData(db, where = '1') {
  const id = "lower(hex(randomblob(4))||'-0000-4000-8000-'||hex(randomblob(6)))";
  db.exec(`INSERT INTO member_profiles(member_id,created_at,updated_at) SELECT id,'t','t' FROM dispatch_members m WHERE NOT EXISTS (SELECT 1 FROM member_profiles p WHERE p.member_id=m.id) AND (${where});
    UPDATE dispatch_members AS m SET name='合成姓名' WHERE name='' AND (${where});
    UPDATE member_profiles SET nationality=COALESCE(nationality,'TW'),sex=COALESCE(sex,'female'),birthday=COALESCE(birthday,'1990-01-01'),contact=COALESCE(contact,'0900000000'),
      emergency_contact_name=COALESCE(emergency_contact_name,'合成聯絡人'),emergency_contact_phone=COALESCE(emergency_contact_phone,'0911000000'),
      national_id=COALESCE(national_id,'A123456789'),address=COALESCE(address,'合成地址') WHERE member_id IN (SELECT id FROM dispatch_members m WHERE ${where});
    ${['athlete', 'id_front', 'id_back'].map(kind => `INSERT INTO member_race_attachments(id,member_id,kind,object_key,filename,content_type,size,uploaded_by,created_at,updated_at)
      SELECT ${id},id,'${kind}','race-attachments/members/synthetic-'||hex(randomblob(6))||'.png','a.png','image/png',9,'synthetic','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z' FROM dispatch_members m
      WHERE NOT EXISTS (SELECT 1 FROM member_race_attachments a WHERE a.member_id=m.id AND a.kind='${kind}' AND a.status='active') AND (${where});`).join('\n')}`);
}
