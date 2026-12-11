/**
 * Backup Card for Home Assistant
 *
 * One row per backup job with its state (ok / running / queued / failed /
 * stale), when it last succeeded (red after 36 h), how long it took, and a
 * "Run now" button. Understands:
 *
 *   • Home Assistant's own backups (backup integration sensors)
 *   • Backrest jobs from the Backup Monitor integration. These are found
 *     automatically; Backrest's internal maintenance plan (job_id "_system_",
 *     entities *_system_*) is always ignored because it always looks stale.
 *   • Jobs Home Assistant can't see yet, shown greyed out as "Not monitored"
 *
 * The same logic drives a problems-only chip for russtum-status-bar
 * (`type: backups`), which shows only while a job is failed or stale.
 *
 * Configuration:
 *   type: custom:backup-card
 *   title: Backups
 *   stale_hours: 36                  # Last success older than this is red (default 36)
 *   jobs:                            # Optional: default = Home Assistant + every Backrest job found
 *     - type: home_assistant         # Uses sensor.backup_* (manager state, last / next automatic)
 *     - type: backrest
 *       name: Immich (moneta)
 *       job: moneta_immich           # → sensor.backrest_moneta_immich_last_result etc.
 *       host: moneta                 # Optional (default: first part of job) → backrest_<host>_healthy / _failed_jobs
 *     - name: Minecraft world (vulcan)
 *       icon: mdi:minecraft
 *       entity: binary_sensor.minecraft_backup_ok   # Optional later: any on/ok/problem entity, or a
 *       last_success: sensor.minecraft_backup_last  # timestamp sensor. Without either: "Not monitored".
 *
 * Backrest entity names can be overridden per job: last_result, last_success,
 * last_duration, stale, run_now, healthy, failed_jobs.
 */

