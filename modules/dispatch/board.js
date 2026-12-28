// 排船板的資料操作：不碰畫面，方便單獨測試。伺服器儲存時會再檢查一次相同規則。
// 位置代號：'L1'、'R3' 為座位，'H' 為舵手，'C' 為教練。boats 只含同一場次的船；所有函式回傳新物件，不改動傳入內容。
const boardKey = name => String(name ?? '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
const boardSamePerson = (a, b) => a.memberId && b.memberId ? a.memberId === b.memberId : Boolean(a.name && b.name) && boardKey(a.name) === boardKey(b.name);
const boardSlotName = slot => slot === 'H' ? t('common.steerer') : slot === 'C' ? t('common.coach') : (slot[0] === 'L' ? t('dispatch.left_2') + ' ' : t('dispatch.right_2') + ' ') + slot.slice(1);
const boardMismatch = (slot, preference) => slot[0] === 'L' ? ['R', 'R>L'].includes(preference) : slot[0] === 'R' && ['L', 'L>R'].includes(preference);

function boardPerson(boat, slot) {
  if (slot === 'H') return boat.helm || boat.helmId ? { name: boat.helm, memberId: boat.helmId, weight: boat.helmWeight, preference: boat.helmPreference, other: false, notes: '' } : null;
  if (slot === 'C') return boat.coach || boat.coachId ? { name: boat.coach, memberId: boat.coachId, weight: null, preference: '', other: false, notes: '' } : null;
  return boat.seats.find(seat => seat.side + seat.row === slot) ?? null;
}

function boardSet(boat, slot, person) {
  if (slot === 'H') return { ...boat, helm: person?.name ?? '', helmId: person?.memberId ?? null, helmWeight: person?.weight ?? null, helmPreference: person?.preference ?? '' };
  if (slot === 'C') return { ...boat, coach: person?.name ?? '', coachId: person?.memberId ?? null };
  const seats = boat.seats.filter(seat => seat.side + seat.row !== slot);
  if (person) seats.push({ side: slot[0], row: Number(slot.slice(1)), name: person.name, memberId: person.memberId ?? null, weight: person.weight ?? null, preference: person.preference ?? '', other: Boolean(person.other), notes: person.notes ?? '' });
  return { ...boat, seats: seats.sort((a, b) => a.row - b.row || a.side.localeCompare(b.side)) };
}

// 連續排人的下一個空位：同一艘船由前往後、每排先左後右，到底再回頭找前面漏掉的；坐滿回傳 null。不含舵手與教練。
function boardNextSeat(boat, slot) {
  const order = Array.from({ length: boat.rows }, (_, i) => ['L' + (i + 1), 'R' + (i + 1)]).flat();
  const after = order.indexOf(slot) + 1;
  return [...order.slice(after), ...order.slice(0, after)].find(item => !boardPerson(boat, item)) ?? null;
}

// 船上的人；教練可同時帶多艘，不列入重複檢查。舵手只有文字姓名時不比對，與伺服器相同。
const boardAboard = boat => [...boat.seats.map(seat => ({ slot: seat.side + seat.row, name: seat.name, memberId: seat.memberId })), ...(boat.helmId ? [{ slot: 'H', name: null, label: boat.helm, memberId: boat.helmId }] : [])];

// 同一人排了兩個位置，或已在 others（同日重疊時段的其他船）時回傳說明。
function boardConflict(boats, others = []) {
  const placed = boats.flatMap(boat => boardAboard(boat).map(person => ({ ...person, boat })));
  for (const [index, person] of placed.entries()) {
    const label = person.name ?? person.label;
    const twin = placed.slice(index + 1).find(item => boardSamePerson(person, item));
    if (twin) return t('dispatch.label_already_in_name_board_slot_name_cant', { label, name: person.boat.name, board_slot_name: boardSlotName(person.slot) });
    const other = others.find(boat => boardAboard(boat).some(item => boardSamePerson(person, item)));
    if (other) return t('dispatch.label_already_in_name_at_overlapping', { label, name: other.name });
  }
  return null;
}

const boardMemberPerson = member => ({ name: member.nickname || member.name, memberId: member.member_id, weight: member.weight ?? null, preference: member.preference ?? '', other: false, notes: '' });
function boardFind(boats, memberId) {
  for (const boat of boats) for (const person of boardAboard(boat)) if (person.memberId === memberId) return { boat: boat.id, slot: person.slot };
  return null;
}

// source：{ member } 名單中的隊員、{ guest } 不在名單上的人（只有文字，memberId 為 null），或 { boat, slot }；target：{ boat, slot }，null 為移出船次。
// 座位和座位互換；從名單放到有人的座位就換上，replaced 是換下來的人。回傳 { boats, replaced } 或 { error }；有 error 時一律維持原狀。
function boardMove({ boats, members, others = [] }, source, target) {
  const at = place => boats.find(boat => boat.id === place.boat);
  if (source.member && !target) return { boats };
  let from = source;
  if (source.member && target?.slot !== 'C') from = boardFind(boats, source.member) ?? source;
  if (from.slot && target && from.boat === target.boat && from.slot === target.slot) return { boats };
  const master = id => members.find(member => member.member_id === id);
  const person = from.slot ? boardPerson(at(from), from.slot) : source.guest ?? boardMemberPerson(master(from.member));
  if (!person) return { error: t('dispatch.theres_no_one_in_seat') };
  if (!from.slot && !source.guest && !master(from.member).active) return { error: t('dispatch.name_inactive_cant_newly_seated', { name: person.name }) };
  const existing = target && boardPerson(at(target), target.slot);
  if (existing && !from.slot && person.memberId && person.memberId === existing.memberId) return { boats }; // 他已經是這艘船的教練
  if (target && /^[LR]/.test(target.slot) && Number(target.slot.slice(1)) > at(target).rows) return { error: t('dispatch.boat_doesnt_have_seat') };
  // 教練沒有體重欄位，改當槳手或舵手時由主檔帶入。
  const arriving = (moved, origin) => moved && origin === 'C' && moved.memberId ? { ...boardMemberPerson(master(moved.memberId) ?? {}), name: moved.name, memberId: moved.memberId } : moved;
  let next = boats;
  const put = (place, value) => { next = next.map(boat => boat.id === place.boat ? boardSet(boat, place.slot, value) : boat); };
  if (from.slot) put(from, existing ? arriving(existing, target.slot) : null);
  if (target) put(target, arriving(person, from.slot));
  const error = target && boardConflict(next, others);
  return error ? { error } : { boats: next, replaced: existing && !from.slot ? existing : null };
}

// 復原：每一步記下改動前的船和「未儲存」清單。船的內容從不直接修改，留參照就夠，註記與備註會完整回來。
const boardRemember = ({ boats, dirty, undo }) => [...undo, { boats, dirty: new Set(dirty) }];
const boardUndone = undo => ({ ...undo.at(-1), undo: undo.slice(0, -1) });

// 依主檔帶入最新體重與槳側；只改草稿，已公布的快照不變。
function boardRefresh(boats, members) {
  const master = new Map(members.map(member => [member.member_id, member]));
  const latest = person => { const member = master.get(person.memberId); return member ? { ...person, weight: member.weight ?? null, preference: member.preference ?? '' } : person; };
  return boats.map(boat => {
    const next = { ...boat, seats: boat.seats.map(latest) };
    return boat.helmId ? boardSet(next, 'H', latest(boardPerson(boat, 'H'))) : next;
  });
}

// 新增隊員前先找可能是同一個人的：名字相同、一個包含另一個，或三個字以上只差一個字。停用的也列，以前的隊員常在裡面。
const boardOneOff = (a, b) => {
  if (Math.min(a.length, b.length) < 3 || Math.abs(a.length - b.length) > 1) return false;
  let start = 0, end = 0;
  while (start < Math.min(a.length, b.length) && a[start] === b[start]) start++;
  while (end < Math.min(a.length, b.length) - start && a.at(-1 - end) === b.at(-1 - end)) end++;
  return Math.max(a.length, b.length) - start - end <= 1;
};
function boardSimilar(members, typed) {
  const key = boardKey(typed).replace(/\s/g, '');
  if (!key) return [];
  const score = member => Math.min(...[member.nickname, member.name].map(value => boardKey(value).replace(/\s/g, '')).filter(Boolean).map(value => value === key ? 0 : Math.min(key.length, value.length) >= 2 && (value.includes(key) || key.includes(value)) ? 1 : boardOneOff(value, key) ? 2 : 9), 9);
  return members.map(member => ({ member, rank: score(member) })).filter(item => item.rank < 9).sort((a, b) => a.rank - b.rank || Number(b.member.active) - Number(a.member.active)).filter((item, index, all) => all[0].rank > 1 || item.rank < 2).slice(0, 4).map(item => item.member); // 有相同或包含的，就不列只差一個字的
}

// 名單篩選。assignments：Map(隊員 id → 當日位置)。side：left／right 為偏好該側，both、unset。
const boardSides = { left: ['L', 'L>R'], right: ['R', 'R>L'], both: ['both'], unset: [''] };
function boardFilter(members, assignments, { query = '', tag = '', side = '', response = '', seated = '', min = '', max = '', sort = 'serial' }) {
  const key = boardKey(query).replace(/^#/, '');
  const list = members.filter(member => (!key || boardKey(member.nickname).includes(key) || boardKey(member.name).includes(key) || String(member.serial_no ?? '').padStart(3, '0').includes(key)) &&
    (!tag || (member.tags ?? []).includes(tag)) && (!side || boardSides[side].includes(member.preference ?? '')) && (!response || (member.response ?? 'none') === response) &&
    (!seated || (seated === 'yes') === Boolean(assignments.get(member.member_id)?.here)) &&
    (min === '' || member.weight !== null && member.weight >= Number(min)) && (max === '' || member.weight !== null && member.weight <= Number(max)));
  return sort === 'weight' ? list.sort((a, b) => (b.weight ?? -1) - (a.weight ?? -1)) : list;
}

// 被「當日意願」藏起來、還沒排入這一場的人；其他條件和搜尋照算。沒有就回傳 null。
function boardHidden(members, assignments, filter) {
  if (!filter.response || filter.seated === 'yes') return null;
  const answers = {};
  let count = 0;
  for (const { response } of boardFilter(members, assignments, { ...filter, response: '', seated: 'no' })) {
    const answer = response ?? 'none';
    if (answer !== filter.response) { answers[answer] = (answers[answer] ?? 0) + 1; count++; }
  }
  return count ? { count, answers } : null;
}
