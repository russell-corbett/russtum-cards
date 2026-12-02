/**
 * Russtum Status Bar for Home Assistant
 *
 * The badge bar from the top of every view, as one card: centred pill chips
 * that look like Home Assistant's own view badges, update live, and follow
 * the same visibility rules (state, state_not, numeric_state, screen, user,
 * and, or). Put it once at the top of a sections view instead of copying the
 * same badges onto every view.
 *
 * The chips live in ONE file in your Home Assistant, so every view shares
 * them and they stay out of this (public) repository:
 *
 *   /config/www/russtum-status-bar-chips.js   (served as /local/…)
 *     window.RusstumStatusBarChips = {
 *       nav:    [ …badges shown as navigation chips… ],
 *       alerts: [ …badges shown as alert chips… ],
 *     };
 *
 * Each chip has the same shape as a view badge (entity, name, icon, color,
 * show_name, show_state, show_icon, state_content, tap_action, hold_action,
 * visibility). A plain list works too; then give chips `group: nav` or
 * `group: alert` for `mode` to filter them.
 *
 * When no chip is showing, the card hides itself and Home Assistant removes
 * its space (and its section's, if it is the section's only card). It stays
 * visible while you edit the dashboard.
 *
 * Configuration:
 *   type: custom:russtum-status-bar
 *   mode: full            # full (default) | alerts | nav
 *   chips_file: /local/russtum-status-bar-chips.js   # default
 *   chips: [ … ]          # Optional: chips right here instead of the file
 */

const SB_FILE = '/local/russtum-status-bar-chips.js';
const sbFiles = new Map();   // url → Promise<chips[]>, shared by every status bar on the page
const SB_LOAD_STAMP = Date.now();   // once per page load, so edits show after a refresh

// {nav, alerts} or a plain list → one list with groups.
function sbNormalize(data) {
  if (Array.isArray(data)) return data;
  if (data && typeof data === 'object' && (Array.isArray(data.nav) || Array.isArray(data.alerts))) {
    return [...(data.nav || []).map((c) => ({ ...c, group: 'nav' })), ...(data.alerts || []).map((c) => ({ ...c, group: 'alert' }))];
  }
  throw new Error('window.RusstumStatusBarChips must be a list or { nav: [...], alerts: [...] }');
}

// A classic <script> (not fetch / import) so it also loads on cast displays,
// where the page comes from another origin.
function sbLoad(url, hass) {
  // Already loaded another way (e.g. added as a dashboard resource).
  if (url === SB_FILE && !sbFiles.has(url) && window.RusstumStatusBarChips) {
    sbFiles.set(url, Promise.resolve().then(() => sbNormalize(window.RusstumStatusBarChips)));
  }
  if (!sbFiles.has(url)) {
    delete window.RusstumStatusBarChips;   // so we read what this file sets
    sbFiles.set(url, new Promise((resolve, reject) => {
      const src = window.RusstumShared.resolveImageUrl(hass, url);
      const el = document.createElement('script');
      el.src = `${src}${src.includes('?') ? '&' : '?'}v=${SB_LOAD_STAMP}`;
      el.onload = () => {
        try {
          if (!window.RusstumStatusBarChips) throw new Error(`${url} loaded but did not set window.RusstumStatusBarChips`);
          resolve(sbNormalize(window.RusstumStatusBarChips));
        } catch (e) { reject(e); }
      };
      el.onerror = () => reject(new Error(`Could not load ${url}. Put your chips in /config/www/${url.replace(/^\/local\//, '')}`));
      document.head.appendChild(el);
    }));
  }
  return sbFiles.get(url);
}

// ── Helpers ──────────────────────────────────────────────────────────────────
const sbEsc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const SB_NA = ['unavailable', 'unknown'];
const SB_HOLD_MS = 500;

