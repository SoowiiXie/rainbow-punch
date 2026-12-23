
async function racesAdminSubmit(form, data, id, feedback) {
  switch (form.dataset.form) {
      case 'race':
        if (id) data.version = Number(form.dataset.version);
        await api('/admin/races' + (id ? '/' + id : ''), id ? 'PATCH' : 'POST', data);
        if (session.tab === 'races') {
          await showRaces();
          message(id ? t('races.race_draft_updated') : t('races.race_draft_added'));
        }
        break;
      case 'race-entry':
        await api('/admin/races/' + session.raceEntryRaceId + '/entries', 'POST',
          { member_ids: new FormData(form).getAll('member_ids'), known_ids: session.raceEntries.map(entry => entry.member_id), ...(data.fee_option_id ? { fee_option_id: data.fee_option_id } : {}) });
        await showRaceEntries();
        message(t('races.registration_list_saved'));
        break;
      case 'race-entry-group':
        await api('/admin/races/' + session.raceEntryRaceId + '/entries/' + id, 'PATCH',
          { group_name: data.group_name, version: Number(form.dataset.version) });
        await showRaceEntries();
        message(t('races.race_division_saved'));
        break;
      case 'race-officers':
        await api('/admin/races/' + id + '/officers', 'PUT',
          { account_ids: new FormData(form).getAll('account_ids') });
        await showRaces();
        message(t('races.race_managers_saved'));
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
        message(seeded.changed ? t('races.test_race_member_created_open_sample') : t('races.test_data_already_exists_so_nothing'));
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
        try { await navigator.clipboard.writeText(input.value); message(t('races.link_copied')); }
        catch { message(t('races.copy_selected_link_yourself'), true); }
        break;
      }
      case 'remove-race-entry':
        if (confirm(t('races.remove_member_from_registration_list_their'))) {
          await api('/admin/races/' + session.raceEntryRaceId + '/entries/' + id, 'DELETE',
            { version: Number(button.dataset.version) });
          await showRaceEntries();
          message(t('races.removed_from_registration_list'));
        }
        break;
      case 'delete-race-attachment':
        if (confirm(t('common.delete_shared_race_photo_every_race'))) {
          await api('/admin/races/' + session.raceEntryRaceId + '/attachments/' + id, 'DELETE');
          await showRaceEntries();
          message(t('common.race_photo_has_been_deleted'));
        }
        break;
      case 'revoke-race-link':
        if (confirm(t('races.revoke_link_member_wont_able_use'))) {
          await api('/admin/races/' + session.raceEntryRaceId + '/links/' + id, 'DELETE');
          session.raceLinkOnce = null;
          await showRaceEntries();
          message(t('races.link_revoked'));
        }
        break;

  }
}
