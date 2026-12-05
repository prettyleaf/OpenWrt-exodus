'use strict';
'require view';
'require ui';
'require tools.nikki as nikki';

// the dashboard of the core (MIBoard by default) in a frame of its own page
// the core serves it on its api port, so it is shown while the service runs

// the frame reaches the bottom of the window, whatever the theme puts over it,
// and spreads over the area that holds the content of luci: the whole window in bootstrap, the part next to the menu in argon
function fitFrame(frame) {
    const fit = function () {
        if (!frame.isConnected) {
            window.removeEventListener('resize', fit);
            return;
        }
        const area = (document.getElementById('maincontent') ?? frame.parentNode).parentNode.getBoundingClientRect();
        const box = frame.parentNode.getBoundingClientRect();
        const left = Math.min(box.left, area.left + 16);
        const right = Math.max(box.right, area.right - 16);
        frame.style.marginLeft = `${left - box.left}px`;
        frame.style.width = `${right - left}px`;
        const top = frame.getBoundingClientRect().top + window.scrollY;
        frame.style.height = `${Math.max(480, window.innerHeight - top - 16)}px`;
    };
    window.addEventListener('resize', fit);
    requestAnimationFrame(fit);
}

return view.extend({
    load: function () {
        return Promise.all([
            L.resolveDefault(nikki.serviceState(), { running: false, enabled: false }),
            L.resolveDefault(nikki.dashboardUrl(), null)
        ]);
    },

    render: function (data) {
        const running = data[0].running;
        const url = data[1];

        const open = E('button', { type: 'button', class: 'btn cbi-button', 'data-tone': 'info', disabled: !running || !url ? '' : null }, [_('Open in a new tab')]);
        open.addEventListener('click', () => nikki.openDashboard());
        const update = E('button', { type: 'button', class: 'btn cbi-button cbi-button-positive', disabled: !running ? '' : null }, [_('Update Dashboard')]);
        update.addEventListener('click', ui.createHandlerFn(this, function () {
            return nikki.updateDashboard();
        }));

        const header = E('h2', { name: 'content' }, [_('Dashboard')]);
        const actions = E('div', { class: 'exodus-actions' }, [update, open]);

        let body;
        if (!running) {
            body = E('div', { class: 'exodus-panel exodus-dashboard-notice' }, [
                E('h3', { 'data-tone': 'off' }, [_('Exodus is stopped')]),
                E('p', { class: 'exodus-measure' }, [_('The dashboard is served by Mihomo. Start Exodus from the overview to use it.')]),
                E('a', { class: 'btn cbi-button', 'data-tone': 'info', href: L.url('admin/services/nikki/config') }, [_('Go to Exodus overview')])
            ]);
        } else if (!url) {
            body = E('div', { class: 'exodus-overview' }, [
                E('h3', { 'data-tone': 'info' }, [_('API has not been configured')]),
                E('p', { class: 'exodus-measure' }, [_('Enable the Mihomo API and dashboard in the active configuration.')]),
                E('a', { class: 'btn cbi-button', href: L.url('admin/services/nikki/advanced') }, [_('Advanced')])
            ]);
        } else if (window.location.protocol === 'https:' && url.startsWith('http:')) {
            // a page over https can not show the http page of the core
            body = E('div', { class: 'cbi-section' }, [
                E('p', [_('LuCI is opened over HTTPS, the core serves the dashboard over HTTP. Open it in a new tab.')])
            ]);
        } else {
            const frame = E('iframe', {
                src: url,
                title: _('Dashboard'),
                allow: 'clipboard-read; clipboard-write; fullscreen',
                referrerpolicy: 'no-referrer',
                style: 'display: block; width: 100%; height: 640px; border: 0; border-radius: 8px; background: transparent'
            });
            fitFrame(frame);
            body = frame;
        }

        return nikki.withNavigation('dashboard', E([], [header, running && url ? actions : '', body]));
    },

    handleSaveApply: null,
    handleSave: null,
    handleReset: null
});
