'use strict';
'require form';
'require view';
'require uci';
'require poll';
'require network';
'require ui';
'require tools.nikki as nikki';

function overviewService(state, missing, pending) {
    if (pending != null) return { label: pending ? _('Turning on…') : _('Turning off…'), action: pending ? 'start' : 'stop', tone: pending ? 'on' : 'off' };
    if (!state) return { label: _('Service status unavailable'), action: null, tone: 'info', hint: _('Check the system log for details.') };
    if (state.running) return { label: _('Proxy is running'), action: 'stop', tone: 'on', hint: _('Connection details are available on the dashboard.') };
    return {
        label: _('Proxy is stopped'), action: missing ? 'setup' : 'start', tone: 'off',
        hint: missing ? _('Add a profile and select it below to start the proxy.') : _('A profile is selected. You can start the proxy.')
    };
}

function overviewFact(title, value) {
    return E('div', { class: 'exodus-fact' }, [E('dt', [title]), E('dd', [value])]);
}

function serviceView(core, state, getFacts, beforeStart) {
    const canWrite = L.hasViewPermission();
    const status = E('strong', { role: 'status' });
    const hint = E('p');
    const feedback = E('div', { role: 'status' });
    const autostartValue = E('span');
    const actions = E('div', { class: 'exodus-actions exodus-service-actions' });
    const power = E('button', { type: 'button', class: 'btn cbi-button' });
    const setup = E('div', { class: 'exodus-actions', hidden: '' }, [
        E('a', { class: 'btn primary', href: L.url('admin/services/nikki/profile') + '#exodus-subscriptions' }, [_('Add subscription')]),
        E('a', { href: L.url('admin/services/nikki/profile') + '#exodus-upload' }, [_('Upload a file')])
    ]);
    const dashboard = E('a', { class: 'btn', 'data-tone': 'info', href: L.url('admin/services/nikki/dashboard') }, [_('Open Dashboard')]);
    actions.append(setup, dashboard, power);
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    icon.setAttribute('class', 'exodus-status-icon');
    icon.setAttribute('viewBox', '0 0 32 32');
    icon.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(icon.namespaceURI, 'path');
    path.setAttribute('d', 'M16 4v11m6-7a11 11 0 1 1-12 0');
    icon.append(path);
    const panel = E('section', { class: 'exodus-panel', 'aria-labelledby': 'exodus-service-heading' }, [
        E('div', { class: 'exodus-panel-heading' }, [
            E('h3', { id: 'exodus-service-heading' }, [_('Service status')]),
            E('a', { class: 'exodus-log', 'data-tone': 'info', href: L.url('admin/services/nikki/log'), 'aria-label': _('Open system log') }, [_('Exodus Log'), E('span', { 'aria-hidden': 'true' }, [' →'])])
        ]),
        E('div', { class: 'exodus-service-body' }, [E('div', { class: 'exodus-status' }, [icon, E('div', [status, hint])]), actions]),
        feedback
    ]);
    let pending = null;
    let timer;
    let changingAutostart = false;
    const autostartWidget = new ui.Checkbox('0', { id: 'exodus_autostart', disabled: true }).render();
    const autostartInput = autostartWidget.querySelector('input');
    autostartInput.addEventListener('change', async function () {
        changingAutostart = true;
        const on = autostartInput.checked;
        draw();
        try {
            await nikki.setAutostart(on);
        } catch (e) {
            ui.addNotification(null, E('p', [e.message]), 'error');
        } finally {
            await refresh();
            changingAutostart = false;
            draw();
        }
    });
    const autostart = E('div', { class: 'cbi-value exodus-autostart' }, [
        E('label', { class: 'cbi-value-title', for: autostartInput.id }, [_('Autostart')]),
        E('div', { class: 'cbi-value-field' }, [autostartWidget])
    ]);

    function draw() {
        const { label, action, tone, hint: text } = overviewService(state, getFacts().missing, pending);
        if (status.textContent !== label) status.textContent = label;
        status.dataset.tone = icon.dataset.tone = tone;
        if (hint.textContent !== (text || '')) hint.textContent = text || '';
        const powerLabel = action === 'stop' ? _('Stop Exodus') : _('Start Exodus');
        if (power.textContent !== powerLabel) power.textContent = powerLabel;
        power.dataset.tone = action === 'stop' ? 'off' : 'on';
        power.setAttribute('aria-disabled', String(pending != null));
        power.hidden = !canWrite || (action !== 'start' && action !== 'stop');
        setup.hidden = !canWrite || action !== 'setup';
        dashboard.hidden = state?.running !== true;
        autostartValue.textContent = state ? (state.enabled ? _('Autostart enabled') : _('Autostart disabled')) : '—';
        autostartValue.dataset.tone = !state ? 'info' : state.enabled ? 'on' : 'off';
        autostartInput.disabled = changingAutostart || !state;
        if (!changingAutostart) autostartInput.checked = state?.enabled === true;
    }

    function refresh() {
        return L.resolveDefault(nikki.serviceState(), null).then(next => {
            state = next;
            if (pending != null && pending === state?.running) {
                clearTimeout(timer);
                pending = null;
            }
            draw();
        });
    }

    power.addEventListener('click', async () => {
        if (pending != null || !state || !canWrite) return;
        const on = !state.running;
        pending = on;
        feedback.replaceChildren();
        draw();
        try {
            if (on) await beforeStart();
            await nikki.power(on);
        } catch (err) {
            pending = null;
            draw();
            feedback.textContent = err.message;
            return;
        }
        if (pending == null) return;
        timer = setTimeout(() => {
            pending = null;
            draw();
            feedback.replaceChildren(on ? _('Could not confirm that Exodus started.') : _('Could not confirm that Exodus stopped.'), ' ',
                E('a', { href: L.url('admin/services/nikki/log') }, [_('Open system log')]));
        }, 30000);
        [1500, 4000, 8000].forEach(delay => setTimeout(refresh, delay));
    });

    draw();
    poll.add(refresh);
    return {
        overview: () => {
            const { name, scope } = getFacts();
            draw();
            return E('div', { class: 'exodus-summary' }, [
                E('div', { class: 'exodus-ribbon' }, [
                    E('dl', { class: 'exodus-ribbon-group' }, [overviewFact(_('Profile'), name), overviewFact(_('LAN scope at startup'), scope)]),
                    E('dl', { class: 'exodus-ribbon-group' }, [overviewFact(_('Autostart'), autostartValue),
                        overviewFact(_('Core'), core || '—')])
                ]), panel
            ]);
        },
        autostart: canWrite ? autostart : ''
    };
}

