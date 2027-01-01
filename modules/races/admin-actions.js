
async function racesAdminSubmit(form, data, id, feedback) {
  switch (form.dataset.form) {
      case 'race':
        if (id) data.version = Number(form.dataset.version);
        if (form.elements.translate) data.translate = Boolean(data.translate);
        const savedRace = await api('/admin/races' + (id ? '/' + id : ''), id ? 'PATCH' : 'POST', data);
        if (session.tab === 'races') {
          await showRaces();
          message((id ? t('races.race_draft_updated') : t('races.race_draft_added')) + translationSaveMessage(savedRace.translation_status));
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
      case 'race-link': {
        const created = await api('/admin/races/' + session.raceEntryRaceId + '/links', 'POST', { member_id: data.member_id, days: 7 });
        form.querySelector('[data-race-link-once]').innerHTML = '<label>' + t('members.info_link_shown_only_once_copy') + '<input readonly value="' + esc(created.url) + '"></label>';
        message(created.registered ? t('members.info_link_created_shown_only_once') : t('members.info_link_created_but_member_has'), !created.registered);
        break;
      }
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
        resetRaceRoster();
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
      case 'race-roster-page':
        raceRosterView.page = Number(button.dataset.page);
        filterRaceRoster(false);
        break;
      case 'select-unsubmitted':
        document.querySelectorAll('[data-race-entry-row][data-roster-match="true"] [data-submission]').forEach(box => { box.checked = !session.raceEntries.find(entry => entry.id === box.dataset.submission).submitted; });
        updateRaceSelectedCount();
        break;
      case 'clear-race-selection':
        document.querySelectorAll('[data-submission]:checked').forEach(box => { box.checked = false; });
        updateRaceSelectedCount();
        break;
      case 'mark-submitted':
      case 'unmark-submitted': {
        const submitted = action === 'mark-submitted';
        const ticked = new Set([...document.querySelectorAll('[data-submission]:checked')].map(box => box.dataset.submission));
        const chosen = session.raceEntries.filter(entry => ticked.has(entry.id) && entry.submitted !== submitted);
        if (!chosen.length) { message(submitted ? t('races.tick_unsubmitted_first') : t('races.tick_submitted_first'), true); break; }
        const clearing = chosen.filter(entry => entry.clears_data).length;
        if (!confirm(submitted ? t('races.confirm_mark_submitted', { count: chosen.length }) + (clearing ? t('races.confirm_clears_data', { count: clearing }) : '') : t('races.confirm_unmark_submitted', { count: chosen.length }))) break;
        await api('/admin/races/' + session.raceEntryRaceId + '/submissions', 'PUT', { submitted, entries: chosen.map(({ id, version }) => ({ id, version })) });
        await showRaceEntries();
        message(submitted ? t('races.marked_submitted', { count: chosen.length }) : t('races.unmarked_submitted', { count: chosen.length }));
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
