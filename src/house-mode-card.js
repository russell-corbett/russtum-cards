/**
 * House Mode Card for Home Assistant
 *
 * A segmented control for a "house mode" input_select (Regular / Guest /
 * Party…), and under it every entity carrying a label (e.g. automation_state)
 * with its on/off state, grouped by other labels. So it's obvious what guest
 * or party mode has switched off. The card turns amber whenever the mode
 * isn't the normal one.
 *
 * Labels come from Home Assistant's entity registry, which the frontend
 * already has (no template subscription, works for non-admin users).
 *
 * Configuration:
 *   type: custom:house-mode-card
 *   entity: input_select.house_mode          # The mode selector
 *   normal: Regular Operations               # Optional: the "everything normal" option (default: the first option)
 *   label: automation_state                  # Optional: list entities with this label (label id or name)
 *   groups: [motion_lighting, dynamic_lighting]   # Optional: group them by these labels; the rest go under "Other"
 *   show_entities: true                      # Optional (default true)
 */

const hmEsc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const HM_NA = ['unavailable', 'unknown'];
const hmPretty = (id) => String(id).replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

class HouseModeCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this._labels = null;   // label_id → name, from the label registry
    this.shadowRoot.addEventListener('click', (ev) => this._onClick(ev));
  }

  setConfig(config) {
    if (!config?.entity) throw new Error('Set entity (an input_select)');
    this._config = { show_entities: true, groups: [], ...config };
    this._lastHtml = null;
    if (this._hass) this._render();
  }

  set hass(hass) {
    const old = this._hass;
    this._hass = hass;
    if (!this._config) return;
    if (!this._labels && !this._labelsAsked) this._loadLabels();
    const ids = [this._config.entity, ...(this._members || [])];
    if (old && old.entities === hass.entities && ids.every((id) => old.states[id] === hass.states[id])) return;
    this._render();
  }

  async _loadLabels() {
    this._labelsAsked = true;
    try {
      const list = await this._hass.callWS({ type: 'config/label_registry/list' });
      this._labels = Object.fromEntries((list || []).map((l) => [l.label_id, l.name]));
    } catch (e) {
      this._labels = {};   // not allowed / older HA: fall back to prettified ids
    }
    this._lastHtml = null;
    this._render();
  }

  // Accept a label id or its name.
  _labelId(v) {
    if (!v) return null;
    if (this._labels) {
      if (this._labels[v]) return v;
      const hit = Object.entries(this._labels).find(([, n]) => n.toLowerCase() === String(v).toLowerCase());
      if (hit) return hit[0];
    }
    return String(v).toLowerCase().replace(/\s+/g, '_');
  }

  _labelName(id) { return this._labels?.[id] || hmPretty(id); }

  _render() {
    const c = this._config, h = this._hass;
    if (!c || !h) return;
    const st = h.states[c.entity];
    const options = Array.isArray(st?.attributes?.options) ? st.attributes.options : [];
    const normal = c.normal || options[0];
    const na = !st || HM_NA.includes(st.state);
    const unusual = !na && normal && st.state !== normal;

    // Entities with the label, grouped.
    let groupsHtml = '';
    this._members = [];
    if (c.label && c.show_entities !== false) {
      const label = this._labelId(c.label);
      const groupIds = (Array.isArray(c.groups) ? c.groups : [c.groups]).filter(Boolean).map((g) => this._labelId(g));
      const ents = Object.values(h.entities || {}).filter((e) => Array.isArray(e.labels) && e.labels.includes(label));
      this._members = ents.map((e) => e.entity_id);
      const buckets = new Map([...groupIds.map((g) => [g, []]), ['__other', []]]);
      for (const e of ents) {
        const g = groupIds.find((id) => e.labels.includes(id)) || '__other';
        buckets.get(g).push(e.entity_id);
      }
      groupsHtml = [...buckets.entries()].filter(([, ids]) => ids.length).map(([g, ids]) => {
        const rows = ids.map((id) => {
          const s = h.states[id];
          const name = s?.attributes?.friendly_name || id;
          const on = s?.state === 'on';
          const off = s && !on && !HM_NA.includes(s.state);
          const cls = !s || HM_NA.includes(s.state) ? 'na' : on ? 'on' : 'off';
          const domain = id.split('.')[0];
          const word = !s ? 'Missing' : HM_NA.includes(s.state) ? 'Unavailable' : domain === 'automation' ? (on ? 'Enabled' : 'Disabled') : (on ? 'On' : off ? 'Off' : s.state);
          return `<button class="ent ${cls}" data-act="more" data-e="${hmEsc(id)}" aria-label="${hmEsc(`${name}: ${word}`)}">
              <span class="en">${hmEsc(name)}</span><span class="es">${hmEsc(word)}</span></button>`;
        }).join('');
        const offCount = ids.filter((id) => h.states[id]?.state === 'off').length;
        return `<div class="grp"><div class="gh"><span>${hmEsc(g === '__other' ? 'Other' : this._labelName(g))}</span>
            ${offCount ? `<span class="gc">${offCount} off</span>` : ''}</div>${rows}</div>`;
      }).join('');
      if (!ents.length) groupsHtml = `<div class="empty">No entities with the ${hmEsc(this._labelName(label))} label</div>`;
    }

    const segs = options.map((o) => `<button class="seg ${st?.state === o ? 'sel' : ''} ${o === normal ? 'normal' : ''}" role="radio"
        aria-checked="${st?.state === o}" data-act="opt" data-o="${hmEsc(o)}" ${na ? 'disabled' : ''}>${hmEsc(o)}</button>`).join('');

    const html = `
      <style>
        :host { display: block; min-width: 0; }
        ha-card { padding: 16px; overflow: hidden; transition: box-shadow .2s; }
        ha-card.unusual { box-shadow: inset 0 0 0 2px var(--warning-color, #ff9800), var(--ha-card-box-shadow, none); }
        button { font: inherit; color: inherit; background: none; border: 0; padding: 0; cursor: pointer; text-align: left; -webkit-tap-highlight-color: transparent; }
        button:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 2px; border-radius: 8px; }
        button:disabled { cursor: default; }
        .head { display: flex; align-items: center; gap: 10px; margin-bottom: 12px; }
        .head ha-icon { --mdc-icon-size: 22px; display: flex; color: var(--secondary-text-color); }
        .unusual .head ha-icon { color: var(--warning-color, #ff9800); }
        .head h2 { flex: 1; margin: 0; font-size: 1.1em; font-weight: 500; color: var(--primary-text-color); }
        .badge { font-size: .78em; font-weight: 600; padding: 3px 10px; border-radius: 999px; white-space: nowrap; }
        .badge.ok { color: var(--success-color, #4caf50); background: rgba(var(--rgb-success-color, 76, 175, 80), .14); }
        .badge.warn { color: var(--warning-color, #ff9800); background: rgba(var(--rgb-warning-color, 255, 152, 0), .16); }
        .segs { display: flex; flex-wrap: wrap; gap: 4px; padding: 4px; border-radius: 16px; background: var(--secondary-background-color, rgba(127,127,127,.12)); }
        .seg { flex: 1 1 auto; min-height: 40px; padding: 6px 12px; border-radius: 12px; text-align: center; font-size: .85em; font-weight: 500; color: var(--primary-text-color); }
        .seg:hover { background: rgba(127,127,127,.1); }
        .seg.sel { background: var(--card-background-color, #fff); box-shadow: 0 1px 4px rgba(0,0,0,.18); color: var(--primary-color); }
        .unusual .seg.sel { color: var(--warning-color, #ff9800); }
        .groups { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px 16px; margin-top: 14px; }
        .gh { display: flex; justify-content: space-between; font-size: .75em; font-weight: 600; letter-spacing: .04em; text-transform: uppercase;
          color: var(--secondary-text-color); margin-bottom: 4px; }
        .gc { color: var(--warning-color, #ff9800); }
        .ent { display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%; padding: 6px 0; font-size: .88em;
          border-top: 1px solid var(--divider-color, rgba(127,127,127,.12)); }
        .en { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--primary-text-color); }
        .es { flex: none; font-size: .85em; font-weight: 600; padding: 2px 8px; border-radius: 999px; }
        .ent.on .es { color: var(--success-color, #4caf50); background: rgba(var(--rgb-success-color, 76, 175, 80), .12); }
        .ent.off .es { color: var(--warning-color, #ff9800); background: rgba(var(--rgb-warning-color, 255, 152, 0), .14); }
        .ent.off .en { color: var(--secondary-text-color); }
        .ent.na { opacity: .55; }
        .ent.na .es { color: var(--secondary-text-color); }
        .empty { font-size: .85em; color: var(--secondary-text-color); margin-top: 12px; }
      </style>
      <ha-card class="${unusual ? 'unusual' : ''}">
        <div class="head">
          <ha-icon icon="${hmEsc(c.icon || st?.attributes?.icon || 'mdi:home-switch')}"></ha-icon>
          <h2>${hmEsc(c.title || st?.attributes?.friendly_name || 'House mode')}</h2>
          ${na ? '<span class="badge warn">Unavailable</span>' : unusual ? '<span class="badge warn">Not normal</span>' : '<span class="badge ok">Normal</span>'}
        </div>
        <div class="segs" role="radiogroup" aria-label="${hmEsc(c.title || 'House mode')}">${segs || '<span class="empty">No options</span>'}</div>
        ${groupsHtml ? `<div class="groups">${groupsHtml}</div>` : ''}
      </ha-card>`;
    if (html === this._lastHtml) return;
    this._lastHtml = html;
    this.shadowRoot.innerHTML = html;
  }

  _onClick(ev) {
    const el = ev.target.closest('[data-act]');
    if (!el || el.disabled || !this._hass) return;
    if (el.dataset.act === 'opt' && this._hass.states[this._config.entity]?.state !== el.dataset.o) {
      this._hass.callService('input_select', 'select_option', { entity_id: this._config.entity, option: el.dataset.o });
    } else if (el.dataset.act === 'more') {
      this.dispatchEvent(new CustomEvent('hass-more-info', { detail: { entityId: el.dataset.e }, bubbles: true, composed: true }));
    }
  }

  getCardSize() { return 3 + Math.ceil((this._members?.length || 0) / 2); }
  getGridOptions() { return { columns: 12, min_columns: 6, rows: 'auto' }; }

  static async getConfigElement() {
    await window.RusstumEditor.ensureHaForm();
    return document.createElement('house-mode-card-editor');
  }

  static getStubConfig(hass) {
    const sel = Object.keys(hass?.states || {}).find((id) => id.startsWith('input_select.'));
    return { entity: sel || 'input_select.house_mode' };
  }
}

customElements.define('house-mode-card', HouseModeCard);

window.customCards = window.customCards || [];
window.customCards.push({
  type: 'house-mode-card',
  name: 'House Mode Card',
  description: 'Segmented control for a house-mode input_select, plus every labelled automation/switch it affects, grouped by label.',
  preview: true,
});

class HouseModeCardEditor extends window.RusstumEditor {
  _sections() {
    const { f } = window.RusstumEditor;
    return [
      { title: 'House mode', icon: 'mdi:home-switch', schema: [
        f.grid(f.entity('entity', 'Mode selector', '', 'input_select'), f.text('title', 'Title', 'Default: its name')),
        f.text('normal', 'Normal option', 'Default: the first option. Any other turns the card amber'),
        f.grid({ name: 'label', label: 'Show entities with label', selector: { label: {} } },
          { name: 'groups', label: 'Group by labels', selector: { label: { multiple: true } } }),
        f.toggle('show_entities', 'Show the labelled entities', 'Default: on'),
      ] },
    ];
  }
}

customElements.define('house-mode-card-editor', HouseModeCardEditor);