// Colours HA's badges and tiles accept by name; they map to --<name>-color.
const SB_THEME_COLORS = new Set(['primary', 'accent', 'disabled', 'red', 'pink', 'purple', 'deep-purple', 'indigo', 'blue',
  'light-blue', 'cyan', 'teal', 'green', 'light-green', 'lime', 'yellow', 'amber', 'orange', 'deep-orange', 'brown',
  'light-grey', 'grey', 'dark-grey', 'blue-grey', 'black', 'white']);

// Domains whose "on"-like states HA colours as active.
const SB_ACTIVE = { on: 1, open: 1, unlocked: 1, playing: 1, home: 1, heat: 1, cool: 1, heating: 1, cooling: 1, running: 1, active: 1, problem: 1 };

function sbColor(color, st) {
  if (color === 'none') return '';
  if (!color || color === 'state') {
    if (!st || SB_NA.includes(st.state)) return '';
    const domain = st.entity_id.split('.')[0];
    if (SB_ACTIVE[st.state] && domain !== 'sensor' && domain !== 'zone') {
      return `var(--state-${domain}-active-color, var(--state-active-color, var(--amber-color, #ffc107)))`;
    }
    return '';
  }
  if (SB_THEME_COLORS.has(color)) return `var(--${color}-color)`;
  return color;   // any CSS colour, e.g. "#ff8800" or "gray"
}

// ── State text, ported from HA's <state-display> (what view badges use) ────
const SB_TS_DOMAINS = new Set(['ai_task', 'button', 'conversation', 'event', 'image', 'infrared', 'input_button', 'notify',
  'radio_frequency', 'scene', 'stt', 'tag', 'tts', 'wake_word', 'datetime']);
const SB_TS_CLASSES = ['timestamp', 'uptime'];
const SB_TS_PROPS = ['last_updated', 'last_changed'];
const SB_TS_DOMAIN_CONTENTS = {
  calendar: ['start_time', 'end_time'], input_datetime: ['timestamp'], timer: ['finishes_at'],
  sun: ['next_dawn', 'next_dusk', 'next_midnight', 'next_noon', 'next_rising', 'next_setting'],
};
const SB_DEFAULT_CONTENT = {
  climate: ['state', 'current_temperature'], cover: ['state', 'current_position'], fan: ['percentage'],
  humidifier: ['state', 'current_humidity'], light: ['brightness'], timer: ['remaining_time'],
  update: ['install_status'], valve: ['state', 'current_position'],
};
const SB_HIDDEN_ZERO = { valve: ['current_position'], cover: ['current_position'], fan: ['percentage'], light: ['brightness'] };
const SB_SEP = ' · ';
const SB_WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const SB_DAY_MS = 86400000;

const sbCapitalize = (str) => {
  const first = str.codePointAt(0);
  if (first === undefined) return str;
  const letter = String.fromCodePoint(first);
  return letter.toUpperCase() + str.slice(letter.length);
};

function sbFirstWeekday(locale) {
  const fw = locale?.first_weekday;
  if (!fw || fw === 'language') {
    try {
      const l = new Intl.Locale(locale?.language || navigator.language);
      const info = l.weekInfo || (typeof l.getWeekInfo === 'function' ? l.getWeekInfo() : null);
      if (info) return info.firstDay % 7;
    } catch (e) { /* fall through */ }
    return 1;
  }
  return SB_WEEKDAYS.includes(fw) ? SB_WEEKDAYS.indexOf(fw) : 1;
}

const sbStartOfWeek = (d, weekStartsOn) => {
  const r = new Date(d);
  r.setDate(r.getDate() - ((r.getDay() - weekStartsOn + 7) % 7));
  return r;
};

