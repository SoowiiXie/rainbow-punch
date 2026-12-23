
async function racesAdminSubmit(form, data, id, feedback) {
  switch (form.dataset.form) {
      case 'race':
        if (id) data.version = Number(form.dataset.version);
        await api('/admin/races' + (id ? '/' + id : ''), id ? 'PATCH' : 'POST', data);
        if (session.tab === 'races') {
          await showRaces();
          message(id ? '賽事草稿已更新。' : '賽事草稿已新增。');
        }
        break;
      case 'race-entry':
        await api('/admin/races/' + session.raceEntryRaceId + '/entries', 'POST',
          { member_ids: new FormData(form).getAll('member_ids'), known_ids: session.raceEntries.map(entry => entry.member_id), ...(data.fee_option_id ? { fee_option_id: data.fee_option_id } : {}) });
        await showRaceEntries();
        message('報名名單已儲存。');
        break;
      case 'race-entry-group':
        await api('/admin/races/' + session.raceEntryRaceId + '/entries/' + id, 'PATCH',
          { group_name: data.group_name, version: Number(form.dataset.version) });
        await showRaceEntries();
        message('參賽組別已儲存。');
        break;
      case 'race-officers':
        await api('/admin/races/' + id + '/officers', 'PUT',
          { account_ids: new FormData(form).getAll('account_ids') });
        await showRaces();
        message('賽務指派已儲存。');
        break;

  }
}

async function racesAdminClick(action, id, button) {
  switch (action) {
      case 'edit-race':
        editRace(session.races.find(race => race.id === id));
        break;
      case 'clear-race':
        editRace();
        break;
      case 'seed-race-demo': {
        const seeded = await api('/admin/races/seed-demo', 'POST', {});
        await showRaces();
        message(seeded.changed ? '測試賽事與隊員已建立，可到「範例賽事（測試）」的報名名單實測。' : '測試資料已存在，沒有重複建立。');
        break;
      }
      case 'race-entries':
        await showRaceEntries(id);
        break;
      case 'back-races':
        session.raceFieldRaceId = null;
        session.raceFields = [];
        session.raceEntryRaceId = null;
        session.raceEntries = [];
        session.raceMembers = [];
        session.raceLinks = [];
        session.raceLinkOnce = null;
        await showRaces();
        break;
      case 'copy-race-link': {
        const input = document.querySelector('#race-link-once');
        input.select();
        try { await navigator.clipboard.writeText(input.value); message('連結已複製。'); }
        catch { message('請手動複製選取的連結。', true); }
        break;
      }
      case 'remove-race-entry':
        if (confirm('確定要把這位隊員移出報名名單？隊員賽務資料及照片仍保留。')) {
          await api('/admin/races/' + session.raceEntryRaceId + '/entries/' + id, 'DELETE',
            { version: Number(button.dataset.version) });
          await showRaceEntries();
          message('已移出報名名單。');
        }
        break;
      case 'delete-race-attachment':
        if (confirm('確定要刪除這張共用參賽個人照片？所有賽事都會失去這張照片。')) {
          await api('/admin/races/' + session.raceEntryRaceId + '/attachments/' + id, 'DELETE');
          await showRaceEntries();
          message('參賽個人照片已刪除。');
        }
        break;
      case 'revoke-race-link':
        if (confirm('確定要撤銷這條連結？隊員將無法再用它補件。')) {
          await api('/admin/races/' + session.raceEntryRaceId + '/links/' + id, 'DELETE');
          session.raceLinkOnce = null;
          await showRaceEntries();
          message('連結已撤銷。');
        }
        break;

  }
}
