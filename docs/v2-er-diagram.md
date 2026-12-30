# 資料庫 ER 圖

本檔由 `node scripts/schema/er-diagram.mjs` 依 `drizzle/` 的 migration 產生，**請勿手動修改**；`npm test` 會檢查是否與 schema 一致。
目前最新 migration：`0058_synastry_ziwei_cache.sql`，共 66 張資料表（不含 D1 自己的 `d1_migrations`）。欄位意義與設計理由見 [v2-stage7-database.md](archive/v2-stage7-database.md) 與 [v2-architecture.md](v2-architecture.md)。

圖例：`||` 必填、`|o` 可空、`o{` 零或多筆、`o|` 最多一筆；線上文字是外鍵欄位。PK 主鍵（多欄同時標示為複合主鍵）、FK 外鍵、UK 單欄唯一。

## 全部關聯

```mermaid
erDiagram
  accounts ||--o| account_line_logins : account_id
  accounts ||--o{ account_password_resets : account_id
  accounts ||--o{ account_roles : account_id
  dispatch_members |o--o| accounts : member_id
  activity_categories |o--o{ activities : category_id
  activity_registrations ||--o{ activity_order_lines : activity_id
  fee_activity_items ||--o{ activity_order_lines : item_id
  activity_registrations ||--o{ activity_order_lines : member_id
  fee_activity_item_sizes |o--o{ activity_order_lines : size_id
  activity_registrations ||--o{ activity_registration_changes : activity_id
  accounts |o--o{ activity_registration_changes : actor_account_id
  activity_registrations ||--o{ activity_registration_changes : member_id
  activities ||--o{ activity_registrations : activity_id
  fee_activity_options |o--o{ activity_registrations : fee_option_id
  dispatch_members ||--o{ activity_registrations : member_id
  accounts |o--o{ activity_registrations : updated_by_account_id
  accounts ||--o{ ai_connections : account_id
  activities |o--o{ content_translations : activity_id
  notices |o--o{ content_translations : notice_id
  accounts |o--o{ content_translations : requested_by
  dispatch_practices ||--o{ dispatch_boats : practice_id
  dispatch_boats |o--o{ dispatch_publications : boat_id
  activities ||--o| fee_activities : activity_id
  fee_items |o--o| fee_activities : fee_id
  fee_activity_items ||--o{ fee_activity_item_sizes : item_id
  fee_activities ||--o{ fee_activity_items : activity_id
  fee_activities ||--o{ fee_activity_options : activity_id
  fee_items ||--o{ fee_entries : fee_id
  dispatch_members ||--o{ fee_entries : member_id
  fee_methods |o--o{ fee_entries : payment_method_id
  accounts |o--o{ fee_entry_changes : actor_account_id
  fee_items ||--o{ fee_entry_changes : fee_id
  dispatch_members ||--o{ fee_entry_changes : member_id
  fee_items ||--o| fee_seasons : fee_id
  seasons ||--o| fee_seasons : season_id
  dispatch_members ||--o| line_bindings : member_id
  member_claim_links |o--o{ line_registrations : claim_id
  registration_links |o--o{ line_registrations : invite_id
  accounts |o--o| match_access : account_id
  accounts ||--o{ match_hidden : account_id
  accounts ||--o{ match_hidden : target_id
  match_profiles ||--o{ match_pairs : high_id
  match_profiles ||--o{ match_pairs : low_id
  accounts |o--o| match_people : account_id
  match_profiles |o--o| match_photos : account_id
  match_people |o--o| match_profiles : account_id
  match_profiles ||--o{ match_swipes : account_id
  match_people ||--o{ match_swipes : target_id
  accounts |o--o{ member_claim_links : account_id
  dispatch_members ||--o{ member_claim_links : member_id
  dispatch_members ||--o| member_profiles : member_id
  dispatch_members ||--o{ member_race_attachments : member_id
  dispatch_members ||--o{ member_tag_links : member_id
  member_tags ||--o{ member_tag_links : tag_id
  accounts ||--o{ notifications : account_id
  dispatch_members ||--o{ practice_attendance : member_id
  practice_days ||--o{ practice_attendance : practice_day_id
  accounts |o--o{ practice_attendance : updated_by_account_id
  accounts |o--o{ practice_days : attendance_finalized_by
  seasons ||--o{ practice_days : season_id
  accounts |o--o{ practice_intention_exceptions : granted_by_account_id
  dispatch_members ||--o{ practice_intention_exceptions : member_id
  practice_days ||--o{ practice_intention_exceptions : practice_day_id
  dispatch_members ||--o{ practice_intentions : member_id
  practice_days ||--o{ practice_intentions : practice_day_id
  accounts |o--o{ practice_intentions : updated_by_account_id
  accounts ||--o{ privacy_acknowledgements : account_id
  accounts ||--o{ push_subscriptions : account_id
  race_entries ||--o{ race_attachments : entry_id
  race_fields |o--o{ race_attachments : field_id
  dispatch_members ||--o{ race_entries : member_id
  race_events ||--o{ race_entries : race_id
  activities |o--o| race_events : activity_id
  race_entries ||--o{ race_field_values : entry_id
  race_fields ||--o{ race_field_values : field_id
  race_events ||--o{ race_fields : race_id
  dispatch_members |o--o{ race_file_deletions : member_id
  dispatch_members ||--o{ race_links : member_id
  race_events ||--o{ race_links : race_id
  accounts ||--o{ race_officers : account_id
  race_events ||--o{ race_officers : race_id
  dispatch_boats |o--o{ row_routes : boat_id
  accounts |o--o{ row_routes : uploaded_by_account_id
  accounts ||--o{ sessions : account_id
  accounts ||--o| synastry_profiles : account_id
  dispatch_members ||--o{ synastry_profiles : member_id
```

