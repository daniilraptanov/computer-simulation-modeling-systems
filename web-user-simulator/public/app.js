(() => {
  'use strict';

  const MAX_LOG_LINES = 500;
  const DEFAULT_UA =
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

  const dom = {
    sseIndicator: document.getElementById('sse-indicator'),
    progressIndicator: document.getElementById('progress-indicator'),
    uptimeIndicator: document.getElementById('uptime-indicator'),
    statusBadge: document.getElementById('status-badge'),

    presetSelect: document.getElementById('preset-select'),
    btnLoadPreset: document.getElementById('btn-load-preset'),
    routesContainer: document.getElementById('routes-container'),
    btnAddRoute: document.getElementById('btn-add-route'),

    optLoops: document.getElementById('opt-loops'),
    optJitter: document.getElementById('opt-jitter'),
    optTimeout: document.getElementById('opt-timeout'),
    optFollowLinks: document.getElementById('opt-follow-links'),
    optMaxDepth: document.getElementById('opt-max-depth'),
    optUserAgent: document.getElementById('opt-user-agent'),

    errorBanner: document.getElementById('error-banner'),
    btnStart: document.getElementById('btn-start'),
    btnStop: document.getElementById('btn-stop'),
    btnClear: document.getElementById('btn-clear'),
    btnExport: document.getElementById('btn-export'),

    livePhase: document.getElementById('live-phase'),
    liveLoop: document.getElementById('live-loop'),
    liveStep: document.getElementById('live-step'),
    liveUrl: document.getElementById('live-url'),
    liveCountdown: document.getElementById('live-countdown'),
    asciiProgress: document.getElementById('ascii-progress'),
    progressFill: document.getElementById('progress-fill'),

    statRequests: document.getElementById('stat-requests'),
    statSuccess: document.getElementById('stat-success'),
    statErrors: document.getElementById('stat-errors'),
    statAvgMs: document.getElementById('stat-avg-ms'),
    statBytesKb: document.getElementById('stat-bytes-kb'),
    statDwellSec: document.getElementById('stat-dwell-sec'),

    eventConsole: document.getElementById('event-console'),
    logCount: document.getElementById('log-count'),
    visitsTbody: document.getElementById('visits-tbody'),
    visitsCount: document.getElementById('visits-count'),
  };

  const state = {
    presets: [],
    running: false,
    snapshot: null,
    visits: [],
    stats: createEmptyStats(),
    current: createEmptyCurrent(),
    logLines: 0,
    routesEditedByUser: false,
    startedAtMs: Date.now(),
    serverStartedAtMs: null,
    eventSource: null,
  };

  function createEmptyStats() {
    return {
      totalRequests: 0,
      successCount: 0,
      errorCount: 0,
      avgResponseMs: 0,
      totalBytes: 0,
      totalDwellMs: 0,
    };
  }

  function createEmptyCurrent() {
    return {
      loop: 0,
      totalLoops: 0,
      step: 0,
      totalSteps: 0,
      url: '',
      phase: 'IDLE',
      dwellDurationMs: 0,
      dwellEndAtMs: 0,
      completedUnits: 0,
      totalUnits: 0,
    };
  }

  function formatClock(ts) {
    const d = ts ? new Date(ts) : new Date();
    if (Number.isNaN(d.getTime())) {
      return '--:--:--';
    }
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    const ss = String(d.getSeconds()).padStart(2, '0');
    return `${hh}:${mm}:${ss}`;
  }

  function formatDurationHms(totalSec) {
    const s = Math.max(0, Math.floor(totalSec));
    const hh = String(Math.floor(s / 3600)).padStart(2, '0');
    const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
    const ss = String(s % 60).padStart(2, '0');
    return `${hh}:${mm}:${ss}`;
  }

  function formatKb(bytes) {
    const num = Number(bytes) || 0;
    return (num / 1024).toFixed(1);
  }

  function formatSecFromMs(ms) {
    const num = Number(ms) || 0;
    return (num / 1000).toFixed(1);
  }

  function renderAsciiBar(percent) {
    const clamped = Math.max(0, Math.min(100, Math.round(percent)));
    const width = 30;
    const filled = Math.round((clamped / 100) * width);
    const bar = '#'.repeat(filled) + '-'.repeat(width - filled);
    return `[${bar}] ${clamped}%`;
  }

  function showError(message) {
    if (!message) {
      dom.errorBanner.textContent = '';
      dom.errorBanner.classList.add('hidden');
      return;
    }
    dom.errorBanner.textContent = `ERR> ${message}`;
    dom.errorBanner.classList.remove('hidden');
  }

  function appendLog(text, level = 'info', timestamp = null) {
    const line = document.createElement('div');
    line.className = `log-line log-${level}`;

    const tsSpan = document.createElement('span');
    tsSpan.className = 'log-ts';
    tsSpan.textContent = `[${formatClock(timestamp)}] `;

    const msgSpan = document.createElement('span');
    msgSpan.textContent = text;

    line.appendChild(tsSpan);
    line.appendChild(msgSpan);
    dom.eventConsole.appendChild(line);

    state.logLines += 1;
    while (dom.eventConsole.childNodes.length > MAX_LOG_LINES) {
      dom.eventConsole.removeChild(dom.eventConsole.firstChild);
    }

    dom.logCount.textContent = `${state.logLines} записів`;
    dom.eventConsole.scrollTop = dom.eventConsole.scrollHeight;
  }

  function clearConsole() {
    dom.eventConsole.textContent = '';
    state.logLines = 0;
    dom.logCount.textContent = '0 записів';
  }

  // --- Route Builder ---

  function reindexRouteRows() {
    const rows = dom.routesContainer.querySelectorAll('.route-row');
    rows.forEach((row, index) => {
      const idxEl = row.querySelector('.route-idx');
      if (idxEl) {
        idxEl.textContent = String(index + 1);
      }
      const rmBtn = row.querySelector('.btn-remove-route');
      if (rmBtn) {
        rmBtn.disabled = rows.length <= 1 || state.running;
      }
    });
  }

  function createRouteRow(url = '', dwellSec = 3) {
    const row = document.createElement('div');
    row.className = 'route-row';

    const idx = document.createElement('span');
    idx.className = 'route-idx';
    idx.textContent = '1';

    const urlInput = document.createElement('input');
    urlInput.type = 'url';
    urlInput.className = 'input route-url';
    urlInput.placeholder = 'https://example.com';
    urlInput.value = url;
    urlInput.spellcheck = false;
    urlInput.disabled = state.running;
    urlInput.addEventListener('input', () => {
      state.routesEditedByUser = true;
    });

    const dwellInput = document.createElement('input');
    dwellInput.type = 'number';
    dwellInput.className = 'input route-dwell';
    dwellInput.min = '0';
    dwellInput.max = '600';
    dwellInput.step = '0.5';
    dwellInput.value = String(dwellSec);
    dwellInput.disabled = state.running;
    dwellInput.addEventListener('input', () => {
      state.routesEditedByUser = true;
    });

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'btn btn-danger btn-icon btn-remove-route';
    removeBtn.textContent = '[X]';
    removeBtn.title = 'Видалити URL';
    removeBtn.addEventListener('click', () => {
      if (dom.routesContainer.children.length > 1) {
        row.remove();
        state.routesEditedByUser = true;
        reindexRouteRows();
      }
    });

    row.appendChild(idx);
    row.appendChild(urlInput);
    row.appendChild(dwellInput);
    row.appendChild(removeBtn);

    return row;
  }

  function setRoutesInForm(routes) {
    dom.routesContainer.textContent = '';
    const list = Array.isArray(routes) && routes.length > 0
      ? routes
      : [{ url: 'https://example.com', dwellSec: 3 }];

    list.forEach((item) => {
      const url = typeof item === 'string' ? item : (item.url || '');
      const dwell =
        item && item.dwellSec !== undefined
          ? item.dwellSec
          : item && item.dwellMs !== undefined
            ? Number(item.dwellMs) / 1000
            : 3;
      dom.routesContainer.appendChild(createRouteRow(url, dwell));
    });
    reindexRouteRows();
  }

  function collectPlanFromForm() {
    const rows = dom.routesContainer.querySelectorAll('.route-row');
    const routes = [];
    rows.forEach((row) => {
      const url = row.querySelector('.route-url').value.trim();
      const dwellRaw = row.querySelector('.route-dwell').value;
      const dwellSec = dwellRaw === '' ? 0 : Number(dwellRaw);
      if (url.length > 0) {
        routes.push({ url, dwellSec });
      }
    });

    const loops = Number(dom.optLoops.value) || 1;
    const jitterPct = Number(dom.optJitter.value);
    const timeoutSec = Number(dom.optTimeout.value) || 10;
    const followLinks = Boolean(dom.optFollowLinks.checked);
    const maxFollowDepth = Number(dom.optMaxDepth.value) || 1;
    const userAgent = dom.optUserAgent.value.trim() || DEFAULT_UA;

    return {
      routes,
      loops,
      jitterPct: Number.isFinite(jitterPct) ? jitterPct : 15,
      timeoutSec,
      followLinks,
      maxFollowDepth: Number.isInteger(maxFollowDepth) ? maxFollowDepth : 1,
      userAgent,
    };
  }

  function applyPreset(preset) {
    if (!preset) {
      return;
    }
    const plan = preset.plan && typeof preset.plan === 'object' ? preset.plan : preset;
    setRoutesInForm(plan.routes);
    if (plan.loops !== undefined) {
      dom.optLoops.value = String(plan.loops);
    }
    if (plan.jitterPct !== undefined) {
      dom.optJitter.value = String(plan.jitterPct);
    }
    if (plan.timeoutSec !== undefined) {
      dom.optTimeout.value = String(plan.timeoutSec);
    } else if (plan.timeoutMs !== undefined) {
      dom.optTimeout.value = String(Math.max(0.5, plan.timeoutMs / 1000));
    }
    if (plan.followLinks !== undefined) {
      dom.optFollowLinks.checked = Boolean(plan.followLinks);
    }
    if (plan.maxFollowDepth !== undefined) {
      dom.optMaxDepth.value = String(plan.maxFollowDepth);
    } else if (plan.maxDepth !== undefined) {
      dom.optMaxDepth.value = String(plan.maxDepth);
    }
    if (plan.userAgent) {
      dom.optUserAgent.value = plan.userAgent;
    }
    syncDepthInputState();
    showError('');
  }

  function syncDepthInputState() {
    dom.optMaxDepth.disabled = state.running || !dom.optFollowLinks.checked;
  }

  // --- Rendering ---

  function syncRunningControls() {
    const busy = state.running;

    dom.statusBadge.textContent = busy ? 'RUNNING' : 'IDLE';
    dom.statusBadge.className = `status-badge ${busy ? 'status-running' : 'status-idle'}`;

    dom.btnStart.disabled = busy;
    dom.btnStop.disabled = !busy;
    dom.btnClear.disabled = busy;
    dom.btnAddRoute.disabled = busy;
    dom.btnLoadPreset.disabled = busy;
    dom.presetSelect.disabled = busy;

    dom.optLoops.disabled = busy;
    dom.optJitter.disabled = busy;
    dom.optTimeout.disabled = busy;
    dom.optFollowLinks.disabled = busy;
    dom.optUserAgent.disabled = busy;
    syncDepthInputState();

    const routeInputs = dom.routesContainer.querySelectorAll('input');
    routeInputs.forEach((el) => {
      el.disabled = busy;
    });
    reindexRouteRows();
  }

  function renderStats() {
    const s = state.stats;
    const totalRequests = Number(s.totalRequests ?? s.requests ?? 0);
    const successCount = Number(s.successCount ?? s.successful ?? s.succeeded ?? 0);
    const errorCount = Number(s.errorCount ?? s.errors ?? s.failed ?? 0);
    const avgResponseMs = Number(s.avgResponseMs ?? s.avgLatencyMs ?? 0);
    const totalBytes = Number(s.totalBytes ?? s.bytesDownloaded ?? 0);
    const totalDwellMs = Number(s.totalDwellMs ?? 0);

    dom.statRequests.textContent = String(totalRequests);
    dom.statSuccess.textContent = String(successCount);
    dom.statErrors.textContent = String(errorCount);
    dom.statAvgMs.textContent = String(Math.round(avgResponseMs));
    dom.statBytesKb.textContent = formatKb(totalBytes);
    dom.statDwellSec.textContent = formatSecFromMs(totalDwellMs);
  }

  function computeOverallProgressPct() {
    const c = state.current;
    const totalLoops = Number(c.totalLoops) || 0;
    const totalSteps = Number(c.totalSteps) || 0;
    const totalUnits = totalLoops * totalSteps;

    if (totalUnits <= 0) {
      return state.running ? 0 : (state.visits.length > 0 ? 100 : 0);
    }

    const loopIdx = Math.max(0, (Number(c.loop) || 1) - 1);
    const stepIdx = Math.max(0, (Number(c.step) || 1) - 1);
    let done = loopIdx * totalSteps + stepIdx;

    if (c.phase === 'DWELLING' && c.dwellDurationMs > 0 && c.dwellEndAtMs > 0) {
      const remaining = Math.max(0, c.dwellEndAtMs - Date.now());
      const frac = 1 - Math.min(1, remaining / c.dwellDurationMs);
      done += 0.25 + frac * 0.75;
    } else if (c.phase === 'FETCHING') {
      done += 0.15;
    } else if (!state.running && state.visits.length > 0) {
      return 100;
    }

    return Math.max(0, Math.min(100, (done / totalUnits) * 100));
  }

  function renderLiveBar() {
    const c = state.current;
    const phase = (c.phase || (state.running ? 'RUNNING' : 'IDLE')).toUpperCase();

    dom.livePhase.textContent = phase;
    dom.livePhase.className = 'phase-tag';
    if (phase === 'FETCHING') {
      dom.livePhase.classList.add('phase-fetching');
    } else if (phase === 'DWELLING') {
      dom.livePhase.classList.add('phase-dwelling');
    }

    dom.liveLoop.textContent = `${c.loop || 0}/${c.totalLoops || 0}`;
    dom.liveStep.textContent = `${c.step || 0}/${c.totalSteps || 0}`;
    dom.liveUrl.textContent = c.url || '—';
    dom.liveUrl.title = c.url || '';

    dom.progressIndicator.textContent = `КРОК: ${c.step || 0}/${c.totalSteps || 0}`;

    if (phase === 'DWELLING' && c.dwellEndAtMs > 0) {
      const remMs = Math.max(0, c.dwellEndAtMs - Date.now());
      dom.liveCountdown.textContent = `${(remMs / 1000).toFixed(1)} с`;
    } else if (phase === 'FETCHING') {
      dom.liveCountdown.textContent = 'завантаження...';
    } else {
      dom.liveCountdown.textContent = '—';
    }

    const pct = computeOverallProgressPct();
    dom.asciiProgress.textContent = renderAsciiBar(pct);
    dom.progressFill.style.width = `${Math.round(pct)}%`;
  }

  function renderVisitsTable() {
    dom.visitsCount.textContent = `${state.visits.length} сторінок`;
    dom.visitsTbody.textContent = '';

    if (state.visits.length === 0) {
      const tr = document.createElement('tr');
      tr.className = 'empty-row';
      const td = document.createElement('td');
      td.colSpan = 8;
      td.className = 'muted';
      td.textContent = '-- Немає відвіданих сторінок --';
      tr.appendChild(td);
      dom.visitsTbody.appendChild(tr);
      return;
    }

    state.visits.forEach((v, idx) => {
      const tr = document.createElement('tr');

      const tdIdx = document.createElement('td');
      tdIdx.textContent = String(idx + 1);

      const tdTime = document.createElement('td');
      tdTime.textContent = formatClock(v.timestamp || v.finishedAt || v.startedAt);

      const tdUrl = document.createElement('td');
      tdUrl.className = 'cell-url';
      tdUrl.textContent = v.url || '—';
      tdUrl.title = v.url || '';

      const tdStatus = document.createElement('td');
      const statusNum = Number(v.statusCode ?? v.status ?? 0);
      if ((v.error && statusNum === 0) || statusNum === 0) {
        tdStatus.textContent = 'ERR';
        tdStatus.className = 'status-code-err';
        tdStatus.title = v.error ? String(v.error) : 'Network error';
      } else if (statusNum >= 200 && statusNum < 300) {
        tdStatus.textContent = `${statusNum} OK`;
        tdStatus.className = 'status-code-ok';
      } else if (statusNum >= 300 && statusNum < 400) {
        tdStatus.textContent = String(statusNum);
        tdStatus.className = 'status-code-warn';
      } else if (statusNum >= 400) {
        tdStatus.textContent = String(statusNum);
        tdStatus.className = 'status-code-err';
      } else {
        tdStatus.textContent = v.ok === false ? 'ERR' : '—';
        tdStatus.className = v.ok === false ? 'status-code-err' : 'muted';
      }

      const tdTitle = document.createElement('td');
      tdTitle.className = 'cell-title';
      const titleText = v.title || (v.error ? `[${v.error}]` : '—');
      tdTitle.textContent = titleText;
      tdTitle.title = titleText;

      const tdResp = document.createElement('td');
      tdResp.className = 'cell-num';
      const respMs = v.responseMs ?? v.durationMs ?? v.latencyMs;
      tdResp.textContent = respMs !== undefined && respMs !== null ? `${Math.round(respMs)} мс` : '—';

      const tdDwell = document.createElement('td');
      tdDwell.className = 'cell-num';
      const dwellMs = v.dwellMs ?? (v.dwellSec !== undefined ? v.dwellSec * 1000 : null);
      tdDwell.textContent = dwellMs !== undefined && dwellMs !== null ? `${formatSecFromMs(dwellMs)} с` : '—';

      const tdSize = document.createElement('td');
      tdSize.className = 'cell-num';
      const bytes = v.bytes ?? v.sizeBytes ?? v.contentLength;
      tdSize.textContent = bytes !== undefined && bytes !== null ? `${formatKb(bytes)} КБ` : '—';

      tr.appendChild(tdIdx);
      tr.appendChild(tdTime);
      tr.appendChild(tdUrl);
      tr.appendChild(tdStatus);
      tr.appendChild(tdTitle);
      tr.appendChild(tdResp);
      tr.appendChild(tdDwell);
      tr.appendChild(tdSize);
      dom.visitsTbody.appendChild(tr);
    });
  }

  // --- Snapshot & Event Application ---

  function normalizeStats(raw) {
    if (!raw || typeof raw !== 'object') {
      return state.stats;
    }
    return {
      totalRequests: Number(raw.totalRequests ?? raw.requests ?? 0),
      successCount: Number(raw.successCount ?? raw.successful ?? raw.succeeded ?? 0),
      errorCount: Number(raw.errorCount ?? raw.errors ?? raw.failed ?? 0),
      avgResponseMs: Number(raw.avgResponseMs ?? raw.avgLatencyMs ?? 0),
      totalBytes: Number(raw.totalBytes ?? raw.bytesDownloaded ?? 0),
      totalDwellMs: Number(raw.totalDwellMs ?? 0),
    };
  }

  function applySnapshot(snap) {
    if (!snap || typeof snap !== 'object') {
      return;
    }
    state.snapshot = snap;
    state.running = snap.state === 'running' || snap.status === 'running' || Boolean(snap.running);

    if (snap.stats) {
      state.stats = normalizeStats(snap.stats);
    }

    const visitsList = Array.isArray(snap.visits)
      ? snap.visits
      : Array.isArray(snap.history)
        ? snap.history
        : null;
    if (visitsList) {
      state.visits = visitsList.slice();
    }

    if (snap.current && typeof snap.current === 'object') {
      const c = snap.current;
      const stepNum = c.stepIndex !== undefined ? Number(c.stepIndex) + 1 : Number(c.step ?? 0);
      state.current = {
        loop: Number(c.loop ?? 0),
        totalLoops: Number(c.totalLoops ?? snap.plan?.loops ?? 0),
        step: stepNum,
        totalSteps: Number(c.totalSteps ?? snap.plan?.routes?.length ?? 0),
        url: c.url || '',
        phase: (c.phase || (state.running ? 'RUNNING' : 'IDLE')).toUpperCase(),
        dwellDurationMs: Number(c.dwellMs ?? c.dwellDurationMs ?? 0),
        dwellEndAtMs: c.dwellEndsAt
          ? new Date(c.dwellEndsAt).getTime()
          : c.dwellRemainingMs
            ? Date.now() + Number(c.dwellRemainingMs)
            : 0,
      };
    } else if (!state.running) {
      state.current.phase = 'IDLE';
      state.current.dwellEndAtMs = 0;
    }

    if (snap.startedAt) {
      const parsed = new Date(snap.startedAt).getTime();
      if (!Number.isNaN(parsed)) {
        state.serverStartedAtMs = parsed;
      }
    }

    syncRunningControls();
    renderStats();
    renderLiveBar();
    renderVisitsTable();
  }

  function handleSseEvent(eventName, payload) {
    const data = payload && typeof payload === 'object' ? payload : {};

    switch (eventName) {
      case 'snapshot': {
        applySnapshot(data);
        appendLog('SYNC snapshot отримано від сервера', 'info', data.timestamp);
        break;
      }

      case 'run_started': {
        state.running = true;
        state.visits = [];
        state.stats = data.stats ? normalizeStats(data.stats) : createEmptyStats();
        const totalLoops = Number(data.loops ?? data.totalLoops ?? data.plan?.loops ?? 1);
        const totalSteps = Number(data.totalSteps ?? data.routeCount ?? data.plan?.routes?.length ?? 0);
        state.current = {
          loop: 1,
          totalLoops,
          step: 0,
          totalSteps,
          url: '',
          phase: 'FETCHING',
          dwellDurationMs: 0,
          dwellEndAtMs: 0,
        };
        syncRunningControls();
        renderStats();
        renderLiveBar();
        renderVisitsTable();
        appendLog(
          `START симуляції (маршрутів: ${totalSteps}, циклів: ${totalLoops})`,
          'ok',
          data.timestamp
        );
        break;
      }

      case 'visit_start': {
        state.running = true;
        state.current.loop = Number(data.loop ?? state.current.loop ?? 1);
        if (data.totalLoops !== undefined) {
          state.current.totalLoops = Number(data.totalLoops);
        }
        if (data.stepIndex !== undefined) {
          state.current.step = Number(data.stepIndex) + 1;
        } else if (data.step !== undefined) {
          state.current.step = Number(data.step);
        }
        if (data.totalSteps !== undefined) {
          state.current.totalSteps = Number(data.totalSteps);
        }
        state.current.url = data.url || '';
        state.current.phase = 'FETCHING';
        state.current.dwellEndAtMs = 0;
        state.current.dwellDurationMs = 0;

        syncRunningControls();
        renderLiveBar();
        const followTag = data.followed ? ' [FOLLOW]' : '';
        appendLog(`GET ${data.url || ''}${followTag} ...`, 'info', data.timestamp);
        break;
      }

      case 'visit_complete': {
        const visit = data.visit && typeof data.visit === 'object' ? data.visit : data;
        state.visits.push({
          timestamp: visit.timestamp || data.timestamp || new Date().toISOString(),
          url: visit.finalUrl || visit.url || state.current.url,
          status: visit.status ?? visit.statusCode ?? 0,
          ok: visit.ok,
          title: visit.title || '',
          latencyMs: visit.latencyMs ?? visit.responseMs ?? visit.durationMs ?? 0,
          dwellMs: visit.dwellMs ?? null,
          bytes: visit.bytes ?? visit.sizeBytes ?? 0,
          error: visit.error || null,
          linksCount: visit.linksCount ?? visit.linksFound ?? 0,
        });

        if (data.stats) {
          state.stats = normalizeStats(data.stats);
        } else {
          state.stats.totalRequests += 1;
          const isOk = visit.ok !== undefined ? Boolean(visit.ok) : (!visit.error && (visit.status || 0) < 400);
          if (isOk) {
            state.stats.successCount += 1;
          } else {
            state.stats.errorCount += 1;
          }
          state.stats.totalBytes += Number(visit.bytes ?? visit.sizeBytes ?? 0);
          const totalResp = state.visits.reduce((acc, item) => acc + (Number(item.latencyMs) || 0), 0);
          state.stats.avgResponseMs = state.visits.length > 0 ? totalResp / state.visits.length : 0;
        }

        renderStats();
        renderVisitsTable();

        const respMs = Math.round(Number(visit.latencyMs ?? visit.responseMs ?? visit.durationMs ?? 0));
        const sizeKb = formatKb(visit.bytes ?? visit.sizeBytes ?? 0);
        const titleSuffix = visit.title ? ` | "${visit.title}"` : '';
        const code = Number(visit.status ?? visit.statusCode ?? 0);

        if (visit.error && code === 0) {
          appendLog(
            `GET ${visit.url} -> ERROR (${visit.error}, ${respMs} ms)`,
            'err',
            visit.timestamp || data.timestamp
          );
        } else {
          const isErr = code >= 400 || code === 0 || visit.ok === false;
          const statusLabel = code >= 200 && code < 300 ? `${code} OK` : String(code);
          appendLog(
            `GET ${visit.finalUrl || visit.url} -> ${statusLabel} (${respMs} ms, ${sizeKb} KB)${titleSuffix}`,
            isErr ? 'err' : 'ok',
            visit.timestamp || data.timestamp
          );
        }
        break;
      }

      case 'dwell_start': {
        const dwellMs = Number(
          data.dwellMs ?? data.durationMs ?? (data.dwellSec !== undefined ? data.dwellSec * 1000 : 0)
        );
        state.current.phase = 'DWELLING';
        if (data.url) {
          state.current.url = data.url;
        }
        state.current.dwellDurationMs = dwellMs;
        state.current.dwellEndAtMs = data.dwellEndsAt
          ? new Date(data.dwellEndsAt).getTime()
          : Date.now() + dwellMs;

        renderLiveBar();
        appendLog(
          `DWELL ${formatSecFromMs(dwellMs)}s on ${data.url || state.current.url} ...`,
          'warn',
          data.timestamp
        );
        break;
      }

      case 'dwell_end': {
        const actualMs = Number(
          data.actualDwellMs ?? data.dwellMs ?? data.durationMs ?? state.current.dwellDurationMs ?? 0
        );
        state.current.dwellEndAtMs = 0;

        if (state.visits.length > 0) {
          const last = state.visits[state.visits.length - 1];
          if (!data.url || last.url === data.url) {
            last.dwellMs = actualMs;
          }
        }

        if (data.stats) {
          state.stats = normalizeStats(data.stats);
        } else {
          state.stats.totalDwellMs += actualMs;
        }

        renderStats();
        renderLiveBar();
        renderVisitsTable();
        appendLog(
          `DWELL DONE (${formatSecFromMs(actualMs)}s) on ${data.url || state.current.url}${data.aborted ? ' [ABORTED]' : ''}`,
          data.aborted ? 'warn' : 'info',
          data.timestamp
        );
        break;
      }

      case 'run_finished': {
        state.running = false;
        state.current.phase = 'IDLE';
        state.current.dwellEndAtMs = 0;
        if (data.stats) {
          state.stats = normalizeStats(data.stats);
        }
        syncRunningControls();
        renderStats();
        renderLiveBar();
        const reason = data.reason || 'completed';
        appendLog(
          `RUN FINISHED (reason: ${reason}, запитів: ${state.stats.totalRequests}, помилок: ${state.stats.errorCount})`,
          reason === 'stopped' ? 'warn' : 'ok',
          data.timestamp
        );
        refreshStatusSilent();
        break;
      }

      case 'log_cleared': {
        state.visits = [];
        state.stats = createEmptyStats();
        if (!state.running) {
          state.current = createEmptyCurrent();
        }
        clearConsole();
        renderStats();
        renderLiveBar();
        renderVisitsTable();
        appendLog('Лог та статистику очищено', 'info', data.timestamp);
        break;
      }

      default:
        break;
    }
  }

  // --- Network / API ---

  async function apiRequest(url, options = {}) {
    const res = await fetch(url, {
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
      ...options,
    });
    const text = await res.text();
    let json = null;
    if (text) {
      try {
        json = JSON.parse(text);
      } catch (_err) {
        json = { message: text };
      }
    }
    if (!res.ok) {
      const msg =
        (json && (json.error || json.message)) ||
        `HTTP ${res.status} ${res.statusText}`;
      const list = json && (Array.isArray(json.errors) ? json.errors : Array.isArray(json.details) ? json.details : null);
      const details = list && list.length > 0 ? `: ${list.join('; ')}` : '';
      throw new Error(`${msg}${details}`);
    }
    return json;
  }

  async function loadPresets() {
    try {
      const data = await apiRequest('/api/presets', { method: 'GET' });
      const presets = Array.isArray(data) ? data : (Array.isArray(data?.presets) ? data.presets : []);
      state.presets = presets;

      dom.presetSelect.textContent = '';
      const placeholder = document.createElement('option');
      placeholder.value = '';
      placeholder.textContent = '-- оберіть пресет --';
      dom.presetSelect.appendChild(placeholder);

      presets.forEach((p, idx) => {
        const opt = document.createElement('option');
        opt.value = p.id || String(idx);
        opt.textContent = p.name || p.id || `Preset #${idx + 1}`;
        dom.presetSelect.appendChild(opt);
      });

      if (presets.length > 0 && !state.routesEditedByUser) {
        dom.presetSelect.value = presets[0].id || '0';
        applyPreset(presets[0]);
      }
    } catch (err) {
      appendLog(`Не вдалося завантажити пресети: ${err.message}`, 'warn');
    }
  }

  async function refreshStatusSilent() {
    try {
      const status = await apiRequest('/api/status', { method: 'GET' });
      applySnapshot(status);
    } catch (_err) {
      // Ignore silent refresh failures; SSE handles reconnect
    }
  }

  function connectSse() {
    if (state.eventSource) {
      state.eventSource.close();
    }

    const es = new EventSource('/api/events');
    state.eventSource = es;

    es.onopen = () => {
      dom.sseIndicator.textContent = 'SSE: CONNECTED';
      dom.sseIndicator.classList.remove('muted');
    };

    es.onerror = () => {
      dom.sseIndicator.textContent = 'SSE: RECONNECTING';
      dom.sseIndicator.classList.add('muted');
    };

    const eventNames = [
      'snapshot',
      'run_started',
      'visit_start',
      'visit_complete',
      'dwell_start',
      'dwell_end',
      'run_finished',
      'log_cleared',
    ];

    eventNames.forEach((name) => {
      es.addEventListener(name, (ev) => {
        let parsed = {};
        if (ev.data) {
          try {
            parsed = JSON.parse(ev.data);
          } catch (_err) {
            parsed = { raw: ev.data };
          }
        }
        handleSseEvent(name, parsed);
      });
    });
  }

  // --- Button Handlers ---

  async function onStartClick() {
    showError('');
    const plan = collectPlanFromForm();
    if (plan.routes.length === 0) {
      showError('Додайте хоча б один коректний URL маршруту.');
      return;
    }

    try {
      await apiRequest('/api/start', {
        method: 'POST',
        body: JSON.stringify(plan),
      });
    } catch (err) {
      showError(err.message);
      appendLog(`START FAILED: ${err.message}`, 'err');
    }
  }

  async function onStopClick() {
    showError('');
    try {
      await apiRequest('/api/stop', { method: 'POST' });
      appendLog('Надіслано запит STOP...', 'warn');
    } catch (err) {
      showError(err.message);
    }
  }

  async function onClearClick() {
    showError('');
    try {
      await apiRequest('/api/clear', { method: 'POST' });
    } catch (err) {
      showError(err.message);
    }
  }

  async function onExportClick() {
    showError('');
    let report = null;
    try {
      report = await apiRequest('/api/status', { method: 'GET' });
    } catch (_err) {
      report = state.snapshot || {
        exportedAt: new Date().toISOString(),
        running: state.running,
        stats: state.stats,
        visits: state.visits,
      };
    }

    const blob = new Blob([JSON.stringify(report, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'web-user-simulator-report.json';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    appendLog('Експортовано web-user-simulator-report.json', 'info');
  }

  function onLoadPresetClick() {
    const val = dom.presetSelect.value;
    if (!val) {
      return;
    }
    const found = state.presets.find((p, idx) => (p.id || String(idx)) === val);
    if (found) {
      applyPreset(found);
      state.routesEditedByUser = true;
      appendLog(`Завантажено пресет "${found.name || found.id}"`, 'info');
    }
  }

  // --- Timers & Boot ---

  function startUiTickers() {
    window.setInterval(() => {
      if (state.running || state.current.phase === 'DWELLING') {
        renderLiveBar();
      }
      const refMs = state.serverStartedAtMs || state.startedAtMs;
      const uptimeSec = (Date.now() - refMs) / 1000;
      dom.uptimeIndicator.textContent = `UPTIME: ${formatDurationHms(uptimeSec)}`;
    }, 100);
  }

  function bindEvents() {
    dom.btnAddRoute.addEventListener('click', () => {
      dom.routesContainer.appendChild(createRouteRow('', 3));
      state.routesEditedByUser = true;
      reindexRouteRows();
    });

    dom.btnLoadPreset.addEventListener('click', onLoadPresetClick);
    dom.btnStart.addEventListener('click', onStartClick);
    dom.btnStop.addEventListener('click', onStopClick);
    dom.btnClear.addEventListener('click', onClearClick);
    dom.btnExport.addEventListener('click', onExportClick);
    dom.optFollowLinks.addEventListener('change', syncDepthInputState);
  }

  function init() {
    setRoutesInForm([{ url: 'https://example.com', dwellSec: 3 }]);
    syncRunningControls();
    renderStats();
    renderLiveBar();
    renderVisitsTable();
    bindEvents();
    startUiTickers();
    loadPresets();
    refreshStatusSilent();
    connectSse();
  }

  init();
})();
