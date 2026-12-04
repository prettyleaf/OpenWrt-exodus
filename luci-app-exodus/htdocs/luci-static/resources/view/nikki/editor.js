'use strict';
'require view';
'require uci';
'require fs';
'require tools.nikki as nikki';

return view.extend({
    load: function () {
        return Promise.all([
            uci.load('nikki'), nikki.listProfiles(), nikki.listRuleProviders(), nikki.listProxyProviders()
        ]);
    },
    render: function (data) {
        const canWrite = L.hasViewPermission();
        const [ , profiles, ruleProviders, proxyProviders ] = data;
        const choose = E('select', { id: 'exodus-editor-file', class: 'cbi-input-select' }, [E('option', { value: '' }, [_('Choose File')])]);
        function add(path, title) {
            choose.append(E('option', { value: path }, [title]));
        }
        profiles.forEach(file => add(`${nikki.profilesDir}/${file.name}`, nikki.profileLabel(file.name)));
        uci.sections('nikki', 'subscription').filter(item => item.url !== 'http://example.com/default.yaml')
            .forEach(item => add(`${nikki.subscriptionsDir}/${item['.name']}.yaml`, nikki.profileLabel(item.name || _('Subscription'), true)));
        ruleProviders.forEach(file => add(`${nikki.ruleProvidersDir}/${file.name}`, `${_('Rule Provider:')} ${file.name}`));
        proxyProviders.forEach(file => add(`${nikki.proxyProvidersDir}/${file.name}`, `${_('Proxy Provider:')} ${file.name}`));
        add(nikki.mixinFilePath, _('File for Mixin'));
        add(nikki.runProfilePath, _('Profile for Startup'));

        const text = E('textarea', { class: 'cbi-input-textarea exodus-code', rows: 24, wrap: 'off', spellcheck: 'false', 'aria-label': _('File contents') });
        const status = E('p', { class: 'exodus-measure', role: 'status' }, [_('Choose an existing file to view or edit it.')]);
        const save = E('button', { type: 'button', class: 'btn cbi-button' }, [_('Save file')]);
        const apply = E('button', { type: 'button', class: 'btn cbi-button cbi-button-apply' }, [_('Save and reload Exodus')]);
        const restart = E('button', { type: 'button', class: 'btn cbi-button' }, [_('Save and restart Exodus')]);
        const fileActions = E('div', { class: 'exodus-actions' }, [apply, save, restart]);
        const input = E('div', { class: 'exodus-editor-input' }, [text, canWrite ? fileActions : '']);
        let path = '';
        let original = '';
        let busy = false;
        const dirty = () => path && text.value !== original;
        function sync() {
            input.hidden = !path;
            text.readOnly = !canWrite || busy;
            choose.disabled = busy;
            [save, apply, restart].forEach(button => button.setAttribute('aria-disabled', String(busy)));
        }
        const canDiscard = () => !dirty() || window.confirm(_('Discard unsaved changes to this file?'));
        window.addEventListener('beforeunload', ev => {
            if (dirty()) {
                ev.preventDefault();
                ev.returnValue = '';
            }
        });

        choose.addEventListener('change', async () => {
            if (!canDiscard()) {
                choose.value = path;
                return;
            }
            const requested = choose.value;
            path = '';
            original = text.value = '';
            if (!requested) {
                sync();
                status.textContent = _('Choose an existing file to view or edit it.');
                return;
            }
            busy = true;
            sync();
            status.textContent = _('Reading file…');
            try {
                original = text.value = await fs.read_direct(requested);
                path = requested;
                status.textContent = canWrite ? _('Saving writes the file. Reload or restart to apply it to Exodus.') : _('Read-only access');
            } catch (err) {
                choose.value = '';
                status.textContent = `${_('Could not read the file:')} ${err.message}`;
            } finally {
                busy = false;
                sync();
                choose.focus();
            }
        });
        this.saveFile = async () => {
            const content = text.value;
            if (content !== original) await nikki.writefile(path, content);
            original = content;
            status.textContent = _('File saved.');
        };
        const run = async action => {
            if (busy || !path || !canWrite) return;
            if (action && !window.confirm(_('Apply this file and interrupt the proxy briefly?'))) return;
            busy = true;
            sync();
            status.textContent = _('Saving file…');
            try {
                if (action) {
                    await this.handleSaveApply(null, action);
                    status.textContent = _('File saved and apply requested. Check the system log for service status.');
                } else {
                    await this.handleSave();
                }
            } catch (err) {
                status.textContent = dirty()
                    ? `${_('Could not write the file. Exodus was not restarted:')} ${err.message}`
                    : `${_('File saved, but applying it failed:')} ${err.message}`;
            } finally {
                busy = false;
                sync();
            }
        };
        save.addEventListener('click', () => run(null));
        apply.addEventListener('click', () => run('0'));
        restart.addEventListener('click', () => run('1'));
        sync();
        return nikki.withNavigation('editor', E([], [
            E('h2', [_('Editor')]),
            E('div', { class: 'cbi-section exodus-editor' }, [
                E('label', { for: 'exodus-editor-file' }, [_('File')]), choose, status, input
            ])
        ]));
    },
    handleSave: function () {
        return this.saveFile();
    },
    handleSaveApply: function (ev, mode) {
        return this.handleSave(ev).then(() => mode === '0' ? nikki.reload() : nikki.restart());
    },
    addFooter: function () {}
});