(() => {
  if (window.RusstumBackups) return;

  const NA = ['unavailable', 'unknown', ''];
  const RANK = { failed: 5, stale: 4, offline: 3, running: 2, queued: 1, ok: 0, unmonitored: -1 };

  const ts = (st) => {
    if (!st || NA.includes(st.state)) return null;
    const t = new Date(st.state).getTime();
    return Number.isFinite(t) ? t : null;
  };

  // Every Backrest job the Backup Monitor integration reports, minus the
  // provider-level sensors (job_id "_provider_…", "_count") and the
  // maintenance plan (job_id "_system_").
  function discoverBackrest(hass) {
    const out = [];
    for (const [id, st] of Object.entries(hass.states)) {
      const m = id.match(/^sensor\.backrest_(.+)_last_result$/);
      if (!m || st.attributes?.provider !== 'backrest') continue;
      const jobId = String(st.attributes.job_id || '');
      if (!jobId || jobId.startsWith('_') || /(^|_)system(_|$)/.test(m[1])) continue;
      const host = m[1].split('_')[0];
      out.push({ type: 'backrest', job: m[1], host, name: `${jobId} (${host})` });
    }
    return out.sort((a, b) => a.job.localeCompare(b.job));
  }

  function jobsFor(hass, config) {
    const list = Array.isArray(config?.jobs) && config.jobs.length
      ? config.jobs
      : [{ type: 'home_assistant' }, ...discoverBackrest(hass)];
    return list.filter((j) => j && !(j.type === 'backrest' && /(^|_)system(_|$)/.test(String(j.job || ''))));
  }

  function backrestIds(j) {
    const p = `backrest_${j.job}`;
    const host = j.host || String(j.job).split('_')[0];
    return {
      last_result: j.last_result || `sensor.${p}_last_result`,
      last_success: j.last_success || `sensor.${p}_last_success`,
      last_duration: j.last_duration || `sensor.${p}_last_duration`,
      stale: j.stale || `binary_sensor.${p}_stale`,
      run_now: j.run_now || `button.${p}_run_now`,
      healthy: j.healthy || `binary_sensor.backrest_${host}_healthy`,
      failed_jobs: j.failed_jobs || `sensor.backrest_${host}_failed_jobs`,
      host,
    };
  }

  const HA_IDS = {
    state: 'sensor.backup_manager_state',
    last_success: 'sensor.backup_last_successful_automatic_backup',
    last_attempt: 'sensor.backup_last_attempted_automatic_backup',
    next: 'sensor.backup_next_scheduled_automatic_backup',
  };

  // One job → { name, icon, status, lastSuccess, next, duration, run, entity, notes[], watch[] }
  function evaluate(hass, job, config = {}) {
    const staleMs = (Number(config.stale_hours) || 36) * 3600e3;
    const S = (id) => (id ? hass.states[id] : undefined);
    const now = Date.now();

    if (job.type === 'home_assistant') {
      const ids = { ...HA_IDS, ...(job.entities || {}) };
      const mgr = S(ids.state), ok = ts(S(ids.last_success)), tried = ts(S(ids.last_attempt));
      let status;
      if (!mgr || NA.includes(mgr.state)) status = 'offline';
      else if (mgr.state !== 'idle') status = 'running';
      else if (tried && (!ok || tried > ok + 60e3)) status = 'failed';   // the last attempt didn't succeed
      else if (!ok || now - ok > staleMs) status = 'stale';
      else status = 'ok';
      return {
        name: job.name || 'Home Assistant', icon: job.icon || 'mdi:home-assistant', status,
        stateText: status === 'running' ? String(mgr.state).replace(/_/g, ' ') : '',
        lastSuccess: ok, overdue: !ok || now - ok > staleMs, next: ts(S(ids.next)),
        entity: ids.last_success, watch: Object.values(ids), notes: [],
      };
    }

    if (job.type === 'backrest') {
      const ids = backrestIds(job);
      const res = S(ids.last_result), okT = ts(S(ids.last_success));
      const r = res?.state;
      let status;
      if (!res || NA.includes(r)) status = 'offline';
      else if (r === 'STATUS_SUCCESS') status = 'ok';
      else if (r === 'STATUS_INPROGRESS') status = 'running';
      else if (r === 'STATUS_PENDING') status = 'queued';
      else status = 'failed';
      const stale = S(ids.stale)?.state === 'on';
      if (stale && (status === 'ok' || status === 'offline')) status = 'stale';
      const notes = [];
      if (stale && status !== 'stale') notes.push('stale');
      const failed = Number(S(ids.failed_jobs)?.state);
      if (failed > 0) notes.push(`${failed} failed on ${ids.host}`);
      if (S(ids.healthy)?.state === 'off' && status !== 'running') notes.push(`${ids.host} unhealthy`);
      const dur = Number(S(ids.last_duration)?.state);
      return {
        name: job.name || `${job.job} (${ids.host})`, icon: job.icon || 'mdi:backup-restore', status,
        stateText: status === 'failed' ? String(r).replace(/^STATUS_/, '').toLowerCase().replace(/_/g, ' ') : '',
        lastSuccess: okT, overdue: !okT || now - okT > staleMs,
        duration: Number.isFinite(dur) ? dur : null, stale,
        run: S(ids.run_now) ? ids.run_now : null,
        entity: ids.last_result, watch: Object.values(ids).filter((v) => String(v).includes('.')), notes,
      };
    }

    // Generic / not monitored yet.
    const st = S(job.entity), lastT = ts(S(job.last_success));
    if (!st && !lastT) {
      return { name: job.name || 'Backup', icon: job.icon || 'mdi:backup-restore', status: 'unmonitored',
        entity: null, watch: [], notes: [], lastSuccess: null };
    }
    let status = 'ok';
    if (st) {
      const v = String(st.state).toLowerCase();
      if (NA.includes(v)) status = 'offline';
      else if (st.attributes?.device_class === 'problem') status = v === 'on' ? 'failed' : 'ok';
      else if (['off', 'failed', 'error', 'problem', 'false'].includes(v)) status = 'failed';
      else if (['running', 'in_progress', 'inprogress'].includes(v)) status = 'running';
    }
    if (status === 'ok' && lastT && now - lastT > staleMs) status = 'stale';
    return { name: job.name || 'Backup', icon: job.icon || 'mdi:backup-restore', status,
      lastSuccess: lastT, overdue: lastT ? now - lastT > staleMs : false,
      entity: job.entity || job.last_success, watch: [job.entity, job.last_success].filter(Boolean), notes: [] };
  }

  function summary(hass, config = {}) {
    const rows = jobsFor(hass, config).map((j) => evaluate(hass, j, config));
    // Failed or stale counts, even while a stale job is running (STATUS_INPROGRESS itself is not a problem).
    const problems = rows.filter((r) => r.status === 'failed' || r.status === 'stale' || r.stale);
    return { rows, problems, watch: [...new Set(rows.flatMap((r) => r.watch))] };
  }

  window.RusstumBackups = { jobsFor, evaluate, summary, discoverBackrest, RANK };
})();