沒有外鍵的資料表：`audit_log`、`feedback`、`login_limits`、`match_settings`、`notice_categories`、`river_cameras`、`site_settings`。

## 1. 帳號、登入與權限

負責人：阿水。

```mermaid
erDiagram
  accounts {
    text id PK
    text username UK
    text position
    integer active
    text password_hash
    integer must_change
    integer auth_version
    integer version
    text created_at "可空"
    text updated_at "可空"
    text role
    text member_id FK, UK "可空"
    text avatar
  }
  account_roles {
    text account_id PK, FK
    text role_code PK
  }
  sessions {
    text token_hash PK
    text account_id FK
    integer auth_version
    integer expires_at
  }
  account_password_resets {
    text token_hash PK
    text account_id FK
    text line_sub
    integer auth_version
    integer expires_at
  }
  login_limits {
    text scope PK
    integer attempts
    integer until
  }
  account_line_logins {
    text account_id PK, FK
    text line_sub UK
    text line_name "可空"
    text linked_at
    text line_picture "可空"
  }
  line_bindings {
    text line_user_id PK
    text member_id FK, UK
    text bound_at
    text display_name "可空"
    text picture_url "可空"
  }
  registration_links {
    text id PK
    text token_hash UK
    text expires_at
    text revoked_at "可空"
    text created_by
    text created_at
  }
  ai_connections {
    text id PK
    text account_id FK
    integer auth_version
    text client_name
    text client_hash
    text redirect_uri
    text code_hash UK "可空"
    text code_challenge "可空"
    integer code_expires_at "可空"
    text access_hash UK "可空"
    integer access_expires_at "可空"
    text refresh_hash UK "可空"
    text previous_refresh_hash UK "可空"
    integer previous_expires_at "可空"
    text created_at
    text last_used_at "可空"
  }
  line_registrations {
    text token_hash PK
    text line_sub
    text line_name "可空"
    text line_picture "可空"
    text claim_id FK "可空"
    integer expires_at
    text invite_id FK "可空"
  }
  privacy_acknowledgements {
    text account_id PK, FK
    text version PK
    text language
    text acknowledged_at
  }
  accounts ||--o{ account_roles : account_id
  accounts ||--o{ sessions : account_id
  accounts ||--o{ account_password_resets : account_id
  accounts ||--o| account_line_logins : account_id
  accounts ||--o{ ai_connections : account_id
  registration_links |o--o{ line_registrations : invite_id
  accounts ||--o{ privacy_acknowledgements : account_id
```