// HA's selectUnit (src/common/util/select-unit.ts).
function sbSelectUnit(from, to, locale) {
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
  const days = Math.round((fromDate - toDate) / SB_DAY_MS);
  if (days === 0) return { value: Math.round(hours), unit: 'hour' };
  if (Math.abs(days) < T.day) return { value: days, unit: 'day' };
  const ws = sbFirstWeekday(locale);
  const weeks = Math.trunc(Math.round((sbStartOfWeek(fromDate, ws) - sbStartOfWeek(toDate, ws)) / SB_DAY_MS) / 7);
  if (weeks === 0) return { value: days, unit: 'day' };
  if (Math.abs(weeks) < T.week) return { value: weeks, unit: 'week' };
  const years = fromDate.getFullYear() - toDate.getFullYear();
  const months = years * 12 + fromDate.getMonth() - toDate.getMonth();
  if (months === 0) return { value: weeks, unit: 'week' };
  if (Math.abs(months) < T.month || years === 0) return { value: months, unit: 'month' };
  return { value: Math.round(years), unit: 'year' };
}

// HA's relativeTime (src/common/datetime/relative_time.ts).
function sbRelativeTime(from, locale, to, includeTense = true) {
  const lang = locale?.language || navigator.language;
  const diff = sbSelectUnit(from, to ?? Date.now(), locale);
  if (includeTense) return new Intl.RelativeTimeFormat(lang, { numeric: 'auto', style: 'long' }).format(diff.value, diff.unit);
  return new Intl.NumberFormat(lang, { style: 'unit', unit: diff.unit, unitDisplay: 'long' }).format(Math.abs(diff.value));
}

// hui-timestamp-display with capitalize: "relative" (default) or "total" (uptime).
function sbTimestamp(ts, locale, format = 'relative') {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '';
  const text = format === 'total' ? sbRelativeTime(new Date(), locale, d, false) : sbRelativeTime(d, locale);
  return sbCapitalize(text);
}

// Older badges used display_type; translate it the way HA does.
function sbFlags(chip) {
  const dt = chip.display_type;
  const base = dt === 'minimal' ? { show_name: false, show_state: false }
    : dt === 'complete' ? { show_name: true, show_state: true }
      : dt === 'standard' ? { show_name: false, show_state: true } : {};
  return {
    showName: chip.show_name ?? base.show_name ?? false,
    showState: chip.show_state ?? base.show_state ?? true,
    showIcon: chip.show_icon ?? true,
  };
}

