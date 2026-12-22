
async function membersAdminSubmit(form, data, id, feedback) {
  switch (form.dataset.form) {
      case 'member-create': {
        const created = await api('/admin/dispatch/member', 'POST',
          can('member_management') ? { ...data, name: id ? form.dataset.name : data.name, id: id || undefined,
            version: Number(form.dataset.version), active: Boolean(data.active) } : { ...data, id, version: Number(form.dataset.version) });
        if (!id) {
          session.tab = 'member-list';
          session.memberListQuery = '';
          session.memberListStatus = 'all';
          session.memberListPage = 1;
          history.pushState(null, '', adminLocation('member-list'));
          await refresh();
          const member = session.memberProfiles.find(m => m.member_id === created.id);
          if (member && can('race')) await editMemberProfile(member);
        } else if (session.tab === 'member-list') await showMemberList();
        else await showMembers();
        message(id ? '隊員一般資料已更新。' : '隊員已新增，已出現在排船名冊，也可繼續登錄賽務資料。');
        break;
      }
      case 'member-import': {
        const rows = tsvMatrix(data.list).map(line => line.map(cell => cell.text.trim()));
        const dataRows = rows[0]?.[0] === '姓名' ? rows.slice(1) : rows;
        const items = dataRows.filter(row => row[0] || row[1]).map(([name, nickname, weight, preference, notes]) => ({
          name, nickname, weight, preference: preference === undefined ? undefined : (paddlePreference(preference) ?? 'unrecognized'), notes, update: Boolean(data.update),
        }));
        const { results } = await api('/admin/dispatch/members/import', 'POST', { items });
        const successful = results.filter(result => result.id).length;
        const errors = results.filter(result => result.error).map(result => '第 ' + (result.index + 1) + ' 筆：' + result.error);
        await showMembers();
        const target = document.querySelector('[data-member-import-result]');
        if (target) target.innerHTML = errors.length ? '<ul class="dispatch-warning">' + errors.map(error => '<li>' + esc(error) + '</li>').join('') + '</ul>' : '';
        message('已更新或新增 ' + successful + ' 位隊員。' + (errors.length ? ' ' + errors.join('；') : ''), successful !== results.length);
        break;
      }
      case 'member-profile':
        data.version = Number(form.dataset.version);
        data.member_version = Number(form.dataset.memberVersion);
        await api('/admin/member-profiles/' + encodeURIComponent(id), 'PUT', data);
        if (session.tab === 'member-list') await showMemberList();
        else await showMembers();
        message('隊員賽務資料已儲存。');
        break;

  }
}

async function membersAdminClick(action, id, button) {
  switch (action) {
      case 'member-race-link': {
        const created = await api('/admin/races/' + button.dataset.raceId + '/links', 'POST',
          { member_id: button.dataset.memberId, days: 7 });
        const slot = document.querySelector('#member-race-link-result');
        if (slot) slot.innerHTML = '<label>補件連結（只顯示這一次，請立即複製傳給隊員）' +
          '<input readonly value="' + esc(created.url) + '"></label>';
        message(created.registered ? '補件連結已產生，只顯示這一次。隊員須登入自己的帳號才能補件。' : '補件連結已產生，但這位隊員還沒有帳號。請先到「編輯一般資料」產生認領連結給他，完成註冊後才能補件。', !created.registered);
        break;
      }
      case 'delete-member-attachment':
        if (confirm('確定要刪除這張共用參賽個人照片？所有賽事都會失去這張照片。')) {
          await api('/admin/member-profiles/' + encodeURIComponent(button.dataset.memberId) + '/attachments/' + id, 'DELETE');
          await loadMemberAttachments(button.dataset.memberId);
          const status = document.querySelector('[data-member-attachment-status]');
          if (status) inlineStatus(status, '參賽個人照片已刪除。', 'success');
        }
        break;
      case 'new-member':
        editMember();
        break;
      case 'edit-member':
        editMember(session.memberProfiles.find(member => member.member_id === id));
        break;
      case 'member-line-copy': {
        const name = session.memberProfiles.find(item => item.member_id === id)?.line_name;
        if (!name) break;
        try { await navigator.clipboard.writeText(name); message('已複製 LINE 名稱：' + name); } catch { prompt('請手動複製 LINE 名稱：', name); }
        break;
      }
      case 'member-contact-line': {
        const lineId = session.memberProfiles.find(item => item.member_id === id)?.line_contact_id;
        if (!lineId) break;
        try { await navigator.clipboard.writeText(lineId); } catch { prompt('請手動複製 LINE ID：', lineId); }
        if (confirm('已複製 LINE ID：' + lineId + '。要開啟 LINE 的加好友畫面，用 ID 搜尋嗎？')) window.open('https://line.me/R/nv/addFriends', '_blank', 'noopener,noreferrer');
        break;
      }
      case 'member-claim': {
        const created = await api('/admin/member-profiles/' + encodeURIComponent(id) + '/claim', 'POST', { days: 7 });
        session.memberProfiles = (await api('/admin/member-profiles')).members;
        editMember(session.memberProfiles.find(item => item.member_id === id));
        const slot = document.querySelector('[data-claim-result]');
        if (slot) slot.innerHTML = '<label>認領連結（7 天有效，只顯示這一次，請私下傳給本人）<input readonly value="' + esc(created.url) + '"></label>';
        message('認領連結已產生，先前的連結已失效。');
        break;
      }
      case 'member-claim-revoke':
        if (!confirm('確定撤銷認領連結？')) break;
        await api('/admin/member-profiles/' + encodeURIComponent(id) + '/claim', 'DELETE');
        session.memberProfiles = (await api('/admin/member-profiles')).members;
        editMember(session.memberProfiles.find(item => item.member_id === id));
        message('認領連結已撤銷。');
        break;
      case 'member-line-unbind': {
        const member = session.memberProfiles.find(item => item.member_id === id);
        if (!member || !confirm('確定解除 #' + formatSerial(member.serial_no) + ' ' + raceMemberName(member) + ' 的舊版 Bot 綁定紀錄？不影響網站帳號的 LINE 登入。')) break;
        await api('/admin/member-profiles/' + encodeURIComponent(id) + '/line-binding', 'DELETE');
        session.memberProfiles = (await api('/admin/member-profiles')).members;
        document.querySelector('#member-list-results').innerHTML = memberListResults();
        editMember(session.memberProfiles.find(item => item.member_id === id));
        message('已移除舊版 Bot 綁定紀錄。');
        break;
      }
      case 'clear-member':
        document.querySelector('#member-editor').innerHTML = '';
        break;
      case 'edit-member-profile':
        await editMemberProfile(session.memberProfiles.find(member => member.member_id === id));
        break;
      case 'clear-member-profile':
        if (session.tab === 'member-list') await showMemberList();
        else await showMembers();
        break;
      case 'member-list-page':
        session.memberListPage = Number(button.dataset.page);
        renderMemberListResults();
        break;

  }
}
