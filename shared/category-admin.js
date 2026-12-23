// 公告與活動共用的分類管理畫面。path 為後台 API 路徑（不含 /admin）；送出後由各模組重新載入自己的頁面。
const categoryRow = (path, category = {}) => `<form class="admin-form category-row" data-form="category" data-path="${path}" data-id="${esc(category.id)}" data-version="${esc(category.version)}">
<label>${category.id ? t('common.name') : t('admin.add_category')}<input name="name" maxlength="40" required value="${esc(category.name)}"></label><label>${t('common.order')}<input name="sort_order" type="number" min="0" max="9999" value="${esc(category.sort_order ?? 0)}"></label>
${category.id ? `<label class="check"><input name="active" type="checkbox" ${category.active ? 'checked' : ''}>${t('common.active')}</label>` : ''}<button class="subtle">${category.id ? t('admin.save') : t('admin.add')}</button></form>`;
const categoryCard = (path, categories, note) => `<section class="admin-card"><details class="member-optional"><summary>${t('admin.manage_categories_count_active', { count: categories.filter(item => item.active).length })}</summary><p><small>${t('admin.noteinactive_categories_cant_picked_any_more', { note })}</small></p>
${categories.map(item => categoryRow(path, item)).join('')}${categoryRow(path)}</details></section>`;
// 選單：啟用中的分類，加上目前內容使用、但已停用的那一個。value 為 id 或 name。
const categoryOptions = (categories, current, key) => categories.filter(item => item.active || item[key] === current).map(item => `<option value="${esc(item[key])}" ${item[key] === current ? 'selected' : ''}>${esc(item.name)}${item.active ? '' : t('admin.inactive')}</option>`).join('');

async function categoryAdminSubmit(form, data, id) {
  await api('/admin/' + form.dataset.path + '/categories' + (id ? '/' + id : ''), id ? 'PATCH' : 'POST',
    { name: data.name, sort_order: Number(data.sort_order), ...(id ? { active: Boolean(data.active), version: Number(form.dataset.version) } : {}) });
  await refresh();
  document.querySelector('form[data-form="category"]')?.closest('details')?.setAttribute('open', '');
  message(id ? t('admin.category_updated') : t('admin.category_added'));
}
