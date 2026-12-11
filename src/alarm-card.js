/**
 * Alarm Card for Home Assistant
 *
 * A bedside-style alarm: the wake time big (tap to change it), an on/off
 * switch, when it will next ring, status pills for what happens around it,
 * and small toggles for the automations behind it.
 *
 * "Next alarm" asks the Workday integration (workday.check_date, which knows
 * holidays) for the next day the alarm can ring: today if the wake time is
 * still ahead, else tomorrow, else the next workday. It shows a warning when
 * the person isn't home, since the alarm automations only run when they are.
 *
 * Configuration:
 *   type: custom:alarm-card
 *   title: Alarm                                  # Optional
 *   wake_time: input_datetime.alex_wake_time      # time-only input_datetime
 *   alarm: input_boolean.alex_alarm               # on / off
 *   workday: binary_sensor.workday_sensor         # Optional: Workday integration sensor
 *   person: person.alex                           # Optional: shown as a pill; alarm needs them home
 *   step_minutes: 5                               # Optional: −/+ step when editing (default 5)
 *   pills:                                        # Optional status pills
 *     - name: Sunrise
 *       icon: mdi:weather-sunset-up
 *       entity: automation.alex_sunrise_lights    # on/off shown on the pill
 *       offset_minutes: -15                       # time shown = wake time + offset
 *     - name: Sonos backup
 *       icon: mdi:speaker
 *       entity: switch.bedroom_alarm              # a Sonos alarm switch shows its own time attribute
 *   automations:                                  # Optional small toggles
 *     - automation.alex_wake_up_alarm
 *     - { entity: automation.alex_sunrise_lights, name: Sunrise lights }
 */

const alEsc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const alItem = (v) => (typeof v === 'string' ? { entity: v } : v && typeof v === 'object' && v.entity ? v : null);
const AL_NA = ['unavailable', 'unknown'];

const alPad = (n) => String(n).padStart(2, '0');
const alIsoDate = (d) => `${d.getFullYear()}-${alPad(d.getMonth() + 1)}-${alPad(d.getDate())}`;

class AlarmCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this._workdays = new Map();   // 'YYYY-MM-DD' → true / false (from workday.check_date)
    this._editing = false;
    this.shadowRoot.addEventListener('click', (ev) => this._onClick(ev));
    this.shadowRoot.addEventListener('change', (ev) => this._onChange(ev));
  }

  setConfig(config) {
    if (!config?.wake_time) throw new Error('Set wake_time (a time-only input_datetime)');
    this._config = {
      step_minutes: 5, ...config,
      pills: (Array.isArray(config.pills) ? config.pills : []).map(alItem).filter(Boolean),
      automations: (Array.isArray(config.automations) ? config.automations : []).map(alItem).filter(Boolean),
    };
    this._lastHtml = null;
    if (this._hass) this._render();
  }

  set hass(hass) {
    const old = this._hass;
    this._hass = hass;
    if (!this._config) return;
    if (old && this._watched().every((id) => old.states[id] === hass.states[id])) return;
    this._render();
  }

  connectedCallback() { this._tick = setInterval(() => { this._lastHtml = null; this._render(); }, 60 * 1000); }
  disconnectedCallback() { clearInterval(this._tick); }

  _watched() {
    const c = this._config;
    return [c.wake_time, c.alarm, c.workday, c.person, ...c.pills.map((p) => p.entity), ...c.automations.map((a) => a.entity)].filter(Boolean);
  }

  _st(id) { return id ? this._hass.states[id] : undefined; }

  // Wake time as minutes after midnight.
  _wakeMinutes() {
    const st = this._st(this._config.wake_time);
    if (!st || AL_NA.includes(st.state)) return null;
    const a = st.attributes;
    if (a.hour != null && a.minute != null) return Number(a.hour) * 60 + Number(a.minute);
    const m = String(st.state).match(/(\d{1,2}):(\d{2})/);
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
  }

  _fmtTime(mins, opts = {}) {
    const d = new Date(2000, 0, 1, Math.floor(mins / 60) % 24, ((mins % 60) + 60) % 60);
    const lang = this._hass.locale?.language || this._hass.language || navigator.language;
    const tf = this._hass.locale?.time_format;
    const hour12 = tf === '12' ? true : tf === '24' ? false : undefined;
    return new Intl.DateTimeFormat(lang, { hour: 'numeric', minute: '2-digit', hour12, ...opts }).format(d);
  }

  // Ask the Workday integration about a date (cached). Falls back to the
  // sensor's workdays / excludes attributes (no holiday knowledge).
  _isWorkday(date) {
    const c = this._config, key = alIsoDate(date);
    if (!c.workday) return true;
    if (this._workdays.has(key)) return this._workdays.get(key);
    const st = this._st(c.workday);
    const days = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
    const guess = st?.attributes?.workdays ? st.attributes.workdays.includes(days[date.getDay()]) : true;
    if (!this._asked?.has(key) && typeof this._hass.callWS === 'function') {
      (this._asked ||= new Set()).add(key);
      this._hass.callWS({
        type: 'call_service', domain: 'workday', service: 'check_date', return_response: true,
        service_data: { check_date: key }, target: { entity_id: c.workday },
      }).then((res) => {
        const v = res?.response?.[c.workday]?.workday;
        if (typeof v === 'boolean') { this._workdays.set(key, v); this._lastHtml = null; this._render(); }
      }).catch(() => { /* keep the guess */ });
    }
    return guess;
  }

  _nextAlarm(wake) {
    const now = new Date();
    const today = new Date(now); today.setHours(0, 0, 0, 0);
    const first = now.getHours() * 60 + now.getMinutes() < wake ? 0 : 1;
    for (let i = first; i < first + 14; i++) {
      const d = new Date(today); d.setDate(today.getDate() + i);
      if (this._isWorkday(d)) return { date: d, offset: i };
    }
    return null;
  }

  _dayLabel(next) {
    if (next.offset === 0) return 'Today';
    if (next.offset === 1) return 'Tomorrow';
    const lang = this._hass.locale?.language || this._hass.language || navigator.language;
    return new Intl.DateTimeFormat(lang, { weekday: 'long', ...(next.offset > 6 ? { month: 'short', day: 'numeric' } : {}) }).format(next.date);
  }

  _pillTime(p, wake) {
    const st = this._st(p.entity);
    const own = st?.attributes?.time && String(st.attributes.time).match(/(\d{1,2}):(\d{2})/);   // e.g. a Sonos alarm switch
    if (p.offset_minutes != null && wake != null) return this._fmtTime(wake + Number(p.offset_minutes));
    if (own) return this._fmtTime(Number(own[1]) * 60 + Number(own[2]));
    return '';
  }

  _render() {
    const c = this._config, h = this._hass;
    if (!c || !h) return;
    const wake = this._wakeMinutes();
    const alarm = this._st(c.alarm);
    const on = c.alarm ? alarm?.state === 'on' : true;
    const person = this._st(c.person);
    const away = person && person.state !== 'home';

    let nextLine;
    if (wake == null) nextLine = { text: 'Wake time unavailable', cls: 'warn' };
    else if (!on) nextLine = { text: 'Off', cls: 'off' };
    else {
      const next = this._nextAlarm(wake);
      const day = next ? this._dayLabel(next) : '';
      nextLine = next ? { text: `Next alarm ${next.offset < 2 ? day.toLowerCase() : day}, ${this._fmtTime(wake)}`, cls: '' }
        : { text: 'No workday in the next two weeks', cls: 'warn' };
      if (away) nextLine = { text: `${nextLine.text} · won't ring while ${person.attributes.friendly_name || 'away'} is away`, cls: 'warn' };
    }

    const pills = c.pills.map((p, i) => {
      const st = this._st(p.entity);
      const pOn = st?.state === 'on';
      const na = !st || AL_NA.includes(st.state);
      const time = this._pillTime(p, wake);
      const name = p.name || st?.attributes?.friendly_name || p.entity;
      return `<button class="pill ${pOn ? 'on' : ''} ${na ? 'na' : ''}" data-act="more" data-e="${alEsc(p.entity)}"
          aria-label="${alEsc(`${name}${time ? ` ${time}` : ''}: ${na ? 'unavailable' : pOn ? 'on' : 'off'}`)}">
          <ha-icon icon="${alEsc(p.icon || st?.attributes?.icon || 'mdi:circle-medium')}"></ha-icon>
          <span>${alEsc(name)}${time ? ` <b>${alEsc(time)}</b>` : ''}</span>
          <span class="dot"></span></button>`;
    });
    if (person) {
      const home = person.state === 'home';
      const name = person.attributes.friendly_name || 'Person';
      pills.push(`<button class="pill ${home ? 'on' : 'warn'}" data-act="more" data-e="${alEsc(c.person)}" aria-label="${alEsc(`${name}: ${home ? 'home' : person.state}`)}">
          <ha-icon icon="${home ? 'mdi:home-account' : 'mdi:account-arrow-right'}"></ha-icon><span>${alEsc(name)} ${home ? 'home' : 'away'}</span></button>`);
    }

    const autos = c.automations.map((a, i) => {
      const st = this._st(a.entity);
      const aOn = st?.state === 'on';
      const na = !st || AL_NA.includes(st.state);
      const name = a.name || st?.attributes?.friendly_name || a.entity;
      return `<label class="auto ${na ? 'na' : ''}">
          <span>${alEsc(name)}</span>
          <input type="checkbox" role="switch" data-act="auto" data-i="${i}" ${aOn ? 'checked' : ''} ${na ? 'disabled' : ''} aria-label="${alEsc(name)}">
        </label>`;
    }).join('');

    const time = wake == null ? '--:--' : this._fmtTime(wake);
    const [hm, ampm] = time.split(/\s(?=[AaPp]\.?[Mm])/);
    const edit = this._editing && wake != null ? `
      <div class="edit" role="group" aria-label="Change wake time">
        <button class="step" data-act="step" data-d="-1" aria-label="${c.step_minutes} minutes earlier"><ha-icon icon="mdi:minus"></ha-icon></button>
        <input type="time" data-act="time" value="${alPad(Math.floor(wake / 60))}:${alPad(wake % 60)}" aria-label="Wake time">
        <button class="step" data-act="step" data-d="1" aria-label="${c.step_minutes} minutes later"><ha-icon icon="mdi:plus"></ha-icon></button>
        <button class="done" data-act="done">Done</button>
      </div>` : '';

    const html = `
      <style>
        :host { display: block; min-width: 0; }
        ha-card { padding: 16px; overflow: hidden; }
        button { font: inherit; color: inherit; background: none; border: 0; padding: 0; cursor: pointer; -webkit-tap-highlight-color: transparent; }
        button:focus-visible, input:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 2px; border-radius: 8px; }
        .title { font-size: .85em; font-weight: 600; letter-spacing: .04em; text-transform: uppercase; color: var(--secondary-text-color); margin-bottom: 4px; }
        .top { display: flex; align-items: center; gap: 12px; }
        .time { flex: 1; min-width: 0; text-align: left; line-height: 1; color: var(--primary-text-color); }
        .time .hm { font-size: 3.2em; font-weight: 300; letter-spacing: -.02em; font-variant-numeric: tabular-nums; }
        .time .ap { font-size: 1.1em; font-weight: 500; margin-left: 4px; color: var(--secondary-text-color); }
        .time.off { color: var(--secondary-text-color); opacity: .6; }
        .sw { flex: none; position: relative; width: 56px; height: 32px; border-radius: 16px; background: var(--disabled-color, rgba(127,127,127,.35)); transition: background .2s; }
        .sw::after { content: ''; position: absolute; top: 3px; left: 3px; width: 26px; height: 26px; border-radius: 50%; background: #fff;
          box-shadow: 0 1px 3px rgba(0,0,0,.3); transition: transform .2s; }
        .sw.on { background: var(--primary-color); }
        .sw.on::after { transform: translateX(24px); }
        .next { margin-top: 8px; font-size: .9em; color: var(--primary-text-color); }
        .next.off { color: var(--secondary-text-color); }
        .next.warn { color: var(--warning-color, #ff9800); }
        .edit { display: flex; align-items: center; gap: 8px; margin-top: 12px; flex-wrap: wrap; }
        .edit input { font: inherit; font-size: 1.2em; padding: 6px 10px; border-radius: 10px; border: 1px solid var(--divider-color, #ccc);
          background: var(--secondary-background-color, transparent); color: var(--primary-text-color); color-scheme: light dark; }
        .step { width: 40px; height: 40px; border-radius: 50%; display: grid; place-items: center; background: var(--secondary-background-color, rgba(127,127,127,.12)); }
        .done { margin-left: auto; padding: 8px 16px; border-radius: 18px; font-weight: 600; color: var(--primary-color); background: rgba(var(--rgb-primary-color, 3, 169, 244), .12); }
        .pills { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 12px; }
        .pill { display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 12px 0 9px; border-radius: 16px; font-size: .82em;
          background: var(--secondary-background-color, rgba(127,127,127,.12)); color: var(--secondary-text-color); }
        .pill ha-icon { --mdc-icon-size: 17px; display: flex; }
        .pill b { color: var(--primary-text-color); font-weight: 600; }
        .pill .dot { width: 7px; height: 7px; border-radius: 50%; background: var(--disabled-text-color, #9e9e9e); }
        .pill.on ha-icon { color: var(--primary-color); }
        .pill.on .dot { background: var(--success-color, #4caf50); }
        .pill.warn { color: var(--warning-color, #ff9800); background: rgba(var(--rgb-warning-color, 255, 152, 0), .14); }
        .pill.na { opacity: .5; }
        .autos { margin-top: 12px; padding-top: 8px; border-top: 1px solid var(--divider-color, rgba(127,127,127,.15)); display: grid; gap: 2px; }
        .auto { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 36px; font-size: .85em; color: var(--secondary-text-color); cursor: pointer; }
        .auto.na { opacity: .5; }
        .auto input { appearance: none; -webkit-appearance: none; flex: none; position: relative; width: 36px; height: 20px; margin: 0; border-radius: 10px;
          background: var(--disabled-color, rgba(127,127,127,.35)); cursor: pointer; transition: background .2s; }
        .auto input::after { content: ''; position: absolute; top: 2px; left: 2px; width: 16px; height: 16px; border-radius: 50%; background: #fff; transition: transform .2s; }
        .auto input:checked { background: var(--primary-color); }
        .auto input:checked::after { transform: translateX(16px); }
        @media (prefers-reduced-motion: reduce) { .sw, .sw::after, .auto input, .auto input::after { transition: none; } }
      </style>
      <ha-card>
        ${c.title ? `<div class="title">${alEsc(c.title)}</div>` : ''}
        <div class="top">
          <button class="time ${on ? '' : 'off'}" data-act="edit" aria-label="Wake time ${alEsc(time)}. Change" aria-expanded="${this._editing}">
            <span class="hm">${alEsc(hm)}</span>${ampm ? `<span class="ap">${alEsc(ampm)}</span>` : ''}
          </button>
          ${c.alarm ? `<button class="sw ${on ? 'on' : ''}" data-act="toggle" role="switch" aria-checked="${on}" aria-label="Alarm ${on ? 'on' : 'off'}"></button>` : ''}
        </div>
        <div class="next ${nextLine.cls}">${alEsc(nextLine.text)}</div>
        ${edit}
        ${pills.length ? `<div class="pills">${pills.join('')}</div>` : ''}
        ${autos ? `<div class="autos">${autos}</div>` : ''}
      </ha-card>`;
    if (html === this._lastHtml) return;
    this._lastHtml = html;
    this.shadowRoot.innerHTML = html;
  }

  _setWake(mins) {
    const m = ((mins % 1440) + 1440) % 1440;
    this._hass.callService('input_datetime', 'set_datetime', { entity_id: this._config.wake_time, time: `${alPad(Math.floor(m / 60))}:${alPad(m % 60)}:00` });
  }

  _onClick(ev) {
    const el = ev.target.closest('[data-act]');
    if (!el || !this._hass) return;
    const c = this._config;
    switch (el.dataset.act) {
      case 'edit': this._editing = !this._editing; this._lastHtml = null; this._render(); break;
      case 'done': this._editing = false; this._lastHtml = null; this._render(); break;
      case 'toggle': this._hass.callService('input_boolean', 'toggle', { entity_id: c.alarm }); break;
      case 'step': {
        const w = this._wakeMinutes();
        if (w != null) this._setWake(w + Number(el.dataset.d) * (Number(c.step_minutes) || 5));
        break;
      }
      case 'more':
        if (el.dataset.e) this.dispatchEvent(new CustomEvent('hass-more-info', { detail: { entityId: el.dataset.e }, bubbles: true, composed: true }));
        break;
      default:
    }
  }

  _onChange(ev) {
    const el = ev.target;
    if (el.dataset?.act === 'time' && el.value) {
      const [hh, mm] = el.value.split(':').map(Number);
      this._setWake(hh * 60 + mm);
    } else if (el.dataset?.act === 'auto') {
      const a = this._config.automations[Number(el.dataset.i)];
      if (a) this._hass.callService('automation', el.checked ? 'turn_on' : 'turn_off', { entity_id: a.entity });
    }
  }

  getCardSize() { return 4; }
  getGridOptions() { return { columns: 6, min_columns: 4, rows: 'auto' }; }

  static async getConfigElement() {
    await window.RusstumEditor.ensureHaForm();
    return document.createElement('alarm-card-editor');
  }

  static getStubConfig(hass) {
    const ids = Object.keys(hass?.states || {});
    const wake = ids.find((id) => id.startsWith('input_datetime.') && hass.states[id].attributes.has_time && !hass.states[id].attributes.has_date);
    const alarm = ids.find((id) => id.startsWith('input_boolean.') && /alarm/.test(id));
    return { wake_time: wake || 'input_datetime.wake_time', ...(alarm ? { alarm } : {}) };
  }
}

