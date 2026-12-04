'use strict';
'require form';
'require view';
'require uci';
'require ui';
'require tools.nikki as nikki';

// how often a subscription is downloaded: set by hand, from the provider (profile-update-interval) or every hour
function intervalText(meta, section_id) {
    const interval = uci.get('nikki', section_id, 'update_interval');
    const hours = interval != null && interval !== '' ? +interval : (meta[section_id]?.interval ?? 1);
    return hours === 0 ? _('by hand') : _('every %d h').format(hours);
}

return view.extend({
    load: function () {
        return Promise.all([
            uci.load('nikki'),
            nikki.subscriptionMeta(),
            nikki.listProfiles()
        ]);
    },
    render: function (data) {
        const meta = data[1];
        const files = data[2];

        let m, s, o, so;

        m = new form.Map('nikki', _('Profiles'));
        m.renderContents = async function (...args) {
            return nikki.compactHelp(await form.Map.prototype.renderContents.apply(this, args), ['_hard_update']);
        };

        s = m.section(form.NamedSection, 'config', 'config', _('Profile'));
        s.render = function () {
            return form.NamedSection.prototype.render.apply(this, arguments).then(node =>
                E('div', { id: 'exodus-upload' }, [node]));
        };

        o = s.option(form.FileUpload, '_upload_profile', _('Upload Profile'));
        o.browser = true;
        o.enable_download = true;
        o.root_directory = nikki.profilesDir;
        // a chosen file becomes the profile when the current one cannot start, so Turn on works without the main page
        o.write = function (section_id, formvalue) {
            const dir = nikki.profilesDir + '/';
            if (formvalue.startsWith(dir) && nikki.profileMissing(files)) {
                const name = formvalue.substring(dir.length);
                files.push({ name: name });
                uci.set('nikki', 'config', 'profile', 'file:' + name);
            }
            return true;
        };

        o = s.option(form.Button, '_hard_update', _('Hard Update'), _('Remove everything downloaded from providers of the current profile (proxy and rule providers), download the subscription again and restart. Files of local providers are kept.'));
        o.inputstyle = 'negative';
        o.inputtitle = _('Hard Update');
        o.onclick = function () {
            if (!confirm(_('The proxy will be restarted and all providers will be downloaded again. Continue?'))) {
                return;
            }
            return nikki.hardUpdate().then(function () {
                ui.addNotification(null, E('p', _('Hard update started, see the Log page for progress.')), 'info');
            });
        };

        s = m.section(form.GridSection, 'subscription', _('Subscription'));
        s.render = function () {
            return form.GridSection.prototype.render.apply(this, arguments).then(node =>
                E('div', { id: 'exodus-subscriptions' }, [node]));
        };
        s.addremove = true;
        s.anonymous = true;
        s.sortable = true;
        // descriptions are for the edit dialog, not for the table
        s.nodescriptions = true;
        s.modaltitle = _('Edit Subscription');
        s.renderMoreOptionsModal = async function (id, ev) {
            const trigger = ev?.target?.closest('button') || document.activeElement;
            await form.GridSection.prototype.renderMoreOptionsModal.call(this, id, ev);
            nikki.focusSubscriptionDialog(trigger);
        };
        s.addModalOptions = function (section) {
            const fields = ['name', 'user_agent', 'send_hwid', 'update_interval'];
            for (const option of section.children) {
                if (!fields.includes(option.option)) continue;
                const renderFrame = option.renderFrame;
                option.renderFrame = function (...args) {
                    return nikki.compactHelp(renderFrame.apply(this, args), fields);
                };
            }
        };

        o = s.option(form.Value, 'name', _('Subscription Name'), _('Replaced with the title of the provider when it sends one.'));
        o.rmempty = false;
        o.textvalue = function (section_id) {
            if (uci.get('nikki', section_id, 'url') === 'http://example.com/default.yaml') {
                return E('span', [this.cfgvalue(section_id) ?? '', ' · ', _('Example, not configured')]);
            }
            return E('span', {}, [nikki.providerLogo(meta[section_id]?.logo, 24), this.cfgvalue(section_id) ?? '']);
        };

        o = s.option(form.Value, 'used', _('Used'));
        o.modalonly = false;
        o.optional = true;
        o.readonly = true;

        o = s.option(form.Value, 'total', _('Total'));
        o.modalonly = false;
        o.optional = true;
        o.readonly = true;

        o = s.option(form.Value, 'expire', _('Expire At'));
        o.modalonly = false;
        o.optional = true;
        o.readonly = true;

        o = s.option(form.Value, 'update', _('Update At'));
        o.modalonly = false;
        o.optional = true;
        o.readonly = true;
        o.textvalue = function (section_id) {
            const failed = uci.get('nikki', section_id, 'success') === '0';
            return E('div', {}, [
                failed ? E('strong', { 'data-tone': 'off' }, [_('Update failed')]) : (this.cfgvalue(section_id) ?? '-'),
                E('div', [intervalText(meta, section_id)])
            ]);
        };

        o = s.option(form.Button, 'update_subscription');
        o.editable = true;
        o.inputstyle = 'positive';
        o.inputtitle = _('Update');
        o.modalonly = false;
        o.onclick = function (ev, section_id) {
            return nikki.updateSubscription(section_id).then(function (result) {
                if (!result.success) {
                    ui.addNotification(null, E('p', _('Subscription update failed, see the Log page.')), 'error');
                    return;
                }
                // the name, the info and the logo come from the provider
                location.reload();
            });
        };

        o = s.option(form.Value, 'info_url', _('Subscription Info Url'));
        o.modalonly = true;

        o = s.option(form.Value, 'url', _('Subscription Url'));
        o.modalonly = true;
        o.rmempty = false;
        // the first working subscription becomes the profile, the default one points to the example
        o.write = function (section_id, formvalue) {
            form.Value.prototype.write.apply(this, arguments);
            if (nikki.profileMissing(files)) {
                uci.set('nikki', 'config', 'profile', 'subscription:' + section_id);
            }
        };

        // the user agent of exodus, {platform} is the os of the router
        // the previous one stays for providers whose response rules do not know exodus yet
        o = s.option(form.Value, 'user_agent', _('User Agent'), _('{version} is replaced with the installed app version, {platform} with the OS of the router. When the provider does not give the subscription to Exodus/{version} {platform}, Mihomo/Exodus v{version} is tried.'));
        o.default = 'Exodus/{version} {platform}';
        o.modalonly = true;
        o.rmempty = false;
        o.value('Exodus/{version} {platform}');
        o.value('Mihomo/Exodus v{version}');
        o.value('clash');
        o.value('clash.meta');
        o.value('mihomo');

        o = s.option(form.Flag, 'send_hwid', _('Send HWID'), _('Send x-hwid, x-device-os, x-ver-os and x-device-model headers, required by panels with HWID device limit.'));
        o.default = '1';
        o.modalonly = true;
        o.rmempty = false;

        o = s.option(form.Value, 'update_interval', _('Update Interval'), _('In hours. Empty: the interval of the provider (profile-update-interval), otherwise every hour. 0: only by the Update button. A changed subscription in use is applied by reloading the service.'));
        o.datatype = 'uinteger';
        o.modalonly = true;
        o.renderWidget = function (section_id) {
            const interval = meta[section_id]?.interval;
            this.placeholder = interval ? _('Automatically: every %d h, as the provider says').format(interval) : _('Automatically: as the provider says, otherwise every hour');
            return form.Value.prototype.renderWidget.apply(this, arguments);
        };

        return nikki.accessibleMap(m).render().then(node => {
            if (['#exodus-upload', '#exodus-subscriptions'].includes(window.location.hash)) {
                requestAnimationFrame(() => node.querySelector(window.location.hash)?.scrollIntoView());
            }
            return nikki.withNavigation('profile', node);
        });
    }
});
