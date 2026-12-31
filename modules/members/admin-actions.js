
async function membersAdminSubmit(form, data, id, feedback) {
  switch (form.dataset.form) {
      case 'member-create': {
        // 每位幹部都能新增，最容易出錯的是同一個人建兩筆：相同或很像的先問。
        const similar = id ? [] : boardSimilar(session.memberProfiles, data.nickname || data.name);
        if (similar.length && !confirm(t('members.similar_confirm', { names: similar.map(member => '#' + formatSerial(member.serial_no) + ' ' + (member.nickname || member.name)).join(punct.list) }))) break;
        const created = await api('/admin/dispatch/member', 'POST',
          !id && !can('member_management') ? data : can('member_management') ? { ...data, name: id ? form.dataset.name : data.name, id: id || undefined,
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
        message(id ? t('members.basic_details_updated') : t('members.member_added_they_now_in_lineup'));
        break;
      }
      case 'member-import': {
        const rows = tsvMatrix(data.list).map(line => line.map(cell => cell.text.trim()));
        const dataRows = rows[0]?.[0] === '姓名' ? rows.slice(1) : rows;
        const items = dataRows.filter(row => row[0] || row[1]).map(([name, nickname, weight, preference, notes]) => ({
          name, nickname, weight, preference: preference === undefined ? undefined : (paddlePreference(preference) ?? 'unrecognized'), notes, update: Boolean(data.update),
        }));
        const results = await apiBatch('/admin/dispatch/members/import', items);
        const successful = results.filter(result => result.id).length;
        const errors = results.filter(result => result.error).map(result => t('members.row_index_error', { index: result.index + 1, error: result.error }));
        await showMembers();
        const target = document.querySelector('[data-member-import-result]');
        if (target) target.innerHTML = errors.length ? '<ul class="dispatch-warning">' + errors.map(error => '<li>' + esc(error) + '</li>').join('') + '</ul>' : '';
        message(t('members.added_updated_successful_member', { successful }) + (errors.length ? ' ' + errors.join(punct.semicolon) : ''), successful !== results.length);
        break;
      }
      case 'member-profile':
        data.version = Number(form.dataset.version);
        data.member_version = Number(form.dataset.memberVersion);
        await api('/admin/member-profiles/' + encodeURIComponent(id), 'PUT', data);
        if (session.tab === 'member-list') await showMemberList();
        else await showMembers();
        message(t('members.race_details_saved'));
        break;

  }
}

async function membersAdminClick(action, id, button) {
  switch (action) {
      case 'member-race-link': {
        const created = await api('/admin/races/' + button.dataset.raceId + '/links', 'POST',
          { member_id: button.dataset.memberId, days: 7 });
        const slot = document.querySelector('#member-race-link-result');
        if (slot) slot.innerHTML = '<label>' + t('members.info_link_shown_only_once_copy') + '<input readonly value="' + esc(created.url) + '"></label>';
        message(created.registered ? t('members.info_link_created_shown_only_once') : t('members.info_link_created_but_member_has'), !created.registered);
        break;
      }
      case 'delete-member-attachment':
        if (confirm(t('common.delete_shared_race_photo_every_race'))) {
          await api('/admin/member-profiles/' + encodeURIComponent(button.dataset.memberId) + '/attachments/' + id, 'DELETE');
          await loadMemberAttachments(button.dataset.memberId);
          const status = document.querySelector('[data-member-attachment-status]');
          if (status) inlineStatus(status, t('common.race_photo_has_been_deleted'), 'success');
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
        try { await navigator.clipboard.writeText(name); message(t('members.copied_line_name_name', { name })); } catch { prompt(t('members.copy_line_name_yourself'), name); }
        break;
      }
      case 'member-contact-line': {
        const lineId = session.memberProfiles.find(item => item.member_id === id)?.line_contact_id;
        if (!lineId) break;
        try { await navigator.clipboard.writeText(lineId); } catch { prompt(t('members.copy_line_id_yourself'), lineId); }
        if (confirm(t('members.copied_line_id_line_id_open_lines', { line_id: lineId }))) window.open('https://line.me/R/nv/addFriends', '_blank', 'noopener,noreferrer');
        break;
      }
      case 'member-claim': {
        const created = await api('/admin/member-profiles/' + encodeURIComponent(id) + '/claim', 'POST', { days: 7 });
        session.memberProfiles = (await api('/admin/member-profiles')).members;
        editMember(session.memberProfiles.find(item => item.member_id === id));
        const slot = document.querySelector('[data-claim-result]');
        if (slot) { slot.closest('details').open = true; slot.innerHTML = '<label>' + t('members.claim_link_valid_for_7_days') + '<input readonly value="' + esc(created.url) + '"></label>'; }
        message(t('members.claim_link_created_previous_link_no'));
        break;
      }
      case 'member-claim-revoke':
        if (!confirm(t('members.revoke_claim_link'))) break;
        await api('/admin/member-profiles/' + encodeURIComponent(id) + '/claim', 'DELETE');
        session.memberProfiles = (await api('/admin/member-profiles')).members;
        editMember(session.memberProfiles.find(item => item.member_id === id));
        message(t('members.claim_link_revoked'));
        break;
      case 'member-line-unbind': {
        const member = session.memberProfiles.find(item => item.member_id === id);
        if (!member || !confirm(t('members.remove_old_bot_link_for_format_serial', { format_serial: formatSerial(member.serial_no), race_member_name: raceMemberName(member) }))) break;
        await api('/admin/member-profiles/' + encodeURIComponent(id) + '/line-binding', 'DELETE');
        session.memberProfiles = (await api('/admin/member-profiles')).members;
        document.querySelector('#member-list-results').innerHTML = memberListResults();
        editMember(session.memberProfiles.find(item => item.member_id === id));
        message(t('members.old_bot_link_removed'));
        break;
      }
      case 'clear-member':
        document.querySelector('#member-editor').innerHTML = '';
        break;
      case 'edit-member-profile':
        await editMemberProfile(session.memberProfiles.find(member => member.member_id === id));
        break;
      case 'view-member-profile':
        await viewMemberProfile(session.memberProfiles.find(member => member.member_id === id));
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
