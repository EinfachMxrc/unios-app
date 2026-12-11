// SPDX-License-Identifier: AGPL-3.0-or-later
// Fixed booking request verified from a user-supplied HAR: one GET to the link the provider
// itself offered. Returns only "booked" or "unknown"; never HTML, addresses or session data.
function (offer, requestId, mode) {
  const key = '__uniosRoomBooking';
  const reply = status => JSON.stringify({ status });
  const origins = ['https://meine-dienste.hs-coburg.de', 'https://myapps.hs-coburg.de'];
  if (!origins.includes(location.origin) ||
      !/^\/raumbuchung(?:\/|$)/.test(location.pathname) || document.querySelector('input[type=password]')) {
    return reply('login-required');
  }
  if (mode === 'poll') {
    const slot = window[key];
    return slot?.id === requestId ? JSON.stringify(slot.result || { status: 'pending' }) : reply('unknown');
  }
  if (mode === 'stop') {
    // A booking request is never aborted once sent: the provider may already have accepted it.
    if (window[key]?.id === requestId && window[key].result) delete window[key];
    return reply('stopped');
  }
  const rooms = ['4-030', '4-031', '4-032', '4-033', '4-034', '4-035', '4-036', '4-037', '4-038', '4-039', '5-U11a'];
  if (!rooms.includes(offer.room) || !Number.isSafeInteger(offer.from) || offer.from % 1800 !== 0 ||
      !Number.isInteger(offer.duration) || offer.duration < 30 || offer.duration > 180 || offer.duration % 30) {
    return reply('failed');
  }
  if (window[key] && !window[key].result && Date.now() - window[key].startedAt < 30000) return reply('failed');
  const url = new URL(`/raumbuchung/buchen/${offer.room}`, location.origin);
  url.search = new URLSearchParams({ from: String(offer.from), duration: String(offer.duration * 60) }).toString();
  const berlin = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin', year: 'numeric',
    month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const parts = berlin.formatToParts(new Date(offer.from * 1000));
  const value = type => parts.find(part => part.type === type)?.value;
  // Verified: "30 min" and "1:30 h". Whole hours may be written either way, so both are accepted.
  const hours = Math.floor(offer.duration / 60), minutes = offer.duration % 60;
  const lengths = [`${offer.duration} min`, `${hours}:${minutes ? '30' : '00'} h`].concat(minutes ? [] : [`${hours} h`]);
  const expected = lengths.map(length => `Der Raum ${offer.room} wurde erfolgreich am ` +
    `${value('day')}.${value('month')}.${value('year')} um ${value('hour')}:${value('minute')} Uhr für ${length} reserviert.`);
  const slot = { id: requestId, result: null, startedAt: Date.now() };
  window[key] = slot;
  (async () => {
    try {
      const response = await fetch(url.href, { method: 'GET', credentials: 'same-origin',
        redirect: 'error', cache: 'no-store' });
      if (!response.ok || response.url !== url.href || response.redirected ||
          !/^text\/html(?:;|$)/i.test(response.headers.get('content-type') || '') || !response.body) {
        slot.result = { status: 'unknown' };
        return;
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let html = '', size = 0;
      while (true) {
        const part = await reader.read();
        if (part.done) break;
        size += part.value.byteLength;
        if (size > 262144) { await reader.cancel(); throw new Error('size'); }
        html += decoder.decode(part.value, { stream: true });
      }
      html += decoder.decode();
      // A disconnected template keeps scripts, images and iframes inert.
      const template = document.createElement('template');
      template.innerHTML = html;
      const page = template.content;
      const clean = node => (node.textContent || '').replace(/\s+/g, ' ').trim();
      const confirmed = Array.from(page.querySelectorAll('h1')).some(node => clean(node) === 'Bestätigung der Buchung') &&
        Array.from(page.querySelectorAll('p')).filter(node => expected.includes(clean(node))).length === 1;
      slot.result = { status: confirmed ? 'booked' : 'unknown' };
    } catch { slot.result = { status: 'unknown' }; }
  })();
  return reply('pending');
}
