'use strict';
'require form';
'require view';
'require uci';
'require fs';
'require poll';
'require tools.nikki as nikki';

return view.extend({
    load: function () {
        return Promise.all([
            uci.load('nikki'),
            nikki.getAppLog(),
            nikki.getCoreLog()
        ]);
    },
    render: function (data) {
        const appLog = data[1];
        const coreLog = data[2];

        let m, s, o;

        m = new form.Map('nikki');

        s = m.section(form.NamedSection, 'log', 'log', _('Log'));

        s.tab('log_config', _('Log Config'));

        o = s.taboption('log_config', form.Flag, 'clear_at_stop', _('Clear At Stop'));
        o.rmempty = false;

        o = s.taboption('log_config', form.Flag, 'scheduled_clear', _('Scheduled Clear'));
        o.rmempty = false;

        o = s.taboption('log_config', form.Value, 'scheduled_clear_cron', _('Scheduled Clear Cron'));
        o.retain = true;
        o.rmempty = false;
        o.depends('scheduled_clear', '1');

        o = s.taboption('log_config', form.Value, 'scheduled_clear_size_limit', _('Scheduled Clear Size Limit'));
        o.retain = true;
        o.rmempty = false;
        o.datatype = 'uinteger';
        o.depends('scheduled_clear', '1');

        o = s.taboption('log_config', form.ListValue, 'scheduled_clear_size_limit_unit', _('Scheduled Clear Size Limit Unit'));
        o.retain = true;
        o.rmempty = false;
        o.depends('scheduled_clear', '1');
        o.value('KB', 'KB');
        o.value('MB', 'MB');
        o.value('GB', 'GB');

        s.tab('app_log', _('App Log'));

        o = s.taboption('app_log', form.Button, 'clear_app_log');
        o.inputstyle = 'negative';
        o.inputtitle = _('Clear Log');
        o.onclick = function (ev, section_id) {
            if (!confirm(_('Clear the log? This cannot be undone.'))) return;
            return nikki.clearAppLog().then(() => appOption.getUIElement(section_id)?.setValue(''));
        };

        o = s.taboption('app_log', form.TextValue, '_app_log', _('App Log'));
        o.readonly = true;
        o.rows = 25;
        o.wrap = false;
        o.load = function (section_id) {
            return appLog;
        };
        o.write = function (section_id, formvalue) {
            return true;
        };
        const appOption = o;

        o = s.taboption('app_log', form.Button, 'scroll_app_log_to_bottom');
        o.inputtitle = _('Scroll To Bottom');
        o.onclick = function (_, section_id) {
            const element = m.lookupOption('_app_log', section_id)[0].getUIElement(section_id).node.firstChild;
            element.scrollTop = element.scrollHeight;
        };

        s.tab('core_log', _('Core Log'));

        o = s.taboption('core_log', form.Button, 'clear_core_log');
        o.inputstyle = 'negative';
        o.inputtitle = _('Clear Log');
        o.onclick = function (ev, section_id) {
            if (!confirm(_('Clear the log? This cannot be undone.'))) return;
            return nikki.clearCoreLog().then(() => coreOption.getUIElement(section_id)?.setValue(''));
        };

        o = s.taboption('core_log', form.TextValue, '_core_log', _('Core Log'));
        o.readonly = true;
        o.rows = 25;
        o.wrap = false;
        o.load = function (section_id) {
            return coreLog;
        };
        o.write = function (section_id, formvalue) {
            return true;
        };
        const coreOption = o;

        o = s.taboption('core_log', form.Button, 'scroll_core_log_to_bottom');
        o.inputtitle = _('Scroll To Bottom');
        o.onclick = function (_, section_id) {
            const element = m.lookupOption('_core_log', section_id)[0].getUIElement(section_id).node.firstChild;
            element.scrollTop = element.scrollHeight;
        };

        s.tab('debug_log', _('Debug Log'));

        o = s.taboption('debug_log', form.Button, '_generate_download_debug_log');
        o.inputstyle = 'action';
        o.inputtitle = _('Generate & Download');
        o.onclick = function () {
            return nikki.debug().then(function () {
                fs.read_direct(nikki.debugLogPath, 'blob').then(function (data) {
                    // create url
                    const url = window.URL.createObjectURL(data, { type: 'text/markdown' });
                    // create link
                    const link = document.createElement('a');
                    link.href = url;
                    link.download = 'debug.log';
                    // append to body
                    document.body.appendChild(link);
                    // download
                    link.click();
                    // remove from body
                    document.body.removeChild(link);
                    // revoke url
                    window.URL.revokeObjectURL(url);
                });
            });
        };

        let paused = false;
        let generation = 0;
        const refresh = async () => {
            if (paused || !m.root?.isConnected) return;
            const request = ++generation;
            const logs = await Promise.all([nikki.getAppLog(), nikki.getCoreLog()]);
            if (paused || request !== generation) return;
            [appOption, coreOption].forEach((option, index) => {
                const widget = option.getUIElement('log');
                if (logs[index] != null && widget && widget.getValue() !== logs[index]) widget.setValue(logs[index]);
            });
        };
        m.renderContents = async function (...args) {
            const node = await form.Map.prototype.renderContents.apply(this, args);
            const buttons = ['app_log', 'core_log'].map(tab => {
                const button = E('button', { type: 'button', class: 'btn cbi-button exodus-log-pause', 'aria-pressed': String(paused),
                    click: () => {
                        paused = !paused;
                        generation++;
                        buttons.forEach(btn => btn.setAttribute('aria-pressed', String(paused)));
                        if (paused) poll.remove(refresh);
                        else { poll.add(refresh); refresh(); }
                    } }, [_('Pause live updates')]);
                node.querySelector(`[data-tab="${tab}"][data-tab-title]`).prepend(E('div', { class: 'exodus-log-controls' }, [button]));
                return button;
            });
            return node;
        };
        return nikki.accessibleMap(m).render().then(node => {
            poll.add(refresh);
            return nikki.withNavigation('log', node);
        });
    }
});