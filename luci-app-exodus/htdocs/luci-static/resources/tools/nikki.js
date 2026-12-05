'use strict';
'require baseclass';
'require uci';
'require fs';
'require rpc';
'require request';
'require dom';

const callRCList = rpc.declare({
    object: 'rc',
    method: 'list',
    params: ['name'],
    expect: { '': {} }
});

const callRCInit = rpc.declare({
    object: 'rc',
    method: 'init',
    params: ['name', 'action'],
    reject: true
});

const callFileWrite = rpc.declare({
    object: 'file',
    method: 'write',
    params: ['path', 'data', 'append', 'mode'],
    reject: true
});

const callNikkiVersion = rpc.declare({
    object: 'luci.nikki',
    method: 'version',
    expect: { '': {} }
});

const callNikkiProfile = rpc.declare({
    object: 'luci.nikki',
    method: 'profile',
    params: ['defaults'],
    expect: { '': {} }
});

const callNikkiUpdateSubscription = rpc.declare({
    object: 'luci.nikki',
    method: 'update_subscription',
    params: ['section_id'],
    expect: { '': {} }
});

const callNikkiSubscriptionMeta = rpc.declare({
    object: 'luci.nikki',
    method: 'subscription_meta',
    expect: { '': {} }
});

const callNikkiDashboardTheme = rpc.declare({
    object: 'luci.nikki',
    method: 'dashboard_theme',
    expect: { '': {} }
});

const callNikkiAPI = rpc.declare({
    object: 'luci.nikki',
    method: 'api',
    params: ['method', 'path', 'query', 'body'],
    expect: { '': {} }
});

const callNikkiGetIdentifiers = rpc.declare({
    object: 'luci.nikki',
    method: 'get_identifiers',
    expect: { '': {} }
});

const callNikkiHwid = rpc.declare({
    object: 'luci.nikki',
    method: 'hwid',
    expect: { '': {} }
});

const callNikkiDebug = rpc.declare({
    object: 'luci.nikki',
    method: 'debug',
    expect: { '': {} }
});

const callNikkiHardUpdate = rpc.declare({
    object: 'luci.nikki',
    method: 'hard_update',
    expect: { '': {} }
});

const callNikkiCheckUpdate = rpc.declare({
    object: 'luci.nikki',
    method: 'check_update',
    expect: { '': {} }
});

const callNikkiUpdate = rpc.declare({
    object: 'luci.nikki',
    method: 'update',
    params: ['low_space', 'core'],
    expect: { '': {} }
});

const callNikkiPower = rpc.declare({
    object: 'luci.nikki',
    method: 'power',
    params: ['on'],
    expect: { '': {} }
});

const homeDir = '/etc/nikki';
const profilesDir = `${homeDir}/profiles`;
const subscriptionsDir = `${homeDir}/subscriptions`;
const mixinFilePath = `${homeDir}/mixin.yaml`;
const runDir = `${homeDir}/run`;
const runProfilePath = `${runDir}/config.yaml`;
const providersDir = `${runDir}/providers`;
const ruleProvidersDir = `${providersDir}/rule`;
const proxyProvidersDir = `${providersDir}/proxy`;
const logDir = `/var/log/nikki`;
const appLogPath = `${logDir}/app.log`;
const coreLogPath = `${logDir}/core.log`;
const debugLogPath = `${logDir}/debug.log`;
const updateLogPath = `${logDir}/update.log`;
const nftDir = `${homeDir}/nftables`;

return baseclass.extend({
    homeDir: homeDir,
    profilesDir: profilesDir,
    subscriptionsDir: subscriptionsDir,
    mixinFilePath: mixinFilePath,
    runDir: runDir,
    runProfilePath: runProfilePath,
    ruleProvidersDir: ruleProvidersDir,
    proxyProvidersDir: proxyProvidersDir,
    appLogPath: appLogPath,
    coreLogPath: coreLogPath,
    debugLogPath: debugLogPath,
    updateLogPath: updateLogPath,

    status: async function () {
        return (await callRCList('nikki'))?.nikki?.running;
    },

    reload: function () {
        return callRCInit('nikki', 'reload');
    },

    restart: function () {
        return callRCInit('nikki', 'restart');
    },

    // running: the service runs now, enabled: its init script starts it at boot
    serviceState: async function () {
        const service = (await callRCList('nikki'))?.nikki;
        if (typeof service?.running !== 'boolean' || typeof service.enabled !== 'boolean') {
            throw new Error(_('Service status unavailable'));
        }
        return { running: service.running, enabled: service.enabled };
    },

    // turns the service on or off and keeps it so in the config
    power: async function (on) {
        if (!(await callNikkiPower(on)).success) {
            throw new Error(_('The service did not accept the request.'));
        }
    },

    setAutostart: function (on) {
        return callRCInit('nikki', on ? 'enable' : 'disable');
    },

    writefile: function (path, data, mode) {
        data = (data != null) ? String(data) : '';
        mode = (mode != null) ? mode : 0o644;

        const encoder = new TextEncoder();
        const decoder = new TextDecoder();
        const chunkSize = 8 * 1024;

        const bytes = encoder.encode(data);

        if (bytes.length <= chunkSize) {
            return callFileWrite(path, data, false, mode);
        }

        let promise = Promise.resolve();
        for(let offset = 0; offset < bytes.length; offset += chunkSize) {
            const chunkStart = offset;
            const chunkEnd = Math.min(offset + chunkSize, bytes.length);
            const isLastChunk = chunkEnd === bytes.length;
            const chunkBytes = bytes.slice(chunkStart, chunkEnd);
            const chunk = decoder.decode(chunkBytes, { stream: !isLastChunk });
            const append = offset > 0;
            promise = promise.then(() => callFileWrite(path, chunk, append, mode));
        }

        return promise;
    },

    version: function () {
        return callNikkiVersion();
    },

    profile: function (defaults) {
        return callNikkiProfile(defaults);
    },

    updateSubscription: function (section_id) {
        return callNikkiUpdateSubscription(section_id);
    },

    // what the providers told in the headers: title, announce, support_url, logo and interval, by subscription section id
    subscriptionMeta: function () {
        return L.resolveDefault(callNikkiSubscriptionMeta(), {});
    },

    // logo of a provider, it disappears when it does not load
    providerLogo: function (src, size) {
        if (!src) {
            return '';
        }
        const img = E('img', { src: src, alt: '', referrerpolicy: 'no-referrer', loading: 'lazy', style: `width: ${size}px; height: ${size}px; object-fit: contain; border-radius: 4px; vertical-align: middle; margin-right: .5em;` });
        img.addEventListener('error', () => img.remove());
        return img;
    },

    updateDashboard: function () {
        return callNikkiAPI('POST', '/upgrade/ui');
    },

    // the panel is served by the core on its api port, null when the profile has no api
    // global-mode: false of the provider of the subscription in use hides the mode switch of miboard (hideMode), the other panels ignore it
    dashboardUrl: async function () {
        const profile = await callNikkiProfile({
            'external-ui-name': null,
            'external-ui-url': null,
            'external-controller': null,
            'external-controller-tls': null,
            'secret': null
        });
        const uiName = profile['external-ui-name'];
        const apiListen = profile['external-controller'];
        const apiTLSListen = profile['external-controller-tls'];
        const apiSecret = profile['secret'] ?? '';
        if (!apiListen && !apiTLSListen) {
            return null;
        }

        let protocol;
        let port;
        if (apiTLSListen) {
            protocol = 'https';
            port = apiTLSListen.substring(apiTLSListen.lastIndexOf(':') + 1);
        } else {
            protocol = 'http';
            port = apiListen.substring(apiListen.lastIndexOf(':') + 1);
        }

        const host = window.location.hostname;
        const address = host.includes(':') && !host.startsWith('[') ? `[${host}]` : host;
        const path = uiName ? `/ui/${uiName}/` : '/ui/';
        const origin = `${protocol}://${address}:${port}`;
        // theme: the colors of exodus, rpcd copies miboard-theme.css next to the panel, miboard takes plain http only from its own origin
        await L.resolveDefault(callNikkiDashboardTheme(), null);
        // the update page of exodus updates the core, so miboard and zashboard hide their own core update; tun is a mode of the mixin here and stays
        const params = {
            host: host,
            hostname: host,
            port: port,
            secret: apiSecret,
            label: 'Exodus',
            disableUpgradeCore: '1',
            theme: `${origin}${path}exodus-theme.css`
        };
        await uci.load('nikki');
        const profileName = uci.get('nikki', 'config', 'profile') ?? '';
        if (profileName.startsWith('subscription:')) {
            const meta = await this.subscriptionMeta();
            if ((meta[profileName.substring('subscription:'.length)] ?? {}).global_mode === false) {
                params.hideMode = '1';
            }
        }
        const query = new URLSearchParams(params).toString();
        // zashboard, metacubexd and miboard keep the backends they know and take a new secret of the link only on their setup page, yacd reads the query
        const setup = /yacd/i.test(profile['external-ui-url'] ?? '') ? '' : `#/setup?${query}`;
        return `${origin}${path}?${query}${setup}`;
    },

    openDashboard: async function () {
        const url = await this.dashboardUrl();
        if (!url) {
            return Promise.reject('API has not been configured');
        }

        setTimeout(function () { window.open(url, '_blank') }, 0);

        return Promise.resolve();
    },

    getIdentifiers: function () {
        return callNikkiGetIdentifiers();
    },

    // the profile cannot start: none is chosen, its file or subscription was removed, or it is the example subscription of the default config
    // files: the list of listProfiles()
    profileMissing: function (files) {
        const profile = uci.get('nikki', 'config', 'profile') ?? '';
        if (profile.startsWith('file:')) {
            return !files.some((file) => file.name === profile.substring('file:'.length));
        }
        if (profile.startsWith('subscription:')) {
            const url = uci.get('nikki', profile.substring('subscription:'.length), 'url');
            return !url || url === 'http://example.com/default.yaml';
        }
        return true;
    },

    listProfiles: function () {
        return L.resolveDefault(fs.list(this.profilesDir), []);
    },

    listRuleProviders: function () {
        return L.resolveDefault(fs.list(this.ruleProvidersDir), []);
    },

    listProxyProviders: function () {
        return L.resolveDefault(fs.list(this.proxyProvidersDir), []);
    },

    getAppLog: function () {
        return L.resolveDefault(fs.read_direct(this.appLogPath));
    },

    getCoreLog: function () {
        return L.resolveDefault(fs.read_direct(this.coreLogPath));
    },

    clearAppLog: function () {
        return this.writefile(this.appLogPath, '');
    },

    clearCoreLog: function () {
        return this.writefile(this.coreLogPath, '');
    },

    debug: function () {
        return callNikkiDebug();
    },

    hwid: function () {
        return callNikkiHwid();
    },

    hardUpdate: function () {
        return callNikkiHardUpdate();
    },

    checkUpdate: function () {
        return callNikkiCheckUpdate();
    },

    update: async function (lowSpace, core) {
        if (!(await callNikkiUpdate(lowSpace, core)).success) {
            throw new Error(_('The update process did not start.'));
        }
    },

    getUpdateLog: function () {
        return L.resolveDefault(fs.read_direct(this.updateLogPath), '');
    },

    profileLabel: function (name, subscription = false) {
        return `${subscription ? '🌐' : '📄'} ${name}`;
    },

    compactHelp: function (root, fields) {
        const selector = '.cbi-value[data-name]';
        const rows = root.matches(selector) ? [root] : root.querySelectorAll(selector);
        for (const row of rows) {
            if (!fields.includes(row.dataset.name)) continue;
            const label = row.querySelector(':scope > label.cbi-value-title');
            const field = row.querySelector(':scope > .cbi-value-field');
            const description = field?.querySelector(':scope > .cbi-value-description');
            if (!label || !description || !description.textContent.trim()) continue;
            const id = `${row.id}-help`;
            const trigger = E('button', { type: 'button', class: 'exodus-help-trigger',
                'aria-label': _('Help: %s').format(label.textContent.trim()), 'aria-describedby': id, popovertarget: id }, [
                // A child activates the theme's .cbi-value-description:not(:empty) icon.
                E('span', { class: 'cbi-value-description exodus-help-icon', 'aria-hidden': 'true' }, [E('span', { hidden: '' })])
            ]);
            const help = E('div', { id, class: 'exodus-help-popover', popover: 'auto' });
            if (typeof help.showPopover !== 'function') continue;
            // LuCI's label listener looks for the widget in the label's next sibling.
            // Keep native label activation and find any non-native widget in the original field.
            const caption = label.cloneNode(true);
            caption.addEventListener('click', ev => {
                if (caption.control || ev.target.closest('a')) return;
                const id = CSS.escape(caption.htmlFor);
                const widget = field.querySelector(`#${id}, [data-widget-id="${id}"]`);
                widget?.click();
                widget?.focus();
            });
            help.append(...description.childNodes);
            description.remove();
            label.replaceWith(E('div', { class: 'exodus-help-title' }, [caption, trigger, help]));
            let hideTimer;
            let hovered = false;
            const hide = () => {
                if (hovered) hideTimer = setTimeout(() => { help.hidePopover(); hovered = false; }, 180);
            };
            trigger.addEventListener('pointerenter', ev => {
                if (ev.pointerType !== 'mouse') return;
                clearTimeout(hideTimer);
                if (help.matches(':popover-open')) return;
                hovered = true;
                help.showPopover();
            });
            trigger.addEventListener('pointerleave', hide);
            help.addEventListener('pointerenter', () => clearTimeout(hideTimer));
            help.addEventListener('pointerleave', hide);
            trigger.addEventListener('click', ev => {
                clearTimeout(hideTimer);
                if (hovered && help.matches(':popover-open')) ev.preventDefault();
                hovered = false;
            });
            let tracking;
            const position = () => {
                if (!help.matches(':popover-open')) {
                    if (!help.isConnected) tracking?.abort();
                    return;
                }
                const anchor = trigger.getBoundingClientRect();
                const { width, height } = help.getBoundingClientRect();
                const { clientWidth: w, clientHeight: h } = document.documentElement;
                const left = getComputedStyle(trigger).direction === 'rtl' ? anchor.right - width : anchor.left;
                help.style.left = `${Math.max(8, Math.min(left, w - width - 8))}px`;
                const top = anchor.bottom + height + 12 <= h ? anchor.bottom + 4 : anchor.top - height - 4;
                help.style.top = `${Math.max(8, top)}px`;
            };
            help.addEventListener('beforetoggle', ev => {
                if (ev.newState === 'open') {
                    tracking = new AbortController();
                    window.addEventListener('resize', position, { signal: tracking.signal });
                    document.addEventListener('scroll', position, { capture: true, passive: true, signal: tracking.signal });
                    requestAnimationFrame(position);
                } else {
                    tracking?.abort();
                    help.removeAttribute('style');
                    clearTimeout(hideTimer);
                    hovered = false;
                }
            });
        }
        return root;
    },

    accessibleMap: function (map) {
        const render = map.renderContents;
        map.renderContents = async (...args) => this.accessibleForm(await render.apply(map, args));
        return map;
    },

    accessibleForm: function (root) {
        // Footstrap may replace these selects with unnamed, non-native list widgets.
        for (const select of root.querySelectorAll('select.cbi-input-select')) select.dataset.fsSelect = 'skip';
        for (const field of root.querySelectorAll('.cbi-value-field')) {
            const row = field.closest('.cbi-value');
            const label = row?.querySelector(':scope > label.cbi-value-title, :scope > .exodus-help-title > label');
            const title = label?.textContent.trim() || field.dataset.title;
            if (!title) continue;
            const controls = field.querySelectorAll('input:not([type="hidden"], [type="submit"], [type="button"]), select, textarea');
            for (const control of controls) {
                if (control.closest('.cbi-value-field') !== field || control.labels?.length && [...control.labels].some(l => l.textContent.trim()) ||
                    control.hasAttribute('aria-label') || control.hasAttribute('aria-labelledby')) continue;
                if (label) {
                    // Preserve LuCI's label click handler, which forwards to the checkbox widget.
                    label.id ||= `${row.id}-label`;
                    control.setAttribute('aria-labelledby', label.id);
                } else {
                    control.setAttribute('aria-label', title);
                }
            }
        }
        for (const menu of root.querySelectorAll('.cbi-tabmenu')) this.accessibleTabs(menu);
        for (const section of root.querySelectorAll('.cbi-tblsection')) this.accessibleTable(section);
        return root;
    },

    accessibleTabs: function (menu) {
        const panes = new Map(Array.from(menu.nextElementSibling?.children ?? [], pane => [pane.dataset.tab, pane]));
        const links = Array.from(menu.querySelectorAll(':scope > li[data-tab] > a')).filter(link => panes.get(link.parentNode.dataset.tab)?.id);
        if (!links.length) return;
        menu.setAttribute('role', 'tablist');
        const title = menu.parentNode.querySelector(':scope > h3') || menu.closest('details')?.querySelector(':scope > summary h3');
        menu.setAttribute('aria-label', title?.textContent.trim() || _('Settings tabs'));
        const sync = () => {
            for (const link of links) {
                const selected = link.parentNode.classList.contains('cbi-tab');
                link.setAttribute('aria-selected', String(selected));
                link.tabIndex = selected ? 0 : -1;
                panes.get(link.parentNode.dataset.tab).inert = !selected;
            }
        };
        for (const link of links) {
            const item = link.parentNode;
            const pane = panes.get(item.dataset.tab);
            item.setAttribute('role', 'presentation');
            link.id = `${pane.id}-tab`;
            link.setAttribute('role', 'tab');
            link.setAttribute('aria-controls', pane.id);
            pane.setAttribute('role', 'tabpanel');
            pane.setAttribute('aria-labelledby', link.id);
        }
        sync();
        new MutationObserver(sync).observe(menu, { subtree: true, attributes: true, attributeFilter: ['class'] });
        menu.addEventListener('keydown', ev => {
            if (!links.includes(ev.target)) return;
            if (ev.key === ' ') {
                ev.preventDefault();
                ev.target.click();
                return;
            }
            const dir = getComputedStyle(menu).direction === 'rtl' ? -1 : 1;
            const step = { ArrowRight: dir, ArrowLeft: -dir, Home: 0, End: 0 }[ev.key];
            if (step == null) return;
            const visible = links.filter(link => link.parentNode.getClientRects().length);
            const index = visible.indexOf(ev.target);
            if (index < 0) return;
            const next = visible[ev.key === 'Home' ? 0 : ev.key === 'End' ? visible.length - 1 : (index + step + visible.length) % visible.length];
            ev.preventDefault();
            next.click();
            next.focus();
        });
    },

    accessibleTable: function (section) {
        const table = section.querySelector(':scope > table');
        const instance = dom.findClassInstance(section);
        if (!table || !instance?.sortable) return;
        const headers = [...table.querySelectorAll(':scope > thead th[data-sortable-row]')];
        for (const th of headers) {
            if (!th.textContent.trim()) continue;
            const button = E('button', { type: 'button', class: 'exodus-sort' }, [...th.childNodes]);
            th.append(button);
        }
        const head = table.tHead;
        const syncSort = () => {
            for (const th of headers) {
                // LuCI stores the direction of the *next* click.
                const next = th.dataset.sortDirection;
                if (next) th.setAttribute('aria-sort', next === 'desc' ? 'ascending' : 'descending');
                else th.removeAttribute('aria-sort');
            }
        };
        if (head) new MutationObserver(syncSort).observe(head, { subtree: true, attributes: true, attributeFilter: ['data-sort-direction'] });
        const body = table.tBodies[0];
        const rows = () => Array.from(body.rows).filter(row => row.dataset.sid && !row.hidden && row.style.display !== 'none');
        const syncMove = () => {
            const visible = rows();
            for (const row of body.rows) {
                const index = visible.indexOf(row);
                const grip = row.querySelector('.drag-handle');
                if (!grip) continue;
                grip.hidden = visible.length < 2;
                const moves = row.querySelector('.exodus-row-move');
                if (!moves) continue;
                moves.hidden = visible.length < 2;
                for (const button of moves.children) {
                    const target = visible[index + Number(button.dataset.step)];
                    button.setAttribute('aria-disabled', String(index < 0 || !target));
                }
            }
        };
        for (const row of rows()) {
            const grip = row.querySelector('.drag-handle');
            if (!grip) continue;
            grip.type = 'button';
            grip.tabIndex = -1; // The adjacent native buttons provide the same action without dragging.
            const name = row.querySelector('[data-name="name"]')?.textContent.trim() || row.dataset.title;
            const moves = E('span', { class: 'exodus-row-move' }, [-1, 1].map(step => {
                const title = step < 0 ? _('Move up') : _('Move down');
                return E('button', { type: 'button', class: 'btn cbi-button', title, 'data-step': step,
                    'aria-label': name ? `${title}: ${name}` : title, click: ev => {
                        const visible = rows();
                        const target = visible[visible.indexOf(row) + step];
                        if (!target || ev.currentTarget.getAttribute('aria-disabled') === 'true') return;
                        const config = instance.uciconfig ?? instance.map.config;
                        instance.map.data.move(config, row.dataset.sid, target.dataset.sid, step > 0);
                        body.insertBefore(row, step > 0 ? target.nextElementSibling : target);
                        ev.currentTarget.focus();
                        syncMove();
                    } }, [E('span', { 'aria-hidden': 'true' }, step < 0 ? '↑' : '↓')]);
            }));
            grip.after(moves);
        }
        syncMove();
        new MutationObserver(syncMove).observe(body, { childList: true, subtree: true, attributes: true, attributeFilter: ['style'] });
    },

    focusSubscriptionDialog: function (trigger) {
        const overlay = document.getElementById('modal_overlay');
        const dialog = overlay?.querySelector('.cbi-modal');
        if (!dialog || !document.body.classList.contains('modal-overlay-active')) return;
        this.accessibleForm(dialog);
        const title = dialog.querySelector('h4');
        title.id = 'exodus-subscription-dialog-title';
        dialog.setAttribute('aria-labelledby', title.id);
        const rowId = trigger?.closest('.cbi-section-table-row')?.id;
        const inert = [...document.body.children].filter(child => child !== overlay && !child.inert);
        inert.forEach(child => { child.inert = true; });
        const focusable = () => [...dialog.querySelectorAll('a[href], button, input, select, textarea, [tabindex]')]
            .filter(el => el.tabIndex >= 0 && !el.disabled && el.getClientRects().length && getComputedStyle(el).visibility === 'visible');
        const onKey = ev => {
            if (ev.key === 'Escape' && dialog.querySelector(':popover-open')) {
                ev.stopPropagation();
                ev.preventDefault();
                dialog.querySelector(':popover-open').hidePopover();
            } else if (ev.key === 'Tab') {
                const items = focusable();
                const edge = ev.shiftKey ? items[0] : items.at(-1);
                if (document.activeElement === edge) {
                    ev.preventDefault();
                    (ev.shiftKey ? items.at(-1) : items[0])?.focus();
                }
            }
        };
        dialog.addEventListener('keydown', onKey, true);
        (dialog.querySelector('input[type="text"]:enabled') || focusable()[0] || overlay).focus();
        const onClose = new MutationObserver(() => {
            if (document.body.classList.contains('modal-overlay-active')) return;
            onClose.disconnect();
            dialog.removeEventListener('keydown', onKey, true);
            dialog.removeAttribute('aria-labelledby');
            inert.forEach(child => { child.inert = false; });
            (trigger?.isConnected ? trigger : (rowId && document.getElementById(rowId)?.querySelector('.cbi-button-edit')) ||
                document.querySelector('#exodus-subscriptions .cbi-button-add'))?.focus();
        });
        onClose.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    },

    withNavigation: function (page, content) {
        // Bootstrap uses a dedicated tabmenu for the pages of this app.
        const tabs = {
            config: _('Overview'), dashboard: _('Dashboard'), profile: _('Profiles'), advanced: _('Advanced Settings'),
            editor: _('Editor'), log: _('Exodus Log'), update: _('Updates')
        };
        const menu = E('details', { class: 'exodus-mobile-nav' }, [
            E('summary', [_('Section:'), ' ', tabs[page]]),
            E('nav', { 'aria-label': _('Exodus') }, Object.keys(tabs).map(key => E('a', {
                href: L.url('admin/services/nikki', key), 'aria-current': key === page ? 'page' : null
            }, [tabs[key]])))
        ]);
        for (const select of content.querySelectorAll('select.cbi-input-select')) select.dataset.fsSelect = 'skip';
        if (!document.querySelector('a[href="#maincontent"]')) {
            const target = document.getElementById('maincontent');
            if (target) {
                target.tabIndex = -1;
                if (!target.closest('main, [role="main"]')) target.setAttribute('role', 'main');
                document.body.prepend(E('a', { class: 'exodus-skip', href: '#maincontent' }, _('Skip to content')));
            }
        }
        return E([], [E('link', { rel: 'stylesheet', href: L.resource('exodus/ui.css') }), menu, content]);
    },

    lanScope: function () {
        if (uci.get('nikki', 'config', 'core_only') === '1' ||
            uci.get('nikki', 'proxy', 'enabled') !== '1' || uci.get('nikki', 'proxy', 'lan_proxy') !== '1') {
            return _('LAN proxy is off');
        }
        const access = this.readLanAccessControl();
        if (access.custom) return _('Custom LAN rules');
        if (access.mode === 'include') return access.devices.length ? _('Only the selected LAN devices') : _('No LAN devices');
        return access.devices.length ? _('All LAN devices except the selected ones') : _('All LAN devices');
    },

    // device selection on the main page is stored as lan_access_control sections:
    // exclude mode: one rule per device with proxy off, then a catch-all rule with proxy on
    // include mode: one rule per device with proxy on, then a catch-all rule with proxy off
    readLanAccessControl: function () {
        const mode = uci.get('nikki', 'proxy', 'access_mode') ?? 'exclude';
        const flag = mode === 'include' ? '1' : '0';
        const sections = uci.sections('nikki', 'lan_access_control');
        const devices = [];
        let catchAll = false;
        let custom = false;

        sections.forEach(function (section, index) {
            const identifiers = [...L.toArray(section.mac), ...L.toArray(section.ip), ...L.toArray(section.ip6)];
            const enabled = section.enabled === '1';
            const proxy = section.proxy === '1' ? '1' : '0';
            const dns = section.dns === '1' ? '1' : '0';
            if (identifiers.length > 0) {
                if (enabled && proxy === flag && dns === flag) {
                    devices.push(...identifiers);
                } else {
                    custom = true;
                }
            } else if (index === sections.length - 1 && enabled && proxy !== flag && dns !== flag) {
                catchAll = true;
            } else {
                custom = true;
            }
        });

        if (mode === 'exclude' && !catchAll) {
            custom = true;
        }

        return { mode: mode, devices: [...new Set(devices)], custom: custom };
    },

    writeLanAccessControl: function (mode, devices) {
        const flag = mode === 'include' ? '1' : '0';

        for (const section of uci.sections('nikki', 'lan_access_control')) {
            uci.remove('nikki', section['.name']);
        }

        for (const device of devices) {
            const section_id = uci.add('nikki', 'lan_access_control');
            let type;
            if (/^([0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(device)) {
                type = 'mac';
            } else if (device.includes(':')) {
                type = 'ip6';
            } else {
                type = 'ip';
            }
            uci.set('nikki', section_id, 'enabled', '1');
            uci.set('nikki', section_id, type, [device]);
            uci.set('nikki', section_id, 'dns', flag);
            uci.set('nikki', section_id, 'proxy', flag);
        }

        const section_id = uci.add('nikki', 'lan_access_control');
        uci.set('nikki', section_id, 'enabled', '1');
        uci.set('nikki', section_id, 'dns', flag === '1' ? '0' : '1');
        uci.set('nikki', section_id, 'proxy', flag === '1' ? '0' : '1');
    },
})