customElements.define('alarm-card', AlarmCard);

window.customCards = window.customCards || [];
window.customCards.push({
  type: 'alarm-card',
  name: 'Alarm Card',
  description: 'Big wake time (tap to change), on/off, next alarm from the Workday integration, status pills and automation toggles.',
  preview: true,
});

class AlarmCardEditor extends window.RusstumEditor {
  _sections() {
    const { f } = window.RusstumEditor;
    return [
      { title: 'Alarm', icon: 'mdi:alarm', schema: [
        f.text('title', 'Title', 'Optional'),
        f.grid(f.entity('wake_time', 'Wake time', 'Time-only input_datetime', 'input_datetime'), f.entity('alarm', 'On / off', '', 'input_boolean')),
        f.grid(f.entity('workday', 'Workday sensor', 'Next alarm skips non-workdays and holidays', 'binary_sensor'), f.entity('person', 'Person', 'Alarm only rings when home', 'person')),
        f.number('step_minutes', 'Step when editing', { min: 1, max: 60, unit: 'min', helper: 'Default: 5' }),
      ] },
      { title: 'Status pills', icon: 'mdi:label-multiple-outline', list: {
        key: 'pills', collapsible: true, label: (p, i) => p.name || p.entity || `Pill ${i + 1}`, newItem: () => ({}), addLabel: 'Add pill',
        schema: [f.entity('entity', 'Entity'), f.grid(f.text('name', 'Name'), f.icon('icon')),
          f.number('offset_minutes', 'Time = wake time +', { min: -720, max: 720, unit: 'min', helper: 'e.g. -15 for 15 minutes before' })],
      } },
      { title: 'Automation toggles', icon: 'mdi:robot', list: {
        key: 'automations', label: (a, i) => a.name || a.entity || `Automation ${i + 1}`, newItem: () => ({}), addLabel: 'Add automation',
        schema: [f.grid(f.entity('entity', 'Automation', '', 'automation'), f.text('name', 'Name'))],
      } },
    ];
  }

  setConfig(config) {
    const obj = (v) => (Array.isArray(v) ? v.map((e) => (typeof e === 'string' ? { entity: e } : e)) : v);
    super.setConfig({ ...config, pills: obj(config.pills), automations: obj(config.automations) });
  }
}

customElements.define('alarm-card-editor', AlarmCardEditor);