class RusstumStatusBar extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this._mql = new Map();   // media query → MediaQueryList
    this._onMedia = () => this._render(true);
    const sr = this.shadowRoot;
    sr.addEventListener('pointerdown', (ev) => this._down(ev));
    sr.addEventListener('pointerup', (ev) => this._up(ev));
    sr.addEventListener('pointercancel', () => this._cancel());
    sr.addEventListener('pointermove', (ev) => { if (this._hold && Math.hypot(ev.clientX - this._hold.x, ev.clientY - this._hold.y) > 10) this._cancel(); });
    sr.addEventListener('contextmenu', (ev) => { if (ev.target.closest('.badge')) ev.preventDefault(); });
    sr.addEventListener('keydown', (ev) => this._key(ev));
  }

  setConfig(config) {
    const mode = config?.mode || 'full';
    if (!['full', 'alerts', 'nav'].includes(mode)) throw new Error('mode must be full, alerts or nav');
    if (config.chips != null && !Array.isArray(config.chips)) throw new Error('chips must be a list');
    this._config = { chips_file: SB_FILE, ...config, mode };
    this._error = null;
    this._setChips(Array.isArray(config.chips) ? config.chips : []);
    this._loading = !Array.isArray(config.chips);
    if (this._loading && this._hass) this._loadFile();
    if (this._hass) this._render(true);
  }

  _setChips(source) {
    const mode = this._config.mode;
    let list;
    try { list = sbNormalize(source); } catch (e) { this._error = e.message; list = []; }
    const chips = list.filter((c) => c && typeof c === 'object' && c.entity)
      .filter((c) => mode === 'full' || !c.group || c.group === (mode === 'nav' ? 'nav' : 'alert'));
    this._chips = chips;
    this._watch = this._collectEntities(chips);
    this._setupMedia(chips);
    this._lastHtml = null;
  }

  _loadFile() {
    if (this._fileFor === this._config) return;
    this._fileFor = this._config;
    const cfg = this._config;
    sbLoad(cfg.chips_file, this._hass)
      .then((chips) => { if (this._config === cfg) { this._loading = false; this._setChips(chips); } })
      .catch((e) => { if (this._config === cfg) { this._loading = false; this._error = e.message; console.warn('russtum-status-bar:', e.message); } })
      .finally(() => { if (this._config === cfg) this._render(true); });
  }

  set hass(hass) {
    const old = this._hass;
    this._hass = hass;
    if (!this._config) return;
    if (this._loading) this._loadFile();
    if (old && this._watch.every((id) => old.states[id] === hass.states[id])) return;
    this._render(true);
  }

  connectedCallback() {
    this._setupMedia(this._chips || []);
    // Relative times ("In 3 hours") move on their own; HA refreshes them every second.
    this._tick = setInterval(() => { if (this._ticking) this._render(false); }, 1000);
  }

  disconnectedCallback() {
    clearInterval(this._tick);
    this._cancel();
    for (const m of this._mql.values()) m.removeEventListener('change', this._onMedia);
    this._mql.clear();
  }

  // ── Visibility (HA's conditional-card rules) ──────────────────────────────
  _collectEntities(chips) {
    const ids = new Set();
    const walk = (conds) => (conds || []).forEach((c) => {
      if (c.entity) ids.add(c.entity);
      for (const k of ['above', 'below']) if (typeof c[k] === 'string' && c[k].includes('.')) ids.add(c[k]);
      if (c.conditions) walk(c.conditions);
    });
    for (const c of chips) { ids.add(c.entity); walk(c.visibility); }
    return [...ids];
  }

  _setupMedia(chips) {
    for (const m of this._mql.values()) m.removeEventListener('change', this._onMedia);
    this._mql.clear();
    const walk = (conds) => (conds || []).forEach((c) => {
      if (c.condition === 'screen' && c.media_query && !this._mql.has(c.media_query)) {
        const m = window.matchMedia(c.media_query);
        m.addEventListener('change', this._onMedia);
        this._mql.set(c.media_query, m);
      }
      if (c.conditions) walk(c.conditions);
    });
    for (const c of chips) walk(c.visibility);
  }

  _numeric(v) {
    if (typeof v === 'string' && v.includes('.') && this._hass.states[v]) return Number(this._hass.states[v].state);
    return Number(v);
  }

  _check(cond) {
    const h = this._hass;
    switch (cond.condition) {
      case 'screen': {
        const m = this._mql.get(cond.media_query) || window.matchMedia(cond.media_query);
        return m.matches;
      }
      case 'numeric_state': {
        const st = h.states[cond.entity];
        const v = st ? Number(st.state) : NaN;
        if (!st || Number.isNaN(v)) return false;
        if (cond.above != null && !(v > this._numeric(cond.above))) return false;
        if (cond.below != null && !(v < this._numeric(cond.below))) return false;
        return true;
      }
      case 'user':
        return Array.isArray(cond.users) && cond.users.includes(h.user?.id);
      case 'and':
        return (cond.conditions || []).every((c) => this._check(c));
      case 'or':
        return (cond.conditions || []).some((c) => this._check(c));
      case 'state':
      default: {
        if (!cond.entity) return true;
        const state = h.states[cond.entity]?.state ?? 'unavailable';
        const list = (v) => (Array.isArray(v) ? v : [v]).map(String);
        if (cond.state != null) return list(cond.state).includes(state);
        if (cond.state_not != null) return !list(cond.state_not).includes(state);
        return true;
      }
    }
  }

  _visible(chip) { return (chip.visibility || []).every((c) => this._check(c)); }

  // ── Rendering ────────────────────────────────────────────────────────────
  // Same text a native view badge shows (HA's <state-display>). Sets
  // this._ticking when it contains a relative time that needs refreshing.
  _stateText(chip, st) {
    if (!st) return 'Not found';
    const h = this._hass;
    const locale = h.locale || { language: h.language };
    const domain = st.entity_id.split('.')[0];
    const fmtState = () => {
      try { if (typeof h.formatEntityState === 'function') return h.formatEntityState(st); } catch (e) { /* older HA */ }
      const unit = st.attributes.unit_of_measurement;
      return unit ? `${st.state} ${unit}` : st.state;
    };
    const norm = (k) => (k === 'last-changed' ? 'last_changed' : k === 'last-updated' ? 'last_updated' : k);
    const raw = chip.state_content ?? SB_DEFAULT_CONTENT[domain] ?? 'state';
    const contents = (Array.isArray(raw) ? raw : [raw]).map(norm);

    const one = (k) => {
      if (k === 'state') {
        const noValue = st.state === 'unavailable' || st.state === 'unknown';
        if (!noValue && (SB_TS_CLASSES.includes(st.attributes.device_class) || SB_TS_DOMAINS.has(domain))) {
          this._ticking = true;
          return sbTimestamp(st.state, locale, st.attributes.device_class === 'uptime' ? 'total' : 'relative');
        }
        return fmtState();
      }
      const domainTs = SB_TS_DOMAIN_CONTENTS[domain]?.includes(k);
      if (SB_TS_PROPS.includes(k) || k === 'last_triggered' || domainTs) {
        const v = SB_TS_PROPS.includes(k) ? st[k] : st.attributes[k];
        if (v == null || v === '') return undefined;
        this._ticking = true;
        return sbTimestamp(v, locale);
      }
      const v = st.attributes[k];
      if (v == null || (SB_HIDDEN_ZERO[domain]?.includes(k) && !v)) return undefined;
      try { if (typeof h.formatEntityAttributeValue === 'function') return h.formatEntityAttributeValue(st, k); } catch (e) { /* fall through */ }
      return String(v);
    };

    const values = contents.map(one).filter((v) => v != null && v !== '');
    return values.length ? values.join(SB_SEP) : fmtState();
  }

  _render(force) {
    const h = this._hass;
    if (!this._config || !h) return;
    const shown = [];
    this._ticking = false;
    this._chips.forEach((chip, i) => { if (this._visible(chip)) shown.push(i); });
    this._shown = shown;

    const html = shown.map((i) => {
      const chip = this._chips[i];
      const st = h.states[chip.entity];
      const { showName, showState, showIcon } = sbFlags(chip);
      const name = chip.name || st?.attributes?.friendly_name || chip.entity;
      const state = showState ? this._stateText(chip, st) : '';
      const label = showName && showState ? name : '';
      const content = showState ? state : showName ? name : '';
      const iconOnly = !content && !label;
      const color = sbColor(chip.color, st);
      const na = !st || SB_NA.includes(st.state);
      const action = chip.tap_action?.action ?? 'more-info';
      const aria = [name, state].filter(Boolean).join(': ');
      return `<div class="badge ${iconOnly ? 'icon-only' : ''} ${na ? 'na' : ''} ${action === 'none' ? 'static' : ''}" data-i="${i}"
          role="${action === 'none' ? 'status' : 'button'}" ${action === 'none' ? '' : 'tabindex="0"'} aria-label="${sbEsc(aria)}" title="${sbEsc(aria)}"
          ${color ? `style="--badge-color:${sbEsc(color)}"` : ''}>
          ${showIcon ? `<ha-state-icon data-i="${i}"></ha-state-icon>` : ''}
          ${iconOnly ? '' : `<span class="info">${label ? `<span class="label">${sbEsc(label)}</span>` : ''}${content ? `<span class="content">${sbEsc(content)}</span>` : ''}</span>`}
        </div>`;
    }).join('');

    const full = `
      <style>
        :host { display: block; }
        .badges { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: center; gap: 8px; margin: 0; }
        .badges:empty { display: none; }
        /* Matches HA's <ha-badge> (view badges). */
        .badge {
          --ha-ripple-color: var(--badge-color);
          display: inline-flex; align-items: center; justify-content: center; gap: 8px; box-sizing: border-box;
          height: var(--ha-badge-size, 36px); min-width: var(--ha-badge-size, 36px); padding: 0 12px;
          border-radius: var(--ha-badge-border-radius, calc(var(--ha-badge-size, 36px) / 2));
          background: var(--ha-card-background, var(--card-background-color, white));
          -webkit-backdrop-filter: var(--ha-card-backdrop-filter, none); backdrop-filter: var(--ha-card-backdrop-filter, none);
          border-width: var(--ha-card-border-width, 1px); border-style: solid;
          border-color: var(--ha-card-border-color, var(--divider-color, #e0e0e0));
          box-shadow: var(--ha-card-box-shadow, none);
          color: var(--primary-text-color); cursor: pointer; user-select: none; -webkit-tap-highlight-color: transparent;
          transition: box-shadow 180ms ease-in-out, border-color 180ms ease-in-out, background-color 180ms;
          font-family: var(--ha-font-family-body, Roboto, sans-serif); position: relative; overflow: hidden;
        }
        .badge.icon-only { padding: 0; width: var(--ha-badge-size, 36px); }
        .badge.static { cursor: default; }
        .badge:not(.static):hover::after, .badge:not(.static):focus-visible::after {
          content: ''; position: absolute; inset: 0; background: var(--badge-color, var(--primary-text-color)); opacity: .08; pointer-events: none; }
        .badge:not(.static):active::after { content: ''; position: absolute; inset: 0; background: var(--badge-color, var(--primary-text-color)); opacity: .16; }
        .badge:focus-visible { outline: none; box-shadow: 0 0 0 2px var(--badge-color, var(--primary-color)); }
        .badge ha-state-icon, .badge ha-icon {
          --mdc-icon-size: var(--ha-badge-icon-size, 18px); color: var(--badge-color, var(--state-icon-color, var(--secondary-text-color)));
          display: flex; flex: none; line-height: 0; }
        .badge.na ha-state-icon, .badge.na ha-icon { color: var(--state-unavailable-color, var(--disabled-text-color)); }
        .info { display: flex; flex-direction: column; align-items: flex-start; min-width: 0; padding-right: 4px; }
        .label { font-size: var(--ha-font-size-xs, 10px); font-weight: var(--ha-font-weight-medium, 500); line-height: 10px;
          letter-spacing: .1px; color: var(--secondary-text-color); white-space: nowrap; }
        .content { font-size: var(--ha-badge-font-size, var(--ha-font-size-s, 12px)); font-weight: var(--ha-font-weight-medium, 500);
          line-height: 16px; letter-spacing: .1px; color: var(--primary-text-color); white-space: nowrap; }
        .badge.na .content { color: var(--secondary-text-color); }
        .hint { padding: 8px 12px; text-align: center; font-size: 12px; color: var(--secondary-text-color);
          border: 1px dashed var(--divider-color, #ccc); border-radius: 18px; }
      </style>
      ${html ? `<div class="badges" role="group" aria-label="Status">${html}</div>` : this._editing() ? `<div class="hint">${sbEsc(this._hint())}</div>` : ''}`;
    this._setHidden(!html);
    if (!force && full === this._lastHtml) return;
    if (full !== this._lastHtml) {
      this._lastHtml = full;
      this.shadowRoot.innerHTML = full;
    }
    this._wireIcons();
  }

  _editing() { return !!(this.editMode || this.preview); }

  _hint() {
    if (this._error) return `Status bar: ${this._error}`;
    if (this._loading) return 'Status bar: loading chips…';
    if (!this._chips.length) return 'Status bar: no chips for this mode';
    return 'Status bar: no chips to show right now (hidden on the dashboard)';
  }

  // Tell Home Assistant's card wrapper to hide (or show) this card. It hides
  // the card's grid cell, and the whole section if this is its only card.
  _setHidden(empty) {
    const hide = empty && !this._editing() && !this._loading;
    if (this.hidden === hide) return;
    this.hidden = hide;
    this.dispatchEvent(new CustomEvent('card-visibility-changed', { detail: { value: !hide }, bubbles: true, composed: true }));
  }

  // ha-state-icon takes properties (it picks the entity's own / domain icon).
  _wireIcons() {
    const h = this._hass;
    this.shadowRoot.querySelectorAll('ha-state-icon[data-i]').forEach((el) => {
      const chip = this._chips[Number(el.dataset.i)];
      const st = h.states[chip.entity];
      if (!customElements.get('ha-state-icon')) {
        // Outside HA's frontend: fall back to ha-icon with the configured icon.
        const icon = chip.icon || st?.attributes?.icon || 'mdi:information-outline';
        el.replaceWith(Object.assign(document.createElement('ha-icon'), { icon }));
        return;
      }
      el.hass = h;
      el.stateObj = st;
      el.icon = chip.icon || undefined;   // "" means "use the entity's icon"
    });
  }

  // ── Actions: handed to HA, which runs them (incl. confirmation dialogs) ──
  _fire(i, kind) {
    const chip = this._chips[i];
    if (!chip) return;
    const key = `${kind}_action`;
    const config = { entity: chip.entity, tap_action: chip.tap_action || { action: 'more-info' } };
    if (chip.hold_action) config.hold_action = chip.hold_action;
    if (chip.double_tap_action) config.double_tap_action = chip.double_tap_action;
    if ((config[key]?.action ?? (kind === 'tap' ? 'more-info' : 'none')) === 'none') return;
    this.dispatchEvent(new CustomEvent('hass-action', { detail: { config, action: kind }, bubbles: true, composed: true }));
  }

  _badge(ev) { return ev.target.closest('.badge[data-i]'); }

  _down(ev) {
    const b = this._badge(ev);
    if (!b || ev.button > 0) return;
    const i = Number(b.dataset.i);
    this._hold = { b, i, x: ev.clientX, y: ev.clientY, fired: false,
      t: this._chips[i]?.hold_action ? setTimeout(() => { this._hold.fired = true; this._fire(i, 'hold'); }, SB_HOLD_MS) : null };
  }

  _up(ev) {
    const h = this._hold;
    this._cancel();
    if (!h || h.fired || this._badge(ev) !== h.b) return;
    this._fire(h.i, 'tap');
  }

  _cancel() { if (this._hold?.t) clearTimeout(this._hold.t); this._hold = null; }

  _key(ev) {
    const b = this._badge(ev);
    if (!b || (ev.key !== 'Enter' && ev.key !== ' ')) return;
    ev.preventDefault();
    this._fire(Number(b.dataset.i), 'tap');
  }

  getCardSize() { return 1; }
  getGridOptions() { return { columns: 'full', rows: 'auto' }; }

  static async getConfigElement() {
    await window.RusstumEditor.ensureHaForm();
    return document.createElement('russtum-status-bar-editor');
  }

  static getStubConfig() { return { mode: 'full' }; }
}

customElements.define('russtum-status-bar', RusstumStatusBar);

window.customCards = window.customCards || [];
window.customCards.push({
  type: 'russtum-status-bar',
  name: 'Russtum Status Bar',
  description: 'The view badge bar as one card: navigation chips on phones, live alert chips on larger screens.',
  preview: false,
});

class RusstumStatusBarEditor extends window.RusstumEditor {
  _sections() {
    const { f } = window.RusstumEditor;
    return [
      { title: 'Status bar', icon: 'mdi:dots-horizontal-circle-outline', schema: [
        f.select('mode', 'Show', [
          { value: 'full', label: 'Everything (navigation on phones, alerts on larger screens)' },
          { value: 'alerts', label: 'Alert chips only' },
          { value: 'nav', label: 'Navigation chips only' },
        ], 'Default: everything'),
        f.text('chips_file', 'Chips file', 'Default: /local/russtum-status-bar-chips.js (that is /config/www/russtum-status-bar-chips.js)'),
      ] },
    ];
  }
}

customElements.define('russtum-status-bar-editor', RusstumStatusBarEditor);