const bkEsc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const BK_STATUS = {
  ok: { label: 'OK', icon: 'mdi:check-circle', cls: 'ok' },
  running: { label: 'Running', icon: 'mdi:loading', cls: 'busy' },
  queued: { label: 'Queued', icon: 'mdi:clock-outline', cls: 'busy' },
  failed: { label: 'Failed', icon: 'mdi:alert-circle', cls: 'bad' },
  stale: { label: 'Stale', icon: 'mdi:clock-alert-outline', cls: 'bad' },
  offline: { label: 'No data', icon: 'mdi:help-circle-outline', cls: 'off' },
  unmonitored: { label: 'Not monitored', icon: 'mdi:eye-off-outline', cls: 'off' },
};

function bkDuration(s) {
  if (s == null) return '';
  if (s < 60) return `${s < 10 ? s.toFixed(1) : Math.round(s)} s`;
  const m = Math.round(s / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

class BackupCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this._armed = null;   // job index waiting for a confirming second tap
    this.shadowRoot.addEventListener('click', (ev) => this._onClick(ev));
  }

  setConfig(config) {
    this._config = { stale_hours: 36, ...(config || {}) };
    this._lastHtml = null;
    if (this._hass) this._render();
  }

  set hass(hass) {
    const old = this._hass;
    this._hass = hass;
    if (!this._config) return;
    if (old && this._watch && this._watch.every((id) => old.states[id] === hass.states[id])) return;
    this._render();
  }

  connectedCallback() { this._tick = setInterval(() => this._render(), 30 * 1000); }
  disconnectedCallback() { clearInterval(this._tick); clearTimeout(this._armT); }

  _render() {
    const c = this._config, h = this._hass;
    if (!c || !h) return;
    const { rows, problems, watch } = window.RusstumBackups.summary(h, c);
    this._rows = rows;
    // Re-render on these, plus any new Backrest job appearing.
    this._watch = [...watch, ...Object.keys(h.states).filter((id) => id.startsWith('sensor.backrest_') && id.endsWith('_last_result'))];
    const locale = h.locale || { language: h.language };
    const rel = (t) => window.RusstumShared.timestamp(t, locale);

    const body = rows.map((r, i) => {
      const s = BK_STATUS[r.status] || BK_STATUS.offline;
      const meta = [];
      if (r.status === 'unmonitored') meta.push('No Home Assistant entity yet');
      else {
        meta.push(r.lastSuccess ? `<span class="${r.overdue ? 'late' : ''}">Last success ${bkEsc(rel(r.lastSuccess).replace(/^./, (x) => x.toLowerCase()))}</span>`
          : '<span class="late">Never succeeded</span>');
        if (r.duration != null && r.status !== 'running') meta.push(bkEsc(`took ${bkDuration(r.duration)}`));
        if (r.next) meta.push(bkEsc(`next ${rel(r.next).replace(/^./, (x) => x.toLowerCase())}`));
      }
      const notes = (r.notes || []).map((n) => `<span class="note">${bkEsc(n)}</span>`).join('');
      const armed = this._armed === i;
      const run = r.run ? `<button class="runbtn ${armed ? 'armed' : ''}" data-act="run" data-i="${i}" ${r.status === 'running' ? 'disabled' : ''}
          aria-label="${armed ? `Confirm: run ${bkEsc(r.name)} now` : `Run ${bkEsc(r.name)} now`}">
          <ha-icon icon="${armed ? 'mdi:check' : 'mdi:play'}"></ha-icon><span>${armed ? 'Confirm' : 'Run now'}</span></button>` : '';
      return `<div class="row ${s.cls} ${r.status}">
          <button class="main" data-act="more" data-e="${bkEsc(r.entity || '')}" ${r.entity ? '' : 'disabled'} aria-label="${bkEsc(`${r.name}: ${s.label}`)}">
            <span class="ic"><ha-icon icon="${bkEsc(r.icon)}"></ha-icon></span>
            <span class="txt">
              <span class="name">${bkEsc(r.name)}${notes}</span>
              <span class="meta">${meta.join(' · ')}</span>
            </span>
            <span class="pill ${s.cls}"><ha-icon class="${r.status === 'running' ? 'spin' : ''}" icon="${s.icon}"></ha-icon>${bkEsc(r.stateText ? `${s.label}: ${r.stateText}` : s.label)}</span>
          </button>
          ${run}
        </div>`;
    }).join('');

    const html = `
      <style>
        :host { display: block; min-width: 0; }
        ha-card { padding: 16px 16px 10px; overflow: hidden; }
        .head { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; }
        .head h2 { flex: 1; margin: 0; font-size: 1.1em; font-weight: 500; color: var(--primary-text-color); }
        .sum { font-size: .8em; font-weight: 600; padding: 3px 10px; border-radius: 999px; }
        .sum.ok { color: var(--success-color, #4caf50); background: rgba(var(--rgb-success-color, 76, 175, 80), .14); }
        .sum.bad { color: var(--error-color, #f44336); background: rgba(var(--rgb-error-color, 244, 67, 54), .14); }
        button { font: inherit; color: inherit; background: none; border: 0; padding: 0; cursor: pointer; text-align: left; -webkit-tap-highlight-color: transparent; }
        button:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 2px; border-radius: 8px; }
        button:disabled { cursor: default; }
        .row { display: flex; align-items: center; gap: 8px; padding: 8px 0; border-top: 1px solid var(--divider-color, rgba(127,127,127,.15)); }
        .head + .row { border-top: 0; }
        .main { flex: 1; min-width: 0; display: flex; align-items: center; gap: 12px; }
        .ic { width: 36px; height: 36px; flex: none; border-radius: 50%; display: grid; place-items: center;
          background: var(--secondary-background-color, rgba(127,127,127,.12)); color: var(--secondary-text-color); }
        .ic ha-icon { --mdc-icon-size: 20px; display: flex; }
        .row.bad .ic { color: var(--error-color, #f44336); background: rgba(var(--rgb-error-color, 244, 67, 54), .12); }
        .row.ok .ic { color: var(--success-color, #4caf50); }
        .row.busy .ic { color: var(--primary-color); }
        .txt { flex: 1; min-width: 0; display: grid; gap: 2px; }
        .name { font-weight: 500; color: var(--primary-text-color); display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
        .note { font-size: .72em; font-weight: 600; padding: 1px 7px; border-radius: 999px; color: var(--warning-color, #ff9800);
          background: rgba(var(--rgb-warning-color, 255, 152, 0), .14); }
        .meta { font-size: .8em; color: var(--secondary-text-color); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .late { color: var(--error-color, #f44336); font-weight: 500; }
        .pill { flex: none; display: inline-flex; align-items: center; gap: 4px; font-size: .78em; font-weight: 600; padding: 3px 9px 3px 6px; border-radius: 999px; }
        .pill ha-icon { --mdc-icon-size: 15px; display: flex; }
        .pill.ok { color: var(--success-color, #4caf50); background: rgba(var(--rgb-success-color, 76, 175, 80), .14); }
        .pill.busy { color: var(--primary-color); background: rgba(var(--rgb-primary-color, 3, 169, 244), .14); }
        .pill.bad { color: var(--error-color, #f44336); background: rgba(var(--rgb-error-color, 244, 67, 54), .14); }
        .pill.off { color: var(--secondary-text-color); background: var(--secondary-background-color, rgba(127,127,127,.12)); }
        .row.unmonitored .main { opacity: .55; }
        .spin { animation: bk-spin 1s linear infinite; }
        @keyframes bk-spin { to { transform: rotate(360deg); } }
        .runbtn { flex: none; display: inline-flex; align-items: center; gap: 4px; height: 32px; padding: 0 12px 0 8px; border-radius: 16px;
          font-size: .8em; font-weight: 600; color: var(--primary-color); background: rgba(var(--rgb-primary-color, 3, 169, 244), .1); }
        .runbtn ha-icon { --mdc-icon-size: 16px; display: flex; }
        .runbtn.armed { color: #fff; background: var(--primary-color); }
        .runbtn:disabled { opacity: .4; }
        @media (max-width: 420px) { .runbtn span { display: none; } .runbtn { padding: 0 8px; } }
        @media (prefers-reduced-motion: reduce) { .spin { animation: none; } }
      </style>
      <ha-card>
        <div class="head">
          <h2>${bkEsc(c.title || 'Backups')}</h2>
          <span class="sum ${problems.length ? 'bad' : 'ok'}">${problems.length ? `${problems.length} need${problems.length === 1 ? 's' : ''} attention` : 'All good'}</span>
        </div>
        ${body || '<div class="meta">No backup jobs found</div>'}
      </ha-card>`;
    if (html === this._lastHtml) return;
    this._lastHtml = html;
    this.shadowRoot.innerHTML = html;
  }

  _onClick(ev) {
    const el = ev.target.closest('[data-act]');
    if (!el || el.disabled || !this._hass) return;
    if (el.dataset.act === 'more' && el.dataset.e) {
      this.dispatchEvent(new CustomEvent('hass-more-info', { detail: { entityId: el.dataset.e }, bubbles: true, composed: true }));
      return;
    }
    if (el.dataset.act === 'run') {
      const i = Number(el.dataset.i), r = this._rows?.[i];
      if (!r?.run) return;
      clearTimeout(this._armT);
      if (this._armed === i) {
        this._armed = null;
        this._hass.callService('button', 'press', { entity_id: r.run });
      } else {
        // First tap arms the button; a second tap within 4 s runs the job.
        this._armed = i;
        this._armT = setTimeout(() => { this._armed = null; this._lastHtml = null; this._render(); }, 4000);
      }
      this._lastHtml = null;
      this._render();
    }
  }

  getCardSize() { return 1 + (this._rows?.length || 3); }
  getGridOptions() { return { columns: 12, min_columns: 6, rows: 'auto' }; }

  static async getConfigElement() {
    await window.RusstumEditor.ensureHaForm();
    return document.createElement('backup-card-editor');
  }

  static getStubConfig() { return { title: 'Backups' }; }
}

