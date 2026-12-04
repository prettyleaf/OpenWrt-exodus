'use strict';
'require view';
'require ui';
'require poll';
'require tools.nikki as nikki';

function formatSize(bytes) {
    return bytes == null ? '-' : '%1024.1mB'.format(bytes);
}

// the installer ends with "success" or a line starting with "error:"
function updateResult(log) {
    const last = log.replace(/\x1b\[[0-9;]*m/g, '').trim().split('\n').at(-1);
    if (last === 'success') return { state: 'success' };
    if (last.startsWith('error:')) return { state: 'error', detail: last.slice(6).trim() };
    return null;
}

// Local rebuilds can carry a higher APK revision for the same upstream release.
function revisionAhead(current, next) {
    const installed = /^(.*)-r(\d+)$/.exec(current);
    const latest = /^(.*)-r(\d+)$/.exec(next);
    return !!(installed && latest && installed[1] === latest[1] && +installed[2] > +latest[2]);
}

const coreTitles = { prizrak: 'Prizrak-Core', meta: 'Mihomo Meta', alpha: 'Mihomo Alpha', 'prizrak-kroha': 'Prizrak-Kroha', 'prizrak-kroha-upx': 'Prizrak-Kroha UPX' };

function versionRows(info, currentCore, running, updateDashboard) {
    const installed = info.installed ?? {};
    const latest = info.latest ?? {};
    const core = info.core ?? {};
    let updateAvailable = false;
    const row = function (title, current, next, isPackage = false) {
        let status;
        if (next == null) {
            status = '-';
        } else if (current == null) {
            status = E('strong', { 'data-tone': 'off' }, _('Not installed'));
            updateAvailable = true;
        } else if (isPackage && revisionAhead(current, next)) {
            status = E('span', { 'data-tone': 'info' }, [_('Installed revision is newer')]);
        } else if (current !== next) {
            status = E('strong', { 'data-tone': 'info' }, _('Update available'));
            updateAvailable = true;
        } else {
            status = E('span', { 'data-tone': 'on' }, _('Up to date'));
        }
        return [title, current ?? '-', next ?? '-', status];
    };
    const rows = [
        row(`${_('App')} (luci-app-exodus)`, installed['luci-app-exodus'], latest['luci-app-exodus'], true),
        row(`${_('Service')} (exodus)`, installed['exodus'], latest['exodus'], true),
        row(currentCore ? `${_('Core')} (${coreTitles[currentCore]})` : _('Core'), core.installed, core.latest)
    ];

    // Only the running core can update the dashboard, independently of the packages.
    const dashboard = info.dashboard;
    if (dashboard && dashboard.url) {
        const names = [[/miboard/i, 'MIBoard'], [/zashboard/i, 'Zashboard'], [/metacubexd/i, 'MetaCubeXD'], [/yacd/i, 'YACD'], [/razord/i, 'Razord']];
        const name = (names.find((n) => n[0].test(dashboard.url)) ?? [null, _('Dashboard')])[1];
        let status;
        if (!dashboard.installed) {
            status = E('strong', { 'data-tone': 'off' }, _('Not installed'));
        } else if (dashboard.update === true) {
            status = E('strong', { 'data-tone': 'info' }, _('Update available'));
        } else if (dashboard.update === false) {
            status = E('span', { 'data-tone': 'on' }, _('Up to date'));
        } else {
            status = E('span', {}, '-');
        }
        const cell = E('span', {}, [status]);
        if (dashboard.update !== false && !running) {
            cell.append(E('div', [_('Start Exodus to update the dashboard.')]));
        } else if (dashboard.update !== false) {
            cell.append(' ', E('button', { type: 'button', class: 'btn cbi-button cbi-button-positive', click: updateDashboard }, _('Update Dashboard')));
        }
        rows.push([`${_('Dashboard')} (${name})`, dashboard.version ?? '-', dashboard.latest ?? '-', cell]);
    }

    return { updateAvailable, items: rows.map(([name, current, next, status]) =>
        E('li', [E('strong', [name]), E('dl', [
            E('div', [E('dt', [_('Installed')]), E('dd', [current])]),
            E('div', [E('dt', [_('Latest')]), E('dd', [next])])
        ]), E('div', { class: 'exodus-version-status' }, [status])])
    ) };
}

return view.extend({
    load: function () {
        return nikki.getUpdateLog();
    },
    render: function (log) {
        const versions = E('ul', { class: 'exodus-versions', role: 'list' }, versionRows({}, null, false).items);
        let currentCore = null;
        let updateAvailable = false;
        const updateDashboard = ui.createHandlerFn(this, async function () {
            await nikki.updateDashboard();
            await refreshVersions();
        });

        const lowSpaceWidget = new ui.Checkbox('0', { id: 'low_space', disabled: true }).render();
        const lowSpace = lowSpaceWidget.querySelector('input');
        const coreSelect = E('select', { class: 'cbi-input-select', id: 'core' }, [E('option', { value: '' }, '—')]);
        const errorNote = E('div', { class: 'alert-message warning', hidden: '' });
        const checkStatus = E('span', { class: 'exodus-visually-hidden', role: 'status' });
        const releaseMeta = E('p', { class: 'exodus-update-meta', hidden: '' });
        const storage = E('p', { class: 'exodus-update-meta' });
        const drawStorage = info => {
            storage.textContent = `${_('Free flash space')}: ${formatSize(info.free_space)} · ${_('Core size')}: ${formatSize(info.core_size)}`;
        };
        drawStorage({});
        const lowSpaceRow = nikki.compactHelp(E('div', { class: 'cbi-value', id: 'exodus-low-space', 'data-name': 'low_space' }, [
            E('label', { class: 'cbi-value-title', for: lowSpace.id }, [_('Low flash space')]),
            E('div', { class: 'cbi-value-field' }, [lowSpaceWidget,
                E('div', { id: 'exodus-low-space-help', class: 'cbi-value-description' }, [_('Removes the current core first. The proxy stays off until the new core is installed.')])])
        ]), ['low_space']);
        lowSpace.setAttribute('aria-describedby', 'exodus-low-space-help');

        const logView = E('textarea', { id: 'exodus-update-log', class: 'cbi-input-textarea exodus-code', rows: 12, readonly: '', wrap: 'off', 'aria-label': _('Update Log') });
        logView.value = log ?? '';
        const updateLog = E('details', { class: 'exodus-group exodus-update-log', open: logView.value ? '' : null }, [
            E('summary', [E('h3', [_('Update Log')])]), logView
        ]);
        const outcome = E('p', { class: 'exodus-measure', role: 'status' });
        let pending = false;
        let checking = false;
        const showResult = function (result, previous = false) {
            outcome.dataset.tone = !result ? 'info' : result.state === 'success' ? 'on' : 'off';
            if (!result) {
                outcome.textContent = logView.value ? _('The update log has no final result.') : _('No update recorded.');
            } else if (result.state === 'success') {
                outcome.textContent = previous ? _('Last update succeeded.') : _('Update succeeded. Check for updates to refresh the versions above.');
            } else {
                outcome.replaceChildren(E('strong', [_('Update failed:')]), ' ', result.detail, ' ',
                    E('a', { href: '#exodus-update-log', 'data-tone': 'info', click: () => { updateLog.open = true; } }, [_('Read update log')]));
            }
        };
        showResult(updateResult(logView.value), true);

        const pollLog = async function () {
            const log = await nikki.getUpdateLog();
            logView.value = log;
            const result = updateResult(log);
            if (result) {
                poll.remove(pollLog);
                pending = false;
                syncUpdateButton();
                showResult(result);
            }
        };

        const updateButton = E('button', {
            type: 'button', class: 'btn cbi-button cbi-button-positive', 'data-tone': 'on',
            click: async function () {
                if (updateButton.disabled) return;
                const coreChanged = coreSelect.value !== currentCore;
                let message = lowSpace.checked
                    ? _('The current core will be removed before the new one is installed. If the update fails, the proxy will not work until the update is done again. Continue?')
                    : _('The proxy will be restarted during the update. Continue?');
                if (coreChanged) {
                    message = `${_('%s will be installed instead of %s.').format(coreTitles[coreSelect.value], coreTitles[currentCore])} ${message}`;
                }
                if (!confirm(message)) {
                    return;
                }
                const requestedCore = coreChanged ? coreSelect.value : '';
                pending = true;
                syncUpdateButton();
                outcome.dataset.tone = 'info';
                outcome.textContent = _('Update in progress. Do not disconnect the router.');
                try {
                    await nikki.update(lowSpace.checked, requestedCore);
                    logView.value = '';
                    updateLog.open = true;
                    poll.add(pollLog, 2);
                } catch (err) {
                    pending = false;
                    syncUpdateButton();
                    showResult({ state: 'error', detail: err.message });
                }
            }
        });
        const syncUpdateButton = function () {
            const coreChanged = currentCore != null && coreSelect.value !== currentCore;
            coreSelect.disabled = lowSpace.disabled = pending || currentCore == null;
            updateButton.disabled = pending || checking || (!updateAvailable && !coreChanged);
            updateButton.textContent = coreChanged ? _('Change Core') : _('Update');
            check.setAttribute('aria-disabled', String(checking || pending));
        };
        const check = E('button', { type: 'button', class: 'btn cbi-button', 'data-tone': 'info', 'aria-busy': 'false', click: refreshVersions }, [_('Check for Updates')]);
        coreSelect.addEventListener('change', syncUpdateButton);
        syncUpdateButton();

        function showCheckError(detail) {
            errorNote.hidden = !detail;
            errorNote.textContent = detail ? `${_('Failed to check for updates:')} ${detail}` : '';
        }

        async function refreshVersions() {
            if (checking || pending || !check.isConnected) return;
            checking = true;
            checkStatus.textContent = '';
            check.classList.add('spinning');
            check.setAttribute('aria-busy', 'true');
            check.textContent = _('Checking for updates…');
            showCheckError(null);
            syncUpdateButton();
            try {
                const [info, state] = await Promise.all([
                    nikki.checkUpdate(), L.resolveDefault(nikki.serviceState(), { running: false })
                ]);
                if (!info.core) throw new Error(_('Try again using Check for Updates.'));
                const selected = currentCore && coreSelect.value !== currentCore ? coreSelect.value : null;
                if (!currentCore) {
                    lowSpace.checked = info.free_space != null && info.core_size != null && info.free_space < info.core_size * 1.2;
                }
                currentCore = Object.hasOwn(coreTitles, info.core.type) ? info.core.type : 'meta';
                // Kroha is offered only where the installer has a matching build.
                const choices = Object.keys(coreTitles).filter(type => info.kroha !== false || !type.startsWith('prizrak-kroha') || type === currentCore);
                const options = Array.from(coreSelect.options, option => option.value);
                if (options.length !== choices.length || choices.some((type, i) => type !== options[i])) {
                    coreSelect.replaceChildren(...choices.map(type => E('option', { value: type }, coreTitles[type])));
                }
                coreSelect.value = choices.includes(selected) ? selected : currentCore;
                const versionList = versionRows(info, currentCore, state.running, updateDashboard);
                updateAvailable = versionList.updateAvailable;
                versions.replaceChildren(...versionList.items);
                drawStorage(info);
                releaseMeta.textContent = `${_('Release')}: ${info.tag ?? '—'} · ${_('Architecture')}: ${info.arch ?? '—'} (${info.branch ?? '—'}) · ${_('Download')}: ${info.gh_proxy ? _('through gh-proxy at %s').format(info.gh_proxy) : _('directly from GitHub')}`;
                releaseMeta.hidden = false;
                showCheckError(info.error);
            } catch (err) {
                showCheckError(err.message || _('Try again using Check for Updates.'));
            } finally {
                checkStatus.textContent = errorNote.textContent || (updateAvailable ? _('Update available') : _('No updates available.'));
                checking = false;
                check.classList.remove('spinning');
                check.setAttribute('aria-busy', 'false');
                check.textContent = _('Check for Updates');
                syncUpdateButton();
            }
        }

        // LuCI mounts render()'s result after this call returns. Let the browser paint it first.
        requestAnimationFrame(() => setTimeout(refreshVersions, 0));
        return nikki.withNavigation('update', E('div', { class: 'exodus-update' }, [
            E('h2', [_('Updates')]),
            E('section', { class: 'exodus-panel', 'aria-labelledby': 'exodus-versions-heading' }, [
                E('div', { class: 'exodus-panel-heading exodus-update-heading' }, [E('h3', { id: 'exodus-versions-heading' }, [_('Versions')]), check]),
                checkStatus, errorNote, versions, releaseMeta
            ]),
            E('section', { class: 'exodus-panel', 'aria-labelledby': 'exodus-install-heading' }, [
                E('div', { class: 'exodus-panel-heading' }, [E('h3', { id: 'exodus-install-heading' }, [_('Update settings')]),
                    E('a', { href: 'https://github.com/prettyleaf/openwrt-exodus#install--update', target: '_blank', rel: 'noopener noreferrer', 'data-tone': 'info' }, _('How To Use'))]),
                E('div', { class: 'exodus-update-controls' }, [
                    E('div', { class: 'cbi-value' }, [E('label', { class: 'cbi-value-title', for: 'core' }, [_('Core')]),
                        E('div', { class: 'cbi-value-field' }, [coreSelect])]),
                    lowSpaceRow
                ]),
                E('div', { class: 'exodus-actions exodus-update-footer' }, [
                    outcome,
                    E('div', { class: 'exodus-actions exodus-update-action' }, [storage, updateButton])
                ])
            ]),
            updateLog
        ]));
    },
    handleSaveApply: null,
    handleSave: null,
    handleReset: null
});
