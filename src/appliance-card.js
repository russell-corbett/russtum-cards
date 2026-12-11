/**
 * Appliance Card for Home Assistant
 *
 * Washer, dryer, dishwasher (or anything with a cycle): Running for how long
 * and drawing how much, Done and how long ago (with a Clear button), or Idle.
 * Reads the helpers a "cycle" automation keeps:
 *
 *   input_text.<name>_cycle      "start ISO time|energy reading" while a cycle runs, empty otherwise
 *   input_boolean.<name>_done    on when a cycle finished and nobody has cleared it yet
 *   sensor.<name>_power_minute_average   live power (optional)
 *   binary_sensor.<name>_running         optional fallback for "running"
 *
 * Configuration:
 *   type: custom:appliance-card
 *   title: Laundry & dishes        # Optional
 *   layout: list                   # list (default) | compact (one row of tiles, e.g. a kitchen display)
 *   appliances:
 *     - washer                     # shorthand: entities named by the convention above
 *     - dryer
 *     - name: Dishwasher
 *       id: dishwasher             # entity name part (default: lower-cased name)
 *       icon: mdi:dishwasher
 *       cycle: input_text.dishwasher_cycle        # each entity can be set explicitly
 *       done: input_boolean.dishwasher_done
 *       power: sensor.dishwasher_power_minute_average
 *       running: binary_sensor.dishwasher_running
 */

const apEsc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const AP_ICONS = { washer: 'mdi:washing-machine', dryer: 'mdi:tumble-dryer', dishwasher: 'mdi:dishwasher' };
const AP_STALE_MS = 8 * 3600e3;   // the automations treat a cycle record over 8 h old as stale

