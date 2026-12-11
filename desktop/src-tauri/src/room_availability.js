// SPDX-License-Identifier: AGPL-3.0-or-later
// Fixed read-only provider protocol verified from user-supplied HARs.
// Never follows the booking link, submits forms, or returns HTML/session data.
function (selection, requestId, mode) {
  const key = '__uniosRoomAvailability';
  const reply = status => JSON.stringify({ status });
  const origins = ['https://meine-dienste.hs-coburg.de', 'https://myapps.hs-coburg.de'];
  if (!origins.includes(location.origin) ||
      !/^\/raumbuchung(?:\/|$)/.test(location.pathname) || document.querySelector('input[type=password]')) {
    return reply('login-required');
  }
  if (mode === 'poll') {
    const slot = window[key];
    return slot?.id === requestId ? JSON.stringify(slot.result || { status: 'pending' }) : reply('failed');
  }
  if (mode === 'stop') {
    if (window[key]?.id === requestId) { window[key].controller.abort(); delete window[key]; }
    return reply('stopped');
  }
  const rooms = ['4-030', '4-031', '4-032', '4-033', '4-034', '4-035', '4-036', '4-037', '4-038', '4-039', '5-U11a'];
  const date = new Date(`${selection.day}T12:00:00Z`);
  const time = /^(\d{2}):([03]0)$/.exec(selection.startTime);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(selection.day) || !Number.isFinite(date.getTime()) ||
      date.toISOString().slice(0, 10) !== selection.day || !time ||
      Number(time[1]) < 8 || Number(time[1]) > 21 ||
      !Number.isInteger(selection.persons) || selection.persons < 1 || selection.persons > 1000 ||
      !Number.isInteger(selection.duration) || selection.duration < 30 || selection.duration > 180 ||
      selection.duration % 30 || (selection.room !== '' && !rooms.includes(selection.room))) return reply('failed');
  const path = selection.room ? `/raumbuchung/raum-buchen/${selection.room}/verfuegbarkeit` :
    '/raumbuchung/kategorie-buchen/8/verfuegbarkeit';
  const url = new URL(path, location.origin);
  url.search = new URLSearchParams({ capacity: String(selection.persons), date: selection.day,
    time: String(Number(time[1]) * 3600 + Number(time[2]) * 60), duration: String(selection.duration * 60) }).toString();
  const berlin = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin', year: 'numeric',
    month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const local = epoch => {
    const parts = berlin.formatToParts(new Date(epoch * 1000));
    const value = type => parts.find(part => part.type === type)?.value;
    return { day: `${value('year')}-${value('month')}-${value('day')}`, time: `${value('hour')}:${value('minute')}` };
  };
  // A provider booking link names one room, one start (Unix seconds) and a duration in seconds.
  const bookingLink = (href, room) => {
    let target;
    try { target = new URL(href, location.origin); } catch { return null; }
    const epoch = target.searchParams.get('from'), seconds = target.searchParams.get('duration');
    if (!origins.includes(target.origin) || target.username || target.password ||
        !rooms.includes(room) || !new RegExp(`^/raumbuchung/buchen/${room}/?$`).test(target.pathname) ||
        !/^\d{10}$/.test(epoch || '') || Number(epoch) % 1800 !== 0 ||
        !/^\d{4,5}$/.test(seconds || '') || Number(seconds) % 1800 !== 0 ||
        Number(seconds) < 1800 || Number(seconds) > 10800) return null;
    return { room, from: Number(epoch), duration: Number(seconds) / 60 };
  };
  const controller = new AbortController();
  const slot = { id: requestId, controller, result: null };
  window[key] = slot;
  const timer = setTimeout(() => controller.abort(), 10000);
  (async () => {
    try {
      const response = await fetch(url.href, { method: 'GET', credentials: 'same-origin',
        redirect: 'error', cache: 'no-store', signal: controller.signal });
      if (!response.ok || response.url !== url.href || response.redirected ||
          !/^text\/html(?:;|$)/i.test(response.headers.get('content-type') || '') || !response.body) {
        slot.result = { status: response.status === 401 || response.status === 403 ? 'login-required' : 'failed' };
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
      // Do not insert provider HTML into either visible window.
      const template = document.createElement('template');
      template.innerHTML = html;
      const page = template.content;
      if (page.querySelector('input[type=password]')) { slot.result = { status: 'login-required' }; return; }
      const clean = node => (node.textContent || '').replace(/\s+/g, ' ').trim();
      const modals = Array.from(page.querySelectorAll('.modal')).map(clean);
      if (modals.some(text => text.includes('Räume dürfen maximal 14 Tage im voraus gebucht werden'))) {
        slot.result = { status: 'advance-limit' }; return;
      }
      // Seen live: "Sie dürfen diesen Raum/Raumgruppe maximal 1 pro mal Tag buchen!" (sic). With an own
      // booking that day, the provider answers every further check with this notice instead of occupancy.
      if (modals.some(text => /maximal \d+ (?:pro )?mal (?:pro )?Tag buchen/.test(text))) {
        slot.result = { status: 'day-limit' }; return;
      }
      // Short provider notices (headings, alerts, dialogs) explain unclear answers to the user.
      // Anything containing an address-like '@' is dropped; at most three short texts are returned.
      const hint = Array.from(page.querySelectorAll('h1,h2,.alert,.modal-title,.modal-body,.invalid-feedback'))
        .map(clean).filter(text => text && text.length <= 300 && !text.includes('@'))
        .filter((text, index, all) => all.indexOf(text) === index).slice(0, 3).map(text => text.slice(0, 140));
      const headings = Array.from(page.querySelectorAll('h1,h2,h3')).map(clean).filter(text =>
        /^Raumbuchung am \d{2}\.\d{2}\. \d{2}:\d{2} für [\w: ]{1,12}$/.test(text));
      // Exact day, start and length are verified from the provider's own booking link below.
      const paragraphs = Array.from(page.querySelectorAll('p')).map(clean);
      const messages = paragraphs.filter(text => /^Der Raum [\w-]+ steht zur Verfügung\.$/.test(text));
      const refusals = paragraphs.filter(text => /^Leider steht .{1,160} zur Verfügung\.$/.test(text));
      const links = Array.from(page.querySelectorAll('a[href]')).filter(node => clean(node) === 'Raum verbindlich buchen');
      // Free intervals the provider lists itself (verified for the category page).
      const alternatives = [];
      for (const row of page.querySelectorAll('table tr')) {
        const cells = Array.from(row.querySelectorAll('td'));
        if (cells.length !== 4) continue;
        const room = clean(cells[0]);
        const link = cells[3].querySelector('a[href]');
        const offer = link && bookingLink(link.getAttribute('href'), room);
        if (!offer) continue;
        const start = local(offer.from), end = local(offer.from + offer.duration * 60);
        // The visible Von/Bis must agree with the link, otherwise the row is ignored.
        if (clean(cells[1]) !== start.time || clean(cells[2]) !== end.time || start.day !== selection.day) continue;
        alternatives.push(offer);
        if (alternatives.length >= 40) break;
      }
      if (headings.length !== 1) { slot.result = { status: 'unknown', reason: 'page', hint }; return; }
      // A refusal carries no link, so its heading must name the requested day and start itself.
      const asked = `Raumbuchung am ${selection.day.slice(8)}.${selection.day.slice(5, 7)}. ${selection.startTime} für `;
      if (messages.length === 0 && links.length === 0 && refusals.length === 1 && headings[0].startsWith(asked)) {
        slot.result = { status: 'unavailable', alternatives }; return;
      }
      // Reason codes only name which check failed; no page text leaves the window.
      if (messages.length !== 1 || links.length !== 1) {
        slot.result = { status: 'unknown', reason: refusals.length ? 'refusal' : 'offer', hint }; return;
      }
      const room = /^Der Raum ([\w-]+) steht zur Verfügung\.$/.exec(messages[0])[1];
      const offer = bookingLink(links[0].getAttribute('href'), room);
      if (!offer || (selection.room && room !== selection.room) || offer.duration !== selection.duration) {
        slot.result = { status: 'unknown', reason: 'link', hint }; return;
      }
      // The heading omits the year; verify the full date/time from the offered timestamp.
      const start = local(offer.from);
      if (start.day !== selection.day || start.time !== selection.startTime) { slot.result = { status: 'unknown', reason: 'time', hint }; return; }
      slot.result = { status: 'offered', offer, alternatives };
    } catch { slot.result = { status: 'failed' }; }
    finally { clearTimeout(timer); }
  })();
  return reply('pending');
}
