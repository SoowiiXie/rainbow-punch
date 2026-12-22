// 公告與活動共用的分類管理畫面。path 為後台 API 路徑（不含 /admin）；送出後由各模組重新載入自己的頁面。
const categoryRow = (path, category = {}) => `<form class="admin-form category-row" data-form="category" data-path="${path}" data-id="${esc(category.id)}" data-version="${esc(category.version)}">
<label>${category.id ? '名稱' : '新增分類'}<input name="name" maxlength="40" required value="${esc(category.name)}"></label><label>排序<input name="sort_order" type="number" min="0" max="9999" value="${esc(category.sort_order ?? 0)}"></label>
${category.id ? `<label class="check"><input name="active" type="checkbox" ${category.active ? 'checked' : ''}>啟用</label>` : ''}<button class="subtle">${category.id ? '儲存' : '新增'}</button></form>`;
const categoryCard = (path, categories, note) => `<section class="admin-card"><details class="member-optional"><summary>管理分類（${categories.filter(item => item.active).length} 個啟用）</summary><p><small>${note}停用後不能再選，原有內容照常顯示。</small></p>
${categories.map(item => categoryRow(path, item)).join('')}${categoryRow(path)}</details></section>`;
// 選單：啟用中的分類，加上目前內容使用、但已停用的那一個。value 為 id 或 name。
const categoryOptions = (categories, current, key) => categories.filter(item => item.active || item[key] === current).map(item => `<option value="${esc(item[key])}" ${item[key] === current ? 'selected' : ''}>${esc(item.name)}${item.active ? '' : '（已停用）'}</option>`).join('');

async function categoryAdminSubmit(form, data, id) {
  await api('/admin/' + form.dataset.path + '/categories' + (id ? '/' + id : ''), id ? 'PATCH' : 'POST',
    { name: data.name, sort_order: Number(data.sort_order), ...(id ? { active: Boolean(data.active), version: Number(form.dataset.version) } : {}) });
  await refresh();
  document.querySelector('form[data-form="category"]')?.closest('details')?.setAttribute('open', '');
  message(id ? '分類已更新。' : '分類已新增。');
}
