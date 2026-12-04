const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const { resolve } = require('node:path');

const resources = resolve(__dirname, '../luci-app-exodus/htdocs/luci-static/resources');
function load(path, globals, result = '') {
    const source = readFileSync(resolve(resources, path + '.js'), 'utf8');
    const body = result ? source.slice(0, source.indexOf('return view.extend(')) + `\nreturn ${result};` : source;
    return Function(...Object.keys(globals), body)(...Object.values(globals));
}
const view = { extend: value => value };
const _ = text => text;

test('LAN summary distinguishes disabled, all, none, exceptions, and custom rules', () => {
    const uci = { get: (_, section) => section === 'proxy' ? '1' : '0' };
    const nikki = load('tools/nikki', { uci, _: _, baseclass: view, rpc: { declare() {} } });
    const rules = { mode: 'exclude', devices: [], custom: false };
    nikki.readLanAccessControl = () => rules;
    assert.equal(nikki.lanScope(), 'All LAN devices');
    rules.devices = ['192.0.2.1'];
    assert.equal(nikki.lanScope(), 'All LAN devices except the selected ones');
    rules.mode = 'include';
    assert.equal(nikki.lanScope(), 'Only the selected LAN devices');
    rules.devices = [];
    assert.equal(nikki.lanScope(), 'No LAN devices');
    rules.custom = true;
    assert.equal(nikki.lanScope(), 'Custom LAN rules');
    uci.get = (_, section) => section === 'config' ? '1' : '0';
    assert.equal(nikki.lanScope(), 'LAN proxy is off');
});

test('profile labels distinguish local files from subscriptions', () => {
    const nikki = load('tools/nikki', { baseclass: view, rpc: { declare() {} } });
    assert.equal(nikki.profileLabel('test.yaml'), '📄 test.yaml');
    assert.equal(nikki.profileLabel('Home', true), '🌐 Home');
});

test('overview distinguishes unavailable, not configured, ready, running and pending', () => {
    const present = load('view/nikki/app', { _ }, 'overviewService');
    const stopped = { running: false, enabled: false };
    assert.equal(present(null, true, null).action, null);
    assert.equal(present(null, true, null).label, 'Service status unavailable');
    assert.equal(present(stopped, true, null).action, 'setup');
    assert.equal(present(stopped, false, null).action, 'start');
    assert.equal(present({ ...stopped, running: true }, true, null).action, 'stop');
    assert.equal(present(null, false, true).label, 'Turning on…');
    assert.equal(present(stopped, false, false).action, 'stop');
    assert.equal(present(null, true, null).tone, 'info');
    assert.equal(present(stopped, false, null).tone, 'off');
    assert.equal(present({ ...stopped, running: true }, false, null).tone, 'on');
    assert.equal(present(stopped, false, true).tone, 'on');
    assert.equal(present(stopped, false, false).tone, 'off');
});

test('editor does not reload or restart if saving rejects', async () => {
    let applied = false;
    const nikki = { reload() { applied = true; }, restart() { applied = true; } };
    const editor = load('view/nikki/editor', { view, nikki });
    const context = { handleSave: () => Promise.reject(new Error('write failed')) };
    await assert.rejects(editor.handleSaveApply.call(context, null, '0'), /write failed/);
    assert.equal(applied, false);
});

test('the Updates page loads its log without waiting for remote versions', async () => {
    const nikki = {
        getUpdateLog: async () => 'previous update log',
        checkUpdate: () => assert.fail('version lookup must run after rendering')
    };
    const updates = load('view/nikki/update', { view, nikki });
    assert.equal(await updates.load(), 'previous update log');
});

test('an older revision of the same upstream release is not an update', () => {
    const revisionAhead = load('view/nikki/update', {}, 'revisionAhead');
    assert.equal(revisionAhead('1.31.2-r3', '1.31.2-r1'), true);
    assert.equal(revisionAhead('1.31.2-r1', '1.31.2-r3'), false);
    assert.equal(revisionAhead('1.31.2-r3', '1.31.3-r1'), false);
    assert.equal(revisionAhead('v1.31.2', 'v1.31.2'), false);
});

test('update log differentiates failure, success and non-terminal text', () => {
    const getResult = load('view/nikki/update', {}, 'updateResult');
    assert.deepEqual(getResult('old output\nsuccess\n'), { state: 'success' });
    assert.deepEqual(getResult('old output\n\x1b[31merror:\x1b[0m disk full\n'), { state: 'error', detail: 'disk full' });
    assert.equal(getResult('success\nnew output'), null);
    assert.equal(getResult(''), null);
});
