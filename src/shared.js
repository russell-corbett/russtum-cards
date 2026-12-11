/**
 * Russtum Cards — small runtime helpers shared by several cards.
 *
 *   RusstumShared.color('blue')      → { rgb, solid }  CSS for a named colour or hex
 *   RusstumShared.act(el, hass, action, entity)        run a tap_action
 *   RusstumShared.resolveImageUrl(hass, url)           absolute URL for an HA image path
 *   RusstumShared.timestamp(ts, hass.locale, 'relative'|'total')   HA-style "In 3 hours"
 *
 * Colours: named colours use HA's theme variables (--rgb-blue-color …) so
 * themes can restyle them, with Material fallbacks when a theme doesn't set
 * them. `rgb` is an "r, g, b" triplet for rgba(); `special` flags white and
 * black, which need an outline to stay visible on light / dark themes.
 *
 * Loaded after editor-kit.js and before any card (build.sh).
 */
(() => {
  if (window.RusstumShared) return;

  const NAMED = {
    blue: '33, 150, 243', red: '244, 67, 54', yellow: '255, 235, 59', green: '76, 175, 80',
    purple: '156, 39, 176', pink: '233, 30, 99', teal: '0, 150, 136', orange: '255, 152, 0',
    grey: '158, 158, 158', white: '255, 255, 255', black: '0, 0, 0',
    amber: '255, 193, 7', cyan: '0, 188, 212', indigo: '63, 81, 181', 'light-blue': '3, 169, 244',
    'light-green': '139, 195, 74', lime: '205, 220, 57', 'deep-orange': '255, 87, 34',
    'deep-purple': '103, 58, 183', brown: '121, 85, 72',
  };
  const ALIAS = { gray: 'grey' };

  function hexToRgb(hex) {
    let h = hex.replace('#', '');
    if (h.length === 3 || h.length === 4) h = h.split('').map((c) => c + c).join('');
    if (!/^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(h)) return null;
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)).join(', ');
  }

  function color(input, fallback = 'blue') {
    const raw = String(input ?? '').trim().toLowerCase();
    const name = ALIAS[raw] || raw;
    if (NAMED[name]) {
      return {
        rgb: `var(--rgb-${name}-color, ${NAMED[name]})`,
        special: name === 'white' || name === 'black' ? name : null,
      };
    }
    if (raw.startsWith('#')) {
      const rgb = hexToRgb(raw);
      if (rgb) {
        const [r, g, b] = rgb.split(',').map(Number);
        const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
        return { rgb, special: lum > 0.92 ? 'white' : lum < 0.08 ? 'black' : null };
      }
    }
    if (raw) console.warn(`russtum-cards: unknown colour "${input}", using ${fallback}`);
    return color(fallback, 'blue');
  }

  // Names for colour pickers in the visual editors.
  const COLOR_OPTIONS = ['blue', 'red', 'yellow', 'green', 'purple', 'pink', 'teal', 'orange', 'white', 'black', 'grey']
    .map((c) => ({ value: c, label: c[0].toUpperCase() + c.slice(1) }));

  // The tap_action subset HA's own cards support most often.
  function act(el, hass, a, entity) {
    a = a || {};
    switch (a.action) {
      case 'navigate':
        if (!a.navigation_path) return;
        history.pushState(null, '', a.navigation_path);
        window.dispatchEvent(new CustomEvent('location-changed', { detail: { replace: !!a.navigation_replace } }));
        return;
      case 'url':
        if (a.url_path) window.open(a.url_path, '_blank', 'noopener');
        return;
      case 'toggle':
        hass.callService('homeassistant', 'toggle', { entity_id: a.entity || entity });
        return;
      case 'perform-action':
      case 'call-service': {
        const [d, s] = String(a.perform_action || a.service || '').split('.');
        if (d && s) hass.callService(d, s, a.data || a.service_data || {}, a.target);
        return;
      }
      case 'more-info':
        el.dispatchEvent(new CustomEvent('hass-more-info', { detail: { entityId: a.entity || entity }, bubbles: true, composed: true }));
        return;
      case 'none':
      default:
    }
  }

  // HA image paths (entity_picture, /api/image/serve/…, /local/…) are relative
  // to Home Assistant. On a cast display the page is served from
  // cast.home-assistant.io, so they must be made absolute or they break.
  function resolveImageUrl(hass, url) {
    if (!url) return '';
    const s = String(url).trim();
    if (!s) return '';
    if (/^(https?:|data:|blob:)/i.test(s) || s.startsWith('//')) return s;
    const path = s.startsWith('/') ? s : `/${s}`;
    try {
      if (typeof hass?.hassUrl === 'function') return hass.hassUrl(path);
    } catch (e) { /* fall through */ }
    return s;
  }

  // ── Relative time exactly like HA's <hui-timestamp-display capitalize> ──
  // ("In 3 hours", "2 hours ago", "Tomorrow"), ported from HA's frontend.
  const RS_WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  const RS_DAY_MS = 86400000;

  const rsCapitalize = (str) => {
    const first = str.codePointAt(0);
    if (first === undefined) return str;
    const letter = String.fromCodePoint(first);
    return letter.toUpperCase() + str.slice(letter.length);
  };

  function rsFirstWeekday(locale) {
    const fw = locale?.first_weekday;
    if (!fw || fw === 'language') {
      try {
        const l = new Intl.Locale(locale?.language || navigator.language);
        const info = l.weekInfo || (typeof l.getWeekInfo === 'function' ? l.getWeekInfo() : null);
        if (info) return info.firstDay % 7;
      } catch (e) { /* fall through */ }
      return 1;
    }
    return RS_WEEKDAYS.includes(fw) ? RS_WEEKDAYS.indexOf(fw) : 1;
  }

  const rsStartOfWeek = (d, weekStartsOn) => {
    const r = new Date(d);
    r.setDate(r.getDate() - ((r.getDay() - weekStartsOn + 7) % 7));
    return r;
  };

    // HA's selectUnit (src/common/util/select-unit.ts).
  function rsSelectUnit(from, to, locale) {
    const T = { second: 59, minute: 59, hour: 22, day: 5, week: 4, month: 11 };
    const secs = (+from - +to) / 1000;
    if (Math.abs(secs) < T.second) return { value: Math.round(secs), unit: 'second' };
    const mins = secs / 60;
    if (Math.abs(mins) < T.minute) return { value: Math.round(mins), unit: 'minute' };
    const hours = secs / 3600;
    if (Math.abs(hours) < T.hour) return { value: Math.round(hours), unit: 'hour' };
    const fromDate = new Date(from), toDate = new Date(to);
    fromDate.setHours(0, 0, 0, 0);
    toDate.setHours(0, 0, 0, 0);
    const days = Math.round((fromDate - toDate) / RS_DAY_MS);
    if (days === 0) return { value: Math.round(hours), unit: 'hour' };
    if (Math.abs(days) < T.day) return { value: days, unit: 'day' };
    const ws = rsFirstWeekday(locale);
    const weeks = Math.trunc(Math.round((rsStartOfWeek(fromDate, ws) - rsStartOfWeek(toDate, ws)) / RS_DAY_MS) / 7);
    if (weeks === 0) return { value: days, unit: 'day' };
    if (Math.abs(weeks) < T.week) return { value: weeks, unit: 'week' };
    const years = fromDate.getFullYear() - toDate.getFullYear();
    const months = years * 12 + fromDate.getMonth() - toDate.getMonth();
    if (months === 0) return { value: weeks, unit: 'week' };
    if (Math.abs(months) < T.month || years === 0) return { value: months, unit: 'month' };
    return { value: Math.round(years), unit: 'year' };
  }

  // HA's relativeTime (src/common/datetime/relative_time.ts).
  function rsRelativeTime(from, locale, to, includeTense = true) {
    const lang = locale?.language || navigator.language;
    const diff = rsSelectUnit(from, to ?? Date.now(), locale);
    if (includeTense) return new Intl.RelativeTimeFormat(lang, { numeric: 'auto', style: 'long' }).format(diff.value, diff.unit);
    return new Intl.NumberFormat(lang, { style: 'unit', unit: diff.unit, unitDisplay: 'long' }).format(Math.abs(diff.value));
  }

  // hui-timestamp-display with capitalize: "relative" (default) or "total" (uptime).
  function rsTimestamp(ts, locale, format = 'relative') {
    const d = new Date(ts);
    if (Number.isNaN(d.getTime())) return '';
    const text = format === 'total' ? rsRelativeTime(new Date(), locale, d, false) : rsRelativeTime(d, locale);
    return rsCapitalize(text);
  }

  window.RusstumShared = { color, COLOR_OPTIONS, act, resolveImageUrl, timestamp: rsTimestamp, relativeTime: rsRelativeTime };
})();