| 資料表 | 對外的外鍵（刪除時） | 唯一鍵與索引（自動的主鍵索引除外） |
| --- | --- | --- |
| `accounts` | member_id → dispatch_members.id（RESTRICT） | 唯一（member_id）<br>唯一（username） |
| `account_roles` | account_id → accounts.id（CASCADE） | — |
| `sessions` | account_id → accounts.id（CASCADE） | 索引（account_id） |
| `account_password_resets` | account_id → accounts.id（CASCADE） | — |
| `login_limits` | — | — |
| `account_line_logins` | account_id → accounts.id（CASCADE） | 唯一（line_sub） |
| `line_bindings` | member_id → dispatch_members.id（CASCADE） | 唯一（member_id） |
| `registration_links` | — | 唯一（運算式），部分索引<br>唯一（token_hash） |
| `ai_connections` | account_id → accounts.id（CASCADE） | 索引（account_id）<br>唯一（code_hash）<br>唯一（access_hash）<br>唯一（refresh_hash）<br>唯一（previous_refresh_hash） |
| `line_registrations` | claim_id → member_claim_links.id（CASCADE）<br>invite_id → registration_links.id（CASCADE） | — |
| `privacy_acknowledgements` | account_id → accounts.id（CASCADE） | — |

## 2. 隊員主檔

負責人：阿水。

```mermaid
erDiagram
  dispatch_members {
    text id PK
    text name
    text nickname
    real weight "可空"
    text preference
    integer active
    text notes
    integer version
    integer serial_no UK "可空"
    text updated_at "可空"
    text line_contact_id "可空"
    text instagram_account "可空"
  }
  member_profiles {
    text member_id PK, FK
    text contact "可空"
    text emergency_contact_name "可空"
    text emergency_contact_phone "可空"
    text birthday "可空"
    text notes "可空"
    integer version
    text created_at
    text updated_at
    text national_id "可空"
    text nationality "可空"
    text sex "可空"
    text address "可空"
    text race_data_retention "可空"
    text race_data_clear_due_at "可空"
    text race_data_clear_scope "可空"
    text race_data_cleared_at "可空"
  }
  member_race_attachments {
    text id PK
    text member_id FK
    text object_key UK
    text filename
    text content_type
    integer size
    text status
    text uploaded_by
    text created_at
    text updated_at
    text deleted_at "可空"
    text kind
  }
  race_file_deletions {
    text object_key PK
    text member_id FK "可空"
    text requested_at
    integer attempts
    text last_failed_at "可空"
  }
  member_claim_links {
    text id PK
    text token_hash UK
    text member_id FK
    text expires_at
    text revoked_at "可空"
    text used_at "可空"
    text account_id FK "可空"
    text created_by
    text created_at
  }
  member_tags {
    text id PK
    text name
    text name_key UK
    text color
    integer active
    integer version
    text created_at
    text updated_at
  }
  member_tag_links {
    text tag_id PK, FK
    text member_id PK, FK
  }
  dispatch_members ||--o| member_profiles : member_id
  dispatch_members ||--o{ member_race_attachments : member_id
  dispatch_members |o--o{ race_file_deletions : member_id
  dispatch_members ||--o{ member_claim_links : member_id
  dispatch_members ||--o{ member_tag_links : member_id
  member_tags ||--o{ member_tag_links : tag_id
```

| 資料表 | 對外的外鍵（刪除時） | 唯一鍵與索引（自動的主鍵索引除外） |
| --- | --- | --- |
| `dispatch_members` | — | 唯一（serial_no） |
| `member_profiles` | member_id → dispatch_members.id（CASCADE） | 索引（race_data_clear_due_at），部分索引 |
| `member_race_attachments` | member_id → dispatch_members.id（RESTRICT） | 唯一（member_id, kind），部分索引<br>唯一（object_key） |
| `race_file_deletions` | member_id → dispatch_members.id（SET NULL） | — |
| `member_claim_links` | account_id → accounts.id（SET NULL）<br>member_id → dispatch_members.id（CASCADE） | 唯一（member_id），部分索引<br>唯一（token_hash） |
| `member_tags` | — | 唯一（name_key） |
| `member_tag_links` | member_id → dispatch_members.id（CASCADE）<br>tag_id → member_tags.id（CASCADE） | 索引（member_id, tag_id） |

## 3. 賽季、意願與出席

負責人：陳龍。