function apMinutes(ms) {
  const m = Math.max(0, Math.round(ms / 60000));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`;
}

class ApplianceCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this.shadowRoot.addEventListener('click', (ev) => this._onClick(ev));
  }

  setConfig(config) {
    const raw = Array.isArray(config?.appliances) && config.appliances.length ? config.appliances : ['washer', 'dryer', 'dishwasher'];
    this._config = { layout: 'list', ...config };
    this._apps = raw.map((a) => {
      const o = typeof a === 'string' ? { id: a } : { ...a };
      const id = o.id || String(o.name || '').toLowerCase().replace(/\s+/g, '_');
      return {
        id, name: o.name || id.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()), icon: o.icon || AP_ICONS[id] || 'mdi:power-plug',
        cycle: o.cycle || `input_text.${id}_cycle`, done: o.done || `input_boolean.${id}_done`,
        power: o.power ?? `sensor.${id}_power_minute_average`, running: o.running ?? `binary_sensor.${id}_running`,
      };
    }).filter((a) => a.id);
    this._lastHtml = null;
    if (this._hass) this._render();
  }

  set hass(hass) {
    const old = this._hass;
    this._hass = hass;
    if (!this._config) return;
    const ids = this._apps.flatMap((a) => [a.cycle, a.done, a.power, a.running]);
    if (old && ids.every((id) => old.states[id] === hass.states[id])) return;
    this._render();
  }

  connectedCallback() { this._tick = setInterval(() => this._render(), 30 * 1000); }
  disconnectedCallback() { clearInterval(this._tick); }

  _state(a) {
    const h = this._hass, S = (id) => (id ? h.states[id] : undefined);
    const cycle = S(a.cycle), done = S(a.done), power = S(a.power), run = S(a.running);
    const watts = power && !['unavailable', 'unknown'].includes(power.state) ? Number(power.state) : null;
    const parts = String(cycle?.state || '').split('|');
    const start = parts.length === 2 ? new Date(parts[0]).getTime() : NaN;
    const fresh = Number.isFinite(start) && Date.now() - start < AP_STALE_MS;
    if (fresh || run?.state === 'on') {
      return { kind: 'running', since: fresh ? start : null, watts, entity: fresh ? a.cycle : a.running };
    }
    if (done?.state === 'on') return { kind: 'done', since: new Date(done.last_changed).getTime(), watts, entity: a.done };
    const missing = !cycle && !done && !run;
    return { kind: missing ? 'missing' : 'idle', watts, entity: done ? a.done : a.power };
  }

  _render() {
    const c = this._config, h = this._hass;
    if (!c || !h) return;
    const locale = h.locale || { language: h.language };
    const compact = c.layout === 'compact';
    const items = this._apps.map((a, i) => {
      const s = this._state(a);
      let label, sub = '';
      if (s.kind === 'running') {
        label = 'Running';
        sub = [s.since ? apMinutes(Date.now() - s.since) : '', s.watts != null && s.watts > 0 ? `${Math.round(s.watts)} W` : ''].filter(Boolean).join(' · ');
      } else if (s.kind === 'done') {
        label = 'Done';
        sub = Number.isFinite(s.since) ? window.RusstumShared.timestamp(s.since, locale) : '';
      } else if (s.kind === 'missing') {
        label = 'Not found';
      } else {
        label = 'Idle';
      }
      const aria = `${a.name}: ${label}${sub ? `, ${sub}` : ''}`;
      const clear = s.kind === 'done'
        ? `<button class="clear" data-act="clear" data-i="${i}" aria-label="Clear ${apEsc(a.name)} done"><ha-icon icon="mdi:check"></ha-icon>${compact ? '' : '<span>Clear</span>'}</button>` : '';
      return `<div class="ap ${s.kind}">
          <button class="main" data-act="more" data-e="${apEsc(s.entity || '')}" aria-label="${apEsc(aria)}">
            <span class="ic"><ha-icon icon="${apEsc(a.icon)}"></ha-icon></span>
            <span class="txt"><span class="nm">${apEsc(a.name)}</span>
              <span class="st"><b>${apEsc(label)}</b>${sub ? ` · ${apEsc(sub)}` : ''}</span></span>
          </button>${clear}
        </div>`;
    }).join('');

    const html = `
      <style>
        :host { display: block; min-width: 0; }
        ha-card { padding: ${compact ? '10px' : '16px 16px 8px'}; overflow: hidden; }
        h2 { margin: 0 0 6px; font-size: 1.1em; font-weight: 500; color: var(--primary-text-color); }
        button { font: inherit; color: inherit; background: none; border: 0; padding: 0; cursor: pointer; text-align: left; -webkit-tap-highlight-color: transparent; }
        button:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 2px; border-radius: 10px; }
        .list .ap { display: flex; align-items: center; gap: 8px; padding: 8px 0; border-top: 1px solid var(--divider-color, rgba(127,127,127,.15)); }
        .list .ap:first-child { border-top: 0; }
        .main { flex: 1; min-width: 0; display: flex; align-items: center; gap: 12px; }
        .ic { width: 40px; height: 40px; flex: none; border-radius: 50%; display: grid; place-items: center;
          background: var(--secondary-background-color, rgba(127,127,127,.12)); color: var(--secondary-text-color); }
        .ic ha-icon { --mdc-icon-size: 22px; display: flex; }
        .running .ic { color: var(--primary-color); background: rgba(var(--rgb-primary-color, 3, 169, 244), .14); }
        .running .ic ha-icon { animation: ap-wobble 2.4s ease-in-out infinite; }
        .done .ic { color: var(--success-color, #4caf50); background: rgba(var(--rgb-success-color, 76, 175, 80), .14); }
        .missing { opacity: .5; }
        .txt { min-width: 0; display: grid; }
        .nm { font-weight: 500; color: var(--primary-text-color); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .st { font-size: .85em; color: var(--secondary-text-color); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .running .st b { color: var(--primary-color); }
        .done .st b { color: var(--success-color, #4caf50); }
        .st b { font-weight: 600; }
        .clear { flex: none; display: inline-flex; align-items: center; gap: 4px; height: 32px; padding: 0 12px 0 8px; border-radius: 16px; font-size: .8em;
          font-weight: 600; color: var(--success-color, #4caf50); background: rgba(var(--rgb-success-color, 76, 175, 80), .12); }
        .clear ha-icon { --mdc-icon-size: 16px; display: flex; }
        /* Compact: one row of tiles. */
        .compact { display: grid; grid-template-columns: repeat(auto-fit, minmax(110px, 1fr)); gap: 8px; }
        .compact .ap { position: relative; padding: 8px; border-radius: 14px; background: var(--secondary-background-color, rgba(127,127,127,.08)); }
        .compact .main { flex-direction: column; align-items: flex-start; gap: 6px; }
        .compact .ic { width: 32px; height: 32px; }
        .compact .ic ha-icon { --mdc-icon-size: 18px; }
        .compact .st { white-space: normal; }
        .compact .clear { position: absolute; top: 6px; right: 6px; height: 28px; width: 28px; padding: 0; justify-content: center; }
        @keyframes ap-wobble { 0%, 100% { transform: rotate(0); } 25% { transform: rotate(-6deg); } 75% { transform: rotate(6deg); } }
        @media (prefers-reduced-motion: reduce) { .running .ic ha-icon { animation: none; } }
      </style>
      <ha-card>
        ${c.title && !compact ? `<h2>${apEsc(c.title)}</h2>` : ''}
        <div class="${compact ? 'compact' : 'list'}">${items}</div>
      </ha-card>`;
    if (html === this._lastHtml) return;
    this._lastHtml = html;
    this.shadowRoot.innerHTML = html;
  }

  _onClick(ev) {
    const el = ev.target.closest('[data-act]');
    if (!el || !this._hass) return;
    if (el.dataset.act === 'clear') {
      const a = this._apps[Number(el.dataset.i)];
      if (a) this._hass.callService('input_boolean', 'turn_off', { entity_id: a.done });
    } else if (el.dataset.act === 'more' && el.dataset.e) {
      this.dispatchEvent(new CustomEvent('hass-more-info', { detail: { entityId: el.dataset.e }, bubbles: true, composed: true }));
    }
  }

  getCardSize() { return this._config?.layout === 'compact' ? 2 : 1 + (this._apps?.length || 3); }
  getGridOptions() { return { columns: 12, min_columns: 4, rows: 'auto' }; }

  static async getConfigElement() {
    await window.RusstumEditor.ensureHaForm();
    return document.createElement('appliance-card-editor');
  }

  static getStubConfig() { return { appliances: ['washer', 'dryer', 'dishwasher'] }; }
}

customElements.define('appliance-card', ApplianceCard);

window.customCards = window.customCards || [];
window.customCards.push({
  type: 'appliance-card',
  name: 'Appliance Card',
  description: 'Washer, dryer, dishwasher: running and for how long, done and how long ago (tap Clear), or idle. Compact layout for small displays.',
  preview: true,
});

class ApplianceCardEditor extends window.RusstumEditor {
  _sections() {
    const { f } = window.RusstumEditor;
    return [
      { title: 'General', icon: 'mdi:washing-machine', schema: [
        f.grid(f.text('title', 'Title', 'Optional'), f.select('layout', 'Layout', [{ value: 'list', label: 'List' }, { value: 'compact', label: 'Compact (one row)' }], 'Default: list')),
      ] },
      { title: 'Appliances', icon: 'mdi:format-list-bulleted', list: {
        key: 'appliances', collapsible: true, label: (a, i) => a.name || a.id || `Appliance ${i + 1}`, newItem: () => ({}), addLabel: 'Add appliance',
        schema: [
          f.grid(f.text('name', 'Name'), f.text('id', 'Entity name part', 'e.g. washer → input_text.washer_cycle')),
          f.icon('icon'),
          f.grid(f.entity('cycle', 'Cycle record', '', 'input_text'), f.entity('done', 'Done flag', '', 'input_boolean')),
          f.grid(f.entity('power', 'Power', '', 'sensor'), f.entity('running', 'Running', 'Optional', 'binary_sensor')),
        ],
      } },
    ];
  }

  setConfig(config) {
    const obj = (v) => (Array.isArray(v) ? v.map((e) => (typeof e === 'string' ? { id: e } : e)) : v);
    super.setConfig({ ...config, appliances: obj(config.appliances) });
  }
}

customElements.define('appliance-card-editor', ApplianceCardEditor);