// the announce of the provider of the subscription in use: logo and title in the middle, the text, a link to the support
function renderProviderCard(meta) {
    const profile = uci.get('nikki', 'config', 'profile') ?? '';
    if (!profile.startsWith('subscription:')) {
        return '';
    }
    const section_id = profile.substring('subscription:'.length);
    const provider = meta[section_id] ?? {};
    if (!provider.announce) {
        return '';
    }
    return E('div', { class: 'cbi-section exodus-provider' }, [
        E('h3', {}, [nikki.providerLogo(provider.logo, 32), provider.title ?? uci.get('nikki', section_id, 'name') ?? section_id]),
        E('div', { class: 'exodus-provider-announce' }, [provider.announce]),
        provider.support_url ? E('a', { class: 'btn cbi-button cbi-button-action', href: provider.support_url, target: '_blank', rel: 'noopener noreferrer' }, [_('Support')]) : ''
    ]);
}

return view.extend({
    load: function () {
        return Promise.all([
            uci.load('nikki'),
            nikki.version(),
            L.resolveDefault(nikki.serviceState(), null),
            nikki.listProfiles(),
            network.getHostHints(),
            nikki.subscriptionMeta()
        ]);
    },
    render: function (data) {
        const subscriptions = uci.sections('nikki', 'subscription');
        const coreVersion = data[1].core ?? '';
        // the installer saves an alternative core, Prizrak-Core reports the same version as Mihomo Meta
        const coreTitle = { alpha: 'Mihomo Alpha', prizrak: 'Prizrak-Core', 'prizrak-kroha': 'Prizrak-Kroha', 'prizrak-kroha-upx': 'Prizrak-Kroha UPX' }[uci.get('nikki', 'update', 'core')] ?? 'Mihomo Meta';
        const profiles = data[3];
        const chosen = uci.get('nikki', 'config', 'profile') ?? '';
        const access = nikki.readLanAccessControl();
        const beforeStart = async function () {
            const staged = await uci.changes();
            if (staged.nikki?.length || (profileOption.formvalue('config') ?? '') !== chosen ||
                modeOption.formvalue('proxy') !== access.mode ||
                L.toArray(devicesOption.formvalue('proxy')).join(' ') !== access.devices.join(' ') ||
                coreOnly.formvalue('config') !== (uci.get('nikki', 'config', 'core_only') ?? '0')) {
                throw new Error(_('Save and apply your changes before starting Exodus.'));
            }
            if (nikki.profileMissing(await nikki.listProfiles())) {
                throw new Error(_('No profile to start: add a subscription or upload a file on the Profile page, then choose it here.'));
            }
        };
        const getFacts = () => {
            const selected = uci.get('nikki', 'config', 'profile') ?? '';
            const missing = nikki.profileMissing(profiles);
            const isFile = selected.startsWith('file:');
            const section = selected.startsWith('subscription:') ? selected.slice('subscription:'.length) : '';
            const isExample = section && uci.get('nikki', section, 'url') === 'http://example.com/default.yaml';
            const name = !selected || isExample ? _('No profile selected') : missing ? _('Selected profile unavailable')
                : isFile ? selected.slice('file:'.length) : uci.get('nikki', section, 'name') || _('Subscription');
            return { name, missing, scope: nikki.lanScope() };
        };
        const service = serviceView(coreVersion ? `${coreTitle} ${coreVersion}` : coreTitle, data[2], getFacts, beforeStart);
        const hosts = data[4].hosts;
        const meta = data[5];

        let m, s, o;

        m = new form.Map('nikki', _('Exodus'));
        m.renderContents = async function (...args) {
            const root = await form.Map.prototype.renderContents.apply(this, args);
            const sections = Array.from(root.children).slice(1).filter(node => node !== startupDetails);
            root.classList.add('exodus-app');
            root.append(service.overview(), E('section', { class: 'exodus-panel exodus-settings', 'aria-labelledby': 'exodus-settings-heading' }, [
                E('div', { class: 'exodus-panel-heading' }, [E('h3', { id: 'exodus-settings-heading' }, [_('Profile and LAN rules')])]),
                ...sections
            ]), startupDetails);
            return nikki.compactHelp(root, ['profile', '_access_devices']);
        };

        s = m.section(form.NamedSection, 'config', 'config');
        o = s.option(form.ListValue, 'profile', _('Profile'), _('Save and apply your changes before starting Exodus.'));
        o.optional = true;
        o.placeholder = _('Select a profile');
        const profileOption = o;

        for (const profile of profiles) {
            o.value('file:' + profile.name, nikki.profileLabel(profile.name));
        };

        for (const subscription of subscriptions) {
            if (subscription.url && subscription.url !== 'http://example.com/default.yaml') {
                o.value('subscription:' + subscription['.name'], nikki.profileLabel(subscription.name || _('Subscription'), true));
            }
        };

        s = m.section(form.NamedSection, 'config', 'config');
        s.render = () => renderProviderCard(meta);

        s = m.section(form.NamedSection, 'proxy', 'proxy');
        s.render = function () {
            const notes = [];
            if (uci.get('nikki', 'proxy', 'enabled') !== '1' || uci.get('nikki', 'proxy', 'lan_proxy') !== '1') {
                notes.push(_('LAN Proxy is disabled on the Advanced page, device selection has no effect.'));
            }
            if (nikki.readLanAccessControl().custom) {
                notes.push(_('LAN Access Control rules were customized on the Advanced page. Changing the mode or the devices here will replace them.'));
            }
            this.description = notes.map((note) => `<div class="alert-message warning">${note}</div>`).join('');
            return form.NamedSection.prototype.render.apply(this, arguments);
        };

        o = s.option(form.ListValue, 'access_mode', _('LAN scope'));
        o.widget = 'radio';
        o.renderWidget = function (...args) {
            const group = form.ListValue.prototype.renderWidget.apply(this, args);
            group.classList.add('exodus-scope');
            group.setAttribute('role', 'radiogroup');
            group.setAttribute('aria-label', _('LAN scope'));
            for (const choice of Array.from(group.childNodes)) {
                if (choice.nodeType !== Node.ELEMENT_NODE) {
                    choice.remove(); // LuCI adds non-breaking-space nodes between horizontal radios.
                    continue;
                }
                const [, label, caption] = choice.children;
                label.classList.add('btn');
                label.append(caption.textContent);
                caption.remove();
            }
            return group;
        };
        o.default = 'exclude';
        o.rmempty = false;
        o.value('exclude', _('All devices except selected'));
        o.value('include', _('Only selected devices'));
        const modeOption = o;

        o = s.option(form.DynamicList, '_access_devices', _('LAN devices'), _('Use a MAC or IP address. A known IP is saved as a MAC and matches both IPv4 and IPv6. Unknown IPs match only that address.'));
        const devicesOption = o;
        o.datatype = 'or(macaddr, ip4addr, ip6addr)';
        o.forcewrite = true;

        // an ip matches only one address family, the other one would still go through the core
        const macByIp = {};
        for (const mac in hosts) {
            const host = hosts[mac];
            const hint = [host.name, host.ipaddrs?.[0]].filter(Boolean).join(', ');
            o.value(mac, hint ? '%s (%s)'.format(mac, hint) : mac);
            for (const ip of [...(host.ipaddrs ?? []), ...(host.ip6addrs ?? [])]) {
                macByIp[ip.toLowerCase()] = mac;
            }
        };

        o.load = function () {
            return nikki.readLanAccessControl().devices;
        };
        // rewrite lan access control only when the mode or the devices were changed here, to keep rules customized on the advanced page
        o.syncDevices = function (section_id, devices) {
            const mode = this.section.formvalue(section_id, 'access_mode');
            const modeChanged = mode !== (this.section.cfgvalue(section_id, 'access_mode') ?? 'exclude');
            const devicesChanged = devices.join(' ') !== L.toArray(this.cfgvalue(section_id)).join(' ');
            if (modeChanged || devicesChanged) {
                nikki.writeLanAccessControl(mode, [...new Set(devices.map((device) => macByIp[device.toLowerCase()] ?? device))]);
            }
        };
        o.write = function (section_id, formvalue) {
            this.syncDevices(section_id, L.toArray(formvalue));
        };
        o.remove = function (section_id) {
            this.syncDevices(section_id, []);
        };

        s = m.section(form.NamedSection, 'config', 'config');
        let startupDetails;
        s.render = function (...args) {
            return form.NamedSection.prototype.render.apply(this, args).then(node => {
                node.querySelector('.cbi-section-node').append(service.autostart);
                startupDetails = E('details', { class: 'exodus-group exodus-startup', open: startupDetails?.open ? '' : null }, [
                    E('summary', [E('h3', [_('Startup options')])]),
                    node
                ]);
                return startupDetails;
            });
        };
        s.parse = async function (...args) {
            try {
                return await form.NamedSection.prototype.parse.apply(this, args);
            } catch (err) {
                if (startupDetails) startupDetails.open = true;
                throw err;
            }
        };

        o = s.option(form.Value, 'start_delay', _('Start Delay'));
        o.datatype = 'uinteger';
        o.placeholder = _('Start Immidiately');

        o = s.option(form.Flag, 'scheduled_restart', _('Scheduled Restart'));
        o.rmempty = false;

        o = s.option(form.Value, 'scheduled_restart_cron', _('Scheduled Restart Cron'));
        o.retain = true;
        o.rmempty = false;
        o.depends('scheduled_restart', '1');

        o = s.option(form.Flag, 'test_profile', _('Test Profile'));
        o.rmempty = false;

        o = s.option(form.Flag, 'core_only', _('Core Only'));
        o.rmempty = false;
        const coreOnly = o;

        return nikki.accessibleMap(m).render().then(node => nikki.withNavigation('config', node));
    }
});