```mermaid
erDiagram
  seasons {
    text id PK
    text name
    text start_date
    text end_date
    text status
    text default_open_at "可空"
    text deadline_rule_json
    text notes
    integer version
    text created_at
    text updated_at
  }
  practice_days {
    text id PK
    text season_id FK
    text practice_date UK
    text venue
    text notes
    text status
    text registration_mode
    text opens_at "可空"
    text closes_at
    integer version
    text created_at
    text updated_at
    text attendance_finalized_at "可空"
    text attendance_finalized_by FK "可空"
    integer attendance_version
    text auto_notify_from "可空"
  }
  practice_intentions {
    text practice_day_id PK, FK
    text member_id PK, FK
    text response
    text note
    integer version
    text responded_at
    text updated_at
    text updated_by_account_id FK "可空"
  }
  practice_intention_exceptions {
    text practice_day_id PK, FK
    text member_id PK, FK
    text expires_at
    text granted_by_account_id FK "可空"
    text created_at
  }
  practice_attendance {
    text practice_day_id PK, FK
    text member_id PK, FK
    integer expected
    text status
    text note
    text source
    integer version
    text created_at
    text updated_at
    text updated_by_account_id FK "可空"
  }
  seasons ||--o{ practice_days : season_id
  practice_days ||--o{ practice_intentions : practice_day_id
  practice_days ||--o{ practice_intention_exceptions : practice_day_id
  practice_days ||--o{ practice_attendance : practice_day_id
```

| 資料表 | 對外的外鍵（刪除時） | 唯一鍵與索引（自動的主鍵索引除外） |
| --- | --- | --- |
| `seasons` | — | — |
| `practice_days` | attendance_finalized_by → accounts.id（SET NULL）<br>season_id → seasons.id（RESTRICT） | 索引（season_id, practice_date）<br>唯一（practice_date） |
| `practice_intentions` | member_id → dispatch_members.id（RESTRICT）<br>practice_day_id → practice_days.id（RESTRICT）<br>updated_by_account_id → accounts.id（SET NULL） | 索引（member_id, practice_day_id） |
| `practice_intention_exceptions` | granted_by_account_id → accounts.id（SET NULL）<br>member_id → dispatch_members.id（CASCADE）<br>practice_day_id → practice_days.id（CASCADE） | 索引（member_id） |
| `practice_attendance` | member_id → dispatch_members.id（RESTRICT）<br>practice_day_id → practice_days.id（RESTRICT）<br>updated_by_account_id → accounts.id（SET NULL） | 索引（member_id, practice_day_id） |

## 4. 排船

負責人：陳龍。

```mermaid
erDiagram
  dispatch_practices {
    text id PK
    text date
    text venue
    text venue_key
    text starts
    text ends
    text notes
    integer version
  }
  dispatch_boats {
    text id PK
    text practice_id FK
    text name_key
    text details
    text seats
    integer version
    text snapshot_id "可空"
  }
  dispatch_publications {
    text id PK
    text boat_id FK "可空"
    text created_at
    integer visible
    text data
  }
  dispatch_practices ||--o{ dispatch_boats : practice_id
  dispatch_boats |o--o{ dispatch_publications : boat_id
```

| 資料表 | 對外的外鍵（刪除時） | 唯一鍵與索引（自動的主鍵索引除外） |
| --- | --- | --- |
| `dispatch_practices` | — | 唯一（date, venue_key, starts, ends） |
| `dispatch_boats` | practice_id → dispatch_practices.id（NO ACTION） | 唯一（practice_id, name_key） |
| `dispatch_publications` | boat_id → dispatch_boats.id（SET NULL） | — |

## 5. 划船路線

負責人：阿水。

```mermaid
erDiagram
  row_routes {
    text id PK
    text route_date
    text label
    text started_at
    text ended_at
    text points_json
    integer distance_m
    integer duration_s
    integer best_500_s "可空"
    text boat_id FK "可空"
    text uploaded_by_account_id FK "可空"
    text created_at
  }
```

| 資料表 | 對外的外鍵（刪除時） | 唯一鍵與索引（自動的主鍵索引除外） |
| --- | --- | --- |
| `row_routes` | boat_id → dispatch_boats.id（SET NULL）<br>uploaded_by_account_id → accounts.id（SET NULL） | 索引（boat_id）<br>索引（route_date, label）<br>索引（uploaded_by_account_id） |

## 6. 意見信箱

負責人：阿水。

```mermaid
erDiagram
  feedback {
    text id PK
    text body
    text nickname "可空"
    text feedback_date
    integer handled
  }
```

| 資料表 | 對外的外鍵（刪除時） | 唯一鍵與索引（自動的主鍵索引除外） |
| --- | --- | --- |
| `feedback` | — | 索引（feedback_date） |

## 7. 活動報名

負責人：子賢（內容）、Tom（報名異動與費用）。

```mermaid
erDiagram
  activity_categories {
    text id PK
    text name UK
    integer active
    integer sort_order
    integer version
    text created_at
    text updated_at
  }
  activities {
    text id PK
    text kind
    text category_id FK "可空"
    text title
    text description
    text venue
    text start_date "可空"
    text start_time "可空"
    text end_date "可空"
    text end_time "可空"
    text cover_key UK "可空"
    text cover_type "可空"
    integer cover_size "可空"
    text status
    text registration_opens_at "可空"
    text registration_closes_at "可空"
    text modification_closes_at "可空"
    text cancelled_at "可空"
    integer version
    text created_at
    text updated_at
    text auto_notify_from "可空"
    text collect "可空"
  }
  activity_registrations {
    text activity_id PK, FK
    text member_id PK, FK
    text status
    integer version
    text responded_at
    text updated_at
    text updated_by_account_id FK "可空"
    text fee_option_id FK "可空"
    text fee_option_name "可空"
    integer fee_amount "可空"
  }
  activity_registration_changes {
    integer id PK
    text activity_id FK
    text member_id FK
    integer registration_version
    text previous_status "可空"
    text next_status
    text group_name "可空"
    text source
    text changed_at
    text actor_account_id FK "可空"
    text fee_option_name "可空"
    integer fee_amount "可空"
    text change_type
    text items_json "可空"
  }
  activity_order_lines {
    text activity_id PK, FK
    text member_id PK, FK
    integer registration_version PK
    integer line_no PK
    text item_id FK
    text size_id FK "可空"
    text item_name
    text size_name "可空"
    integer unit_price
    integer quantity
  }
  activity_categories |o--o{ activities : category_id
  activities ||--o{ activity_registrations : activity_id
  activity_registrations ||--o{ activity_registration_changes : activity_id
  activity_registrations ||--o{ activity_registration_changes : member_id
  activity_registrations ||--o{ activity_order_lines : activity_id
  activity_registrations ||--o{ activity_order_lines : member_id
```

| 資料表 | 對外的外鍵（刪除時） | 唯一鍵與索引（自動的主鍵索引除外） |
| --- | --- | --- |
| `activity_categories` | — | 唯一（name） |
| `activities` | category_id → activity_categories.id（RESTRICT） | 索引（status, start_date）<br>唯一（cover_key） |
| `activity_registrations` | activity_id → activities.id（RESTRICT）<br>fee_option_id → fee_activity_options.id（RESTRICT）<br>member_id → dispatch_members.id（RESTRICT）<br>updated_by_account_id → accounts.id（SET NULL） | 索引（member_id, activity_id） |
| `activity_registration_changes` | activity_id → activity_registrations.activity_id（RESTRICT）<br>actor_account_id → accounts.id（SET NULL）<br>member_id → activity_registrations.member_id（RESTRICT） | 唯一（activity_id, member_id, registration_version） |
| `activity_order_lines` | activity_id → activity_registrations.activity_id（RESTRICT）<br>item_id → fee_activity_items.id（RESTRICT）<br>member_id → activity_registrations.member_id（RESTRICT）<br>size_id → fee_activity_item_sizes.id（RESTRICT） | 索引（item_id） |

## 8. 賽事報名與補件

負責人：陳龍。

