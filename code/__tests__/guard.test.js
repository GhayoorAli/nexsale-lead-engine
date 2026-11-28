const G = require('../guard');

const cfg = {
  demoMode: true,
  testProspectEmail: 'prospect.test@sales-lead-engine-demo.test',
  senderEmail: 'sender.test@sales-lead-engine-demo.test',
  allowlist: ['prospect.test@sales-lead-engine-demo.test', 'sender.test@sales-lead-engine-demo.test'],
};

describe('guardEmail – safety rules', () => {
  test('SAFETY: an email to a real company address is rewritten in DEMO_MODE, never sent to the company', () => {
    const out = G.guardEmail({ to: 't.becker@glanzwerk-berlin.example', subject: 'Hallo', body: 'x' }, cfg);
    expect(out.to).toBe('prospect.test@sales-lead-engine-demo.test');
    expect(out.original_to).toBe('t.becker@glanzwerk-berlin.example');
    // no visible [TEST] any more (user's decision); the mail is marked with a header instead
    expect(out.subject).toBe('Hallo');
    expect(out.testMarker).toBe(true);
    expect(out.guard.recipients).toEqual(['prospect.test@sales-lead-engine-demo.test']);
  });

  test('SAFETY: a real company address is BLOCKED when it would really be sent (allowlist enforced)', () => {
    const misconfigured = Object.assign({}, cfg, { testProspectEmail: 'info@real-firma.de' });
    expect(() => G.guardEmail({ to: 'info@real-firma.de', subject: 's' }, misconfigured)).toThrow(/not on allowlist: info@real-firma.de/);
  });

  test('SAFETY: real company in cc/bcc is blocked even outside demo mode', () => {
    const real = { demoMode: false, allowRealSending: true, allowlist: ['prospect.test@sales-lead-engine-demo.test'] };
    expect(() => G.guardEmail({ to: 'prospect.test@sales-lead-engine-demo.test', cc: 'kontakt@firma-gmbh.de' }, real)).toThrow(GuardErrorMatcher());
  });

  test('empty allowlist blocks everything', () => {
    expect(() => G.guardEmail({ to: 'prospect.test@sales-lead-engine-demo.test' }, Object.assign({}, cfg, { allowlist: [] }))).toThrow(/allowlist is empty/i);
  });

  test('DEMO_MODE without TEST_PROSPECT_EMAIL blocks', () => {
    expect(() => G.guardEmail({ to: 'a@b.de' }, Object.assign({}, cfg, { testProspectEmail: '' }))).toThrow(/TEST_PROSPECT_EMAIL/);
  });

  test('real mode without ALLOW_REAL_SENDING blocks', () => {
    expect(() => G.guardEmail({ to: 'a@b.de' }, { demoMode: false, allowlist: [] })).toThrow(/ALLOW_REAL_SENDING/);
  });

  test('real mode with explicit opt-in and no allowlist passes', () => {
    const out = G.guardEmail({ to: 'Max <a@b.de>' }, { demoMode: false, allowRealSending: true, allowlist: [] });
    expect(out.to).toBe('Max <a@b.de>');
    expect(out.subject).toBeUndefined();
  });

  test('an old [TEST] prefix is removed; cc and bcc dropped', () => {
    const out = G.guardEmail({ to: 'x@y.de', cc: 'c@y.de', bcc: 'b@y.de', subject: '[TEST] Re: Hallo' }, cfg);
    expect(out.subject).toBe('Re: Hallo');
    expect(out.cc).toBe('');
    expect(out.bcc).toBe('');
  });

  test('DEMO_MODE: internal notifications go to the sender only, never to the test prospect inbox', () => {
    const out = G.guardEmail({ to: 'sender.test@sales-lead-engine-demo.test', subject: 'Campaign ready: X', purpose: 'internal' }, cfg);
    expect(out.to).toBe('sender.test@sales-lead-engine-demo.test');
    expect(G.guardEmail({ to: 'whoever@firma.de', purpose: 'report' }, cfg).to).toBe('sender.test@sales-lead-engine-demo.test');
    // prospect-facing purposes always go to the test inbox, whatever the address
    ['outreach', 'reply', 'referral', 'reminder', 'inbound confirmation', undefined].forEach((purpose) =>
      expect(G.guardEmail({ to: 'sender.test@sales-lead-engine-demo.test', purpose }, cfg).to).toBe('prospect.test@sales-lead-engine-demo.test'));
    // the sender must still be on the allowlist
    expect(() => G.guardEmail({ to: 'x@y.de', purpose: 'internal' }, Object.assign({}, cfg, { allowlist: ['prospect.test@sales-lead-engine-demo.test'] }))).toThrow(/not on allowlist: sender.test/);
    // no sender configured → falls back to the test inbox
    expect(G.guardEmail({ to: 'x@y.de', purpose: 'internal' }, Object.assign({}, cfg, { senderEmail: '' })).to).toBe('prospect.test@sales-lead-engine-demo.test');
  });

  test('no recipient / no message / no config', () => {
    expect(() => G.guardEmail({ to: '' }, cfg)).toThrow(/no recipient/);
    expect(() => G.guardEmail(null, cfg)).toThrow(/no message/);
    expect(() => G.guardEmail({ to: 'a@b.de' }, null)).toThrow(/no config/);
  });

  test('allowlist is case-insensitive and supports display names', () => {
    const out = G.guardEmail({ to: 'Prospect <PROSPECT.TEST@sales-lead-engine-demo.test>' }, Object.assign({}, cfg, { demoMode: false, allowRealSending: true }));
    expect(out.guard.passed).toBe(true);
  });
});

function GuardErrorMatcher() {
  return /kontakt@firma-gmbh.de/;
}

describe('isBlocked', () => {
  const list = [{ value: 'stop@firma.de' }, { value: 'blocked.de' }, 'string-domain.de', { value: '' }, null];
  test.each([
    ['stop@firma.de', true],
    ['STOP@FIRMA.DE', true],
    ['other@firma.de', false],
    ['x@blocked.de', true],
    ['x@sub.blocked.de', true],
    ['x@string-domain.de', true],
    ['', false],
    [null, false],
  ])('%p -> %p', (email, res) => expect(G.isBlocked(email, list)).toBe(res));
  test('no list', () => expect(G.isBlocked('a@b.de')).toBe(false));
});

test('splitAddresses', () => {
  expect(G.splitAddresses(['A <a@b.de>', 'c@d.de'])).toEqual(['a@b.de', 'c@d.de']);
  expect(G.splitAddresses('a@b.de; c@d.de')).toEqual(['a@b.de', 'c@d.de']);
  expect(G.splitAddresses(null)).toEqual([]);
});