customElements.define('backup-card', BackupCard);

window.customCards = window.customCards || [];
window.customCards.push({
  type: 'backup-card',
  name: 'Backup Card',
  description: 'Every backup job at a glance: Home Assistant and Backrest (Backup Monitor), last success, run now.',
  preview: true,
});

class BackupCardEditor extends window.RusstumEditor {
  _sections() {
    const { f } = window.RusstumEditor;
    return [
      { title: 'General', icon: 'mdi:backup-restore', schema: [
        f.grid(f.text('title', 'Title', 'Default: Backups'), f.number('stale_hours', 'Overdue after', { min: 1, max: 720, unit: 'h', helper: 'Default: 36' })),
      ] },
      { title: 'Jobs', icon: 'mdi:format-list-bulleted', list: {
        key: 'jobs', collapsible: true,
        label: (j, i) => j.name || (j.type === 'home_assistant' ? 'Home Assistant' : j.job) || `Job ${i + 1}`,
        newItem: () => ({ type: 'backrest' }),
        addLabel: 'Add job (leave the list empty to find jobs automatically)',
        schema: [
          f.grid(f.select('type', 'Type', [
            { value: 'backrest', label: 'Backrest (Backup Monitor)' },
            { value: 'home_assistant', label: 'Home Assistant backups' },
            { value: 'other', label: 'Other / not monitored yet' },
          ]), f.text('name', 'Name')),
          f.grid(f.text('job', 'Backrest job', 'e.g. moneta_immich (from sensor.backrest_moneta_immich_last_result)'), f.icon('icon')),
          f.grid(f.entity('entity', 'Status entity', 'Other jobs: on / ok / problem'), f.entity('last_success', 'Last success', 'Other jobs: timestamp sensor', 'sensor')),
        ],
      } },
    ];
  }
}

customElements.define('backup-card-editor', BackupCardEditor);