```mermaid
erDiagram
  race_events {
    text id PK
    text name
    text interest_deadline "可空"
    text supplement_deadline "可空"
    text official_deadline "可空"
    text status
    integer version
    text created_at
    text updated_at
    text submitted_at "可空"
    text submission_note "可空"
    text groups_json
    text activity_id FK, UK "可空"
  }
  race_officers {
    text race_id PK, FK
    text account_id PK, FK
    text assigned_by
    text created_at
  }
  race_entries {
    text id PK
    text race_id FK
    text member_id FK
    text interest_status
    text processing_status
    text responded_at "可空"
    text confirmed_at "可空"
    integer version
    text created_at
    text updated_at
    text group_name "可空"
  }
  race_attachments {
    text id PK
    text entry_id FK
    text field_id FK "可空"
    text object_key UK
    text filename
    text content_type
    integer size
    text status
    text uploaded_by
    text created_at
    text updated_at
    text deleted_at "可空"
  }
  race_links {
    text id PK
    text token_hash UK
    text race_id FK
    text member_id FK
    text expires_at
    text revoked_at "可空"
    text session_hash UK "可空"
    text session_expires_at "可空"
    text created_by
    text created_at
    text last_used_at "可空"
  }
  race_fields {
    text id PK
    text race_id FK
    text label
    text field_type
    integer required
    text options "可空"
    integer sort_order
    text profile_source "可空"
    integer version
    text created_at
    text updated_at
  }
  race_field_values {
    text id PK
    text entry_id FK
    text field_id FK
    text value
    text checked_at "可空"
    integer version
    text created_at
    text updated_at
  }
  race_events ||--o{ race_officers : race_id
  race_events ||--o{ race_entries : race_id
  race_entries ||--o{ race_attachments : entry_id
  race_fields |o--o{ race_attachments : field_id
  race_events ||--o{ race_links : race_id
  race_events ||--o{ race_fields : race_id
  race_entries ||--o{ race_field_values : entry_id
  race_fields ||--o{ race_field_values : field_id
```

| 資料表 | 對外的外鍵（刪除時） | 唯一鍵與索引（自動的主鍵索引除外） |
| --- | --- | --- |
| `race_events` | activity_id → activities.id（RESTRICT） | 唯一（activity_id），部分索引 |
| `race_officers` | account_id → accounts.id（CASCADE）<br>race_id → race_events.id（CASCADE） | 索引（account_id, race_id） |
| `race_entries` | member_id → dispatch_members.id（CASCADE）<br>race_id → race_events.id（CASCADE） | 索引（member_id, race_id）<br>索引（race_id, processing_status, interest_status, updated_at, id）<br>唯一（race_id, member_id） |
| `race_attachments` | entry_id → race_entries.id（CASCADE）<br>field_id → race_fields.id（SET NULL） | 索引（entry_id, status, created_at, id）<br>唯一（object_key） |
| `race_links` | member_id → dispatch_members.id（CASCADE）<br>race_id → race_events.id（CASCADE） | 索引（expires_at, revoked_at）<br>索引（race_id, member_id, created_at, id）<br>唯一（token_hash）<br>唯一（session_hash） |
| `race_fields` | race_id → race_events.id（CASCADE） | 唯一（race_id, 運算式）<br>索引（race_id, sort_order, created_at, id） |
| `race_field_values` | entry_id → race_entries.id（CASCADE）<br>field_id → race_fields.id（CASCADE） | 索引（entry_id, field_id）<br>唯一（entry_id, field_id） |

## 9. 繳費、收費方案與應收異動

負責人：Tom。

```mermaid
erDiagram
  fee_items {
    text id PK
    text name
    integer default_amount
    integer active
    integer version
    text created_at
    text updated_at
    text fee_kind
  }
  fee_entries {
    text fee_id PK, FK
    text member_id PK, FK
    integer amount_override "可空"
    integer version
    text created_at
    text updated_at
    text paid_at "可空"
    integer paid_amount "可空"
    text payment_method_id FK "可空"
    text payment_method_name "可空"
    text payment_note "可空"
    text proof_key "可空"
    text proof_filename "可空"
    text proof_content_type "可空"
    integer proof_size "可空"
    text bank_last5 "可空"
    text review_reason "可空"
  }
  fee_methods {
    text id PK
    text name UK
    text instructions
    integer active
    integer version
  }
  fee_activities {
    text activity_id PK, FK
    text mode
    text fee_id FK, UK "可空"
    integer version
    text created_at
    text updated_at
  }
  fee_activity_options {
    text id PK
    text activity_id FK
    text name
    integer amount
    integer active
    integer sort_order
    text created_at
    text updated_at
  }
  fee_activity_items {
    text id PK
    text activity_id FK
    text name
    integer amount
    integer max_per_member "可空"
    text status
    integer sort_order
    text created_at
    text updated_at
  }
  fee_activity_item_sizes {
    text id PK
    text item_id FK
    text name
    text status
    integer sort_order
    text created_at
    text updated_at
  }
  fee_seasons {
    text season_id PK, FK
    text fee_id FK, UK
    integer daily_rate
    integer season_cap
    integer active
    integer version
    text created_at
    text updated_at
  }
  fee_entry_changes {
    integer id PK
    text fee_id FK
    text member_id FK
    integer previous_amount
    integer next_amount
    text reason
    text detail "可空"
    integer paid
    text changed_at
    text actor_account_id FK "可空"
  }
  fee_items ||--o{ fee_entries : fee_id
  fee_methods |o--o{ fee_entries : payment_method_id
  fee_items |o--o| fee_activities : fee_id
  fee_activities ||--o{ fee_activity_options : activity_id
  fee_activities ||--o{ fee_activity_items : activity_id
  fee_activity_items ||--o{ fee_activity_item_sizes : item_id
  fee_items ||--o| fee_seasons : fee_id
  fee_items ||--o{ fee_entry_changes : fee_id
```

| 資料表 | 對外的外鍵（刪除時） | 唯一鍵與索引（自動的主鍵索引除外） |
| --- | --- | --- |
| `fee_items` | — | — |
| `fee_entries` | fee_id → fee_items.id（RESTRICT）<br>member_id → dispatch_members.id（RESTRICT）<br>payment_method_id → fee_methods.id（NO ACTION） | 索引（member_id, fee_id） |
| `fee_methods` | — | 唯一（name） |
| `fee_activities` | activity_id → activities.id（RESTRICT）<br>fee_id → fee_items.id（RESTRICT） | 唯一（fee_id） |
| `fee_activity_options` | activity_id → fee_activities.activity_id（RESTRICT） | 索引（activity_id, sort_order） |
| `fee_activity_items` | activity_id → fee_activities.activity_id（RESTRICT） | 索引（activity_id, sort_order） |
| `fee_activity_item_sizes` | item_id → fee_activity_items.id（RESTRICT） | 索引（item_id, sort_order） |
| `fee_seasons` | fee_id → fee_items.id（RESTRICT）<br>season_id → seasons.id（RESTRICT） | 唯一（fee_id） |
| `fee_entry_changes` | actor_account_id → accounts.id（SET NULL）<br>fee_id → fee_items.id（RESTRICT）<br>member_id → dispatch_members.id（RESTRICT） | 索引（fee_id, member_id, id）<br>索引（member_id） |

## 10. 公告

負責人：子賢。

```mermaid
erDiagram
  notice_categories {
    text id PK
    text name UK
    integer active
    integer sort_order
    integer version
    text created_at
    text updated_at
  }
  notices {
    text id PK
    text title
    text body
    text category
    text publish_date
    text link_url "可空"
    text link_label "可空"
    integer pinned
    integer visible
    text created_at
    text created_by
    text updated_at
    text updated_by
    text audience
    text viewer_scope
    text end_date "可空"
  }
```

| 資料表 | 對外的外鍵（刪除時） | 唯一鍵與索引（自動的主鍵索引除外） |
| --- | --- | --- |
| `notice_categories` | — | 唯一（name） |
| `notices` | — | — |

## 11. 內容翻譯

負責人：阿水（機制）、子賢（操作介面）。

```mermaid
erDiagram
  content_translations {
    integer id PK
    text notice_id FK "可空"
    text activity_id FK "可空"
    text language
    text source_title
    text source_body
    text title "可空"
    text body "可空"
    text origin
    integer needs_review
    text status
    text error "可空"
    integer attempts
    text next_attempt_at "可空"
    text requested_by FK "可空"
    integer version
    text created_at
    text updated_at
  }
```

| 資料表 | 對外的外鍵（刪除時） | 唯一鍵與索引（自動的主鍵索引除外） |
| --- | --- | --- |
| `content_translations` | activity_id → activities.id（CASCADE）<br>notice_id → notices.id（CASCADE）<br>requested_by → accounts.id（SET NULL） | 索引（next_attempt_at），部分索引<br>唯一（notice_id, language）<br>唯一（activity_id, language） |

## 12. 迷阿論命

負責人：阿水。

```mermaid
erDiagram
  synastry_profiles {
    text account_id PK, FK
    text member_id FK
    text birthday
    text birth_time
    real utc_offset
    real latitude "可空"
    real longitude "可空"
    text angles
    text updated_at
    text chart_gender "可空"
    text ziwei_cache "可空"
  }
```

| 資料表 | 對外的外鍵（刪除時） | 唯一鍵與索引（自動的主鍵索引除外） |
| --- | --- | --- |
| `synastry_profiles` | account_id → accounts.id（CASCADE）<br>member_id → dispatch_members.id（CASCADE） | — |

## 13. 配對

負責人：阿水。

```mermaid
erDiagram
  match_settings {
    integer id PK
    text mode
    integer show_weight
  }
  match_access {
    text account_id PK, FK
  }
  match_people {
    text account_id PK, FK
    text ref UK
    integer closed
    text reset_on "可空"
    text updated_at
  }
  match_profiles {
    text account_id PK, FK
    text label "可空"
    text photo
    integer share_line
    integer share_instagram
    text consented_at
    text updated_at
    text bio "可空"
  }
  match_photos {
    text object_key PK
    text account_id FK, UK "可空"
    text content_type
    integer size
    text created_at
  }
  match_swipes {
    text account_id PK, FK
    text target_id PK, FK
    integer liked
    text created_at
  }
  match_pairs {
    text low_id PK, FK
    text high_id PK, FK
    text id UK
    text created_at
  }
  match_hidden {
    text account_id PK, FK
    text target_id PK, FK
    text reason
    text created_at
  }
  match_people |o--o| match_profiles : account_id
  match_profiles |o--o| match_photos : account_id
  match_profiles ||--o{ match_swipes : account_id
  match_people ||--o{ match_swipes : target_id
  match_profiles ||--o{ match_pairs : high_id
  match_profiles ||--o{ match_pairs : low_id
```

| 資料表 | 對外的外鍵（刪除時） | 唯一鍵與索引（自動的主鍵索引除外） |
| --- | --- | --- |
| `match_settings` | — | — |
| `match_access` | account_id → accounts.id（CASCADE） | — |
| `match_people` | account_id → accounts.id（CASCADE） | 唯一（ref） |
| `match_profiles` | account_id → match_people.account_id（CASCADE） | — |
| `match_photos` | account_id → match_profiles.account_id（SET NULL） | 唯一（account_id） |
| `match_swipes` | account_id → match_profiles.account_id（CASCADE）<br>target_id → match_people.account_id（CASCADE） | 索引（target_id） |
| `match_pairs` | high_id → match_profiles.account_id（CASCADE）<br>low_id → match_profiles.account_id（CASCADE） | 索引（high_id）<br>唯一（id） |
| `match_hidden` | account_id → accounts.id（CASCADE）<br>target_id → accounts.id（CASCADE） | 索引（target_id） |

## 14. 通知、設定、河道與稽核

負責人：阿水。

```mermaid
erDiagram
  notifications {
    integer id PK
    text account_id FK
    text type
    text title
    text body
    text target_url "可空"
    text event_key
    text created_at
    text read_at "可空"
  }
  push_subscriptions {
    integer id PK
    text account_id FK
    text endpoint UK
    text p256dh
    text auth
    integer auth_version
    text session_hash
    text created_at
    text updated_at
  }
  site_settings {
    text key PK
    text value
  }
  river_cameras {
    text id PK
    text location
    text name
    text source_name
    text source_code
    text provider
    text image_url
    text watch_url
    text backup_url
    text description
    text mode
    integer sort_order
    integer active
    integer version
  }
  audit_log {
    integer id PK
    text actor
    text occurred_at
    text action
    text target
    text detail "可空"
  }
```

| 資料表 | 對外的外鍵（刪除時） | 唯一鍵與索引（自動的主鍵索引除外） |
| --- | --- | --- |
| `notifications` | account_id → accounts.id（CASCADE） | 索引（account_id, id）<br>索引（account_id），部分索引<br>唯一（account_id, event_key） |
| `push_subscriptions` | account_id → accounts.id（CASCADE） | 索引（account_id）<br>唯一（endpoint） |
| `site_settings` | — | — |
| `river_cameras` | — | — |
| `audit_log` | — | — |
