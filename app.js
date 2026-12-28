(() => {
  const RAW_TEMPLATE_URL = new URL('./template.yaml', window.location.href).href;
  const REGISTRY_URL = new URL('./registry.json', window.location.href).href;

  let nextRowId = 1;

  const state = {
    templateText: '',
    registry: null,
    activeTab: 'yaml',
    importedProviders: null, // { rawSection, entries: [{ name, url, rawBlock }] } | null
    subscriptions: [
      { id: nextRowId++, url: '', fromImport: false, keepParams: false, providerName: '' },
    ],
  };

  const $ = (sel) => document.querySelector(sel);

  function isValidUrl(value) {
    const trimmed = value.trim();
    if (!trimmed) return false;
    try {
      const parsed = new URL(trimmed);
      return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch {
      return false;
    }
  }

  function showSubError(message) {
    const el = $('#sub-error');
    if (!el) return;
    if (!message) {
      el.hidden = true;
      el.textContent = '';
      return;
    }
    el.hidden = false;
    el.textContent = message;
  }

  function syncImportedMemory() {
    const hasAnyImportedRow = state.subscriptions.some((r) => r.fromImport);
    if (!hasAnyImportedRow) {
      state.importedProviders = null;
    }
    const info = $('#sub-memory-info');
    if (!info) return;
    if (state.importedProviders) {
      const count = state.importedProviders.entries.length;
      info.textContent = `Параметры из YAML: в памяти (${count} провайдеров)`;
    } else {
      info.textContent = 'Параметры из YAML: не загружены';
    }
  }

  function ensureTrailingEmptyRow() {
    const last = state.subscriptions[state.subscriptions.length - 1];
    if (!last || last.url.trim() !== '') {
      state.subscriptions.push({
        id: nextRowId++,
        url: '',
        fromImport: false,
        keepParams: false,
        providerName: '',
      });
    }
  }

  function parseProxyProvidersFromYaml(text) {
    const lines = text.split(/\r?\n/);
    let startIdx = -1;
    let baseIndent = 0;

    for (let i = 0; i < lines.length; i++) {
      const m = lines[i].match(/^(\s*)proxy-providers\s*:\s*(?:#.*)?$/);
      if (m) {
        startIdx = i;
        baseIndent = m[1].length;
        break;
      }
    }

    if (startIdx === -1) return null;

    let endIdx = lines.length;
    for (let i = startIdx + 1; i < lines.length; i++) {
      const line = lines[i];
      if (!line.trim() || line.trim().startsWith('#')) continue;
      const indent = line.match(/^\s*/)[0].length;
      if (indent <= baseIndent) {
        endIdx = i;
        break;
      }
    }

    const sectionLines = lines.slice(startIdx, endIdx);
    const entries = [];
    let current = null;

    const flushCurrent = () => {
      if (current && current.url) {
        current.rawBlock = current.lines.join('\n');
        entries.push(current);
      }
    };

    for (let i = 1; i < sectionLines.length; i++) {
      const line = sectionLines[i];
      const nameMatch = line.match(/^\s{2}([^#\s:][^:]*):\s*(?:#.*)?$/);
      if (nameMatch) {
        flushCurrent();
        current = {
          name: nameMatch[1].trim().replace(/^["']|["']$/g, ''),
          url: '',
          lines: [line],
        };
        continue;
      }
      if (current) {
        current.lines.push(line);
        const urlMatch = line.match(/^\s*url\s*:\s*["']?([^"'\s#]+)["']?/);
        if (urlMatch && !current.url) {
          current.url = urlMatch[1].trim();
        }
      }
    }
    flushCurrent();

    return {
      rawSection: sectionLines.join('\n'),
      entries,
    };
  }

  function renderSubRows(focusId = null, cursorAtEnd = false) {
    const container = $('#sub-rows');
    if (!container) return;

    container.innerHTML = '';

    state.subscriptions.forEach((row) => {
      const hasValue = row.url.trim().length > 0;
      const valid = isValidUrl(row.url);

      const el = document.createElement('div');
      el.className = 'sub-row';
      el.dataset.rowId = String(row.id);

      const inputWrap = document.createElement('div');
      inputWrap.className = 'sub-row__input-wrap';

      const input = document.createElement('input');
      input.type = 'url';
      input.placeholder = 'https://example.com/subscription';
      input.value = row.url;
      input.setAttribute('aria-label', 'Ссылка на подписку');

      input.addEventListener('input', () => {
        const wasValid = isValidUrl(row.url);
        row.url = input.value;
        const nowValid = isValidUrl(row.url);
        if (!wasValid && nowValid) {
          ensureTrailingEmptyRow();
          renderSubRows(row.id, true);
        } else {
          updateRowCheckOnly(el, row);
          renderPreview();
        }
      });

      inputWrap.appendChild(input);

      const check = document.createElement('span');
      check.className = 'sub-row__check';
      check.hidden = !valid;
      check.title = 'Корректный URL';
      check.innerHTML =
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M5 13l4 4L19 7"/></svg>';
      inputWrap.appendChild(check);

      el.appendChild(inputWrap);

      if (row.fromImport) {
        const keepSwitch = document.createElement('label');
        keepSwitch.className = 'ios-switch ios-switch--card sub-row__keep';

        const keepInput = document.createElement('input');
        keepInput.type = 'checkbox';
        keepInput.checked = Boolean(row.keepParams);
        keepInput.addEventListener('change', () => {
          row.keepParams = keepInput.checked;
          renderPreview();
        });

        const track = document.createElement('span');
        track.className = 'ios-switch__track';
        track.setAttribute('aria-hidden', 'true');

        const label = document.createElement('span');
        label.className = 'ios-switch__label';
        label.textContent = 'Сохранить параметры из файла?';

        keepSwitch.append(keepInput, track, label);
        el.appendChild(keepSwitch);
      }

      if (hasValue) {
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'icon-btn';
        delBtn.title = 'Удалить поле';
        delBtn.setAttribute('aria-label', 'Удалить поле с ссылкой');
        delBtn.innerHTML =
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>';
        delBtn.addEventListener('click', () => {
          state.subscriptions = state.subscriptions.filter((r) => r.id !== row.id);
          ensureTrailingEmptyRow();
          syncImportedMemory();
          renderSubRows();
          renderPreview();
        });
        el.appendChild(delBtn);
      }

      container.appendChild(el);

      if (focusId === row.id) {
        input.focus();
        if (cursorAtEnd) {
          const len = input.value.length;
          input.setSelectionRange(len, len);
        }
      }
    });

    syncImportedMemory();
  }

  function updateRowCheckOnly(rowEl, row) {
    const check = rowEl.querySelector('.sub-row__check');
    if (check) check.hidden = !isValidUrl(row.url);

    const hasValue = row.url.trim().length > 0;
    let delBtn = rowEl.querySelector('.icon-btn');
    if (hasValue && !delBtn) {
      delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'icon-btn';
      delBtn.title = 'Удалить поле';
      delBtn.setAttribute('aria-label', 'Удалить поле с ссылкой');
      delBtn.innerHTML =
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>';
      delBtn.addEventListener('click', () => {
        state.subscriptions = state.subscriptions.filter((r) => r.id !== row.id);
        ensureTrailingEmptyRow();
        syncImportedMemory();
        renderSubRows();
        renderPreview();
      });
      rowEl.appendChild(delBtn);
    } else if (!hasValue && delBtn) {
      delBtn.remove();
    }
  }

  function collectUserConfig() {
    return {
      subscriptions: {
        items: state.subscriptions
          .filter((r) => r.url.trim() !== '')
          .map((r) => ({
            url: r.url.trim(),
            valid: isValidUrl(r.url),
            fromImport: r.fromImport,
            keepParams: r.fromImport ? r.keepParams : false,
            providerName: r.providerName || undefined,
          })),
        importedProvidersCount: state.importedProviders ? state.importedProviders.entries.length : 0,
      },
      modules: {
        warp: Boolean($('#mod-warp')?.checked),
        masque: Boolean($('#mod-masque')?.checked),
        llimonix: Boolean($('#mod-llimonix')?.checked),
        llimonixMq: Boolean($('#mod-llimonix-mq')?.checked),
        proton: Boolean($('#mod-proton')?.checked),
      },
      secrets: {
        warpPrivateKey: $('#warp-key')?.value.trim() || '',
        warpIpv6: $('#warp-ipv6')?.value.trim() || '',
        protonPrivateKey: $('#proton-key')?.value.trim() || '',
      },
      protonPreset: $('#proton-preset')?.value || 'all',
      custom: {
        yaml: $('#custom-yaml')?.value || '',
        tailscaleNote: $('#tailscale-note')?.value.trim() || '',
        rules: ($('#custom-rules')?.value || '')
          .split(/\r?\n/)
          .map((s) => s.trim())
          .filter(Boolean),
      },
    };
  }

  function renderPreview() {
    const box = $('#preview-box code');
    if (!box) return;

    const cfg = collectUserConfig();
    if (state.activeTab === 'state') {
      box.textContent = JSON.stringify(cfg, null, 2);
      return;
    }

    if (typeof window.applyUserConfig === 'function' && state.templateText) {
      box.textContent = window.applyUserConfig(state.templateText, cfg);
    } else {
      box.textContent = state.templateText || '# script.js пока пуст — показываем сырой каркас';
    }
  }

  function downloadFile(filename, content, mime = 'text/plain;charset=utf-8') {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  function bindEvents() {
    document.querySelectorAll('input, select, textarea').forEach((el) => {
      if (el.closest('#sub-rows') || el.id === 'providers-file-input') return;
      el.addEventListener('input', renderPreview);
      el.addEventListener('change', renderPreview);
    });

    const fileInput = $('#providers-file-input');
    $('#import-yaml-btn')?.addEventListener('click', () => fileInput?.click());

    fileInput?.addEventListener('change', async () => {
      const file = fileInput.files?.[0];
      fileInput.value = '';
      if (!file) return;

      const text = await file.text();
      const parsed = parseProxyProvidersFromYaml(text);
      if (!parsed) {
        showSubError('Раздел proxy-providers в приложенном YAML не найден.');
        return;
      }

      showSubError('');
      state.importedProviders = parsed;

      const urls = parsed.entries.map((e) => e.url).filter(Boolean);
      for (const entry of parsed.entries) {
        if (!entry.url) continue;
        const emptyIdx = state.subscriptions.findIndex((r) => r.url.trim() === '');
        const newRow = {
          id: nextRowId++,
          url: entry.url,
          fromImport: true,
          keepParams: false,
          providerName: entry.name,
        };
        if (emptyIdx !== -1) {
          state.subscriptions[emptyIdx] = newRow;
        } else {
          state.subscriptions.push(newRow);
        }
      }

      ensureTrailingEmptyRow();
      renderSubRows();
      renderPreview();
      $('#status-line').textContent = `Импортировано URL из proxy-providers: ${urls.length}`;
    });

    $('#paste-sub-btn')?.addEventListener('click', async () => {
      showSubError('');
      try {
        const clipText = (await navigator.clipboard.readText()).trim();
        if (!clipText) {
          showSubError('Буфер обмена пуст.');
          return;
        }
        ensureTrailingEmptyRow();
        const emptyRow = state.subscriptions.find((r) => r.url.trim() === '');
        emptyRow.url = clipText;
        ensureTrailingEmptyRow();
        renderSubRows(emptyRow.id, true);
        renderPreview();
        $('#status-line').textContent = 'Ссылка вставлена из буфера обмена';
      } catch {
        showSubError('Не удалось прочитать буфер обмена. Разрешите доступ или вставьте ссылку вручную.');
      }
    });

    $('#clear-subs-btn')?.addEventListener('click', () => {
      showSubError('');
      state.importedProviders = null;
      state.subscriptions = [
        { id: nextRowId++, url: '', fromImport: false, keepParams: false, providerName: '' },
      ];
      renderSubRows();
      renderPreview();
      $('#status-line').textContent = 'Список подписок и импортированные параметры очищены';
    });

    document.querySelectorAll('.tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        document.querySelectorAll('.tab').forEach((t) => t.classList.remove('is-active'));
        tab.classList.add('is-active');
        state.activeTab = tab.dataset.tab || 'yaml';
        renderPreview();
      });
    });

    $('#copy-raw-btn')?.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(RAW_TEMPLATE_URL);
        $('#status-line').textContent = 'Ссылка на template.yaml скопирована';
      } catch {
        $('#status-line').textContent = RAW_TEMPLATE_URL;
      }
    });

    $('#download-yaml-btn')?.addEventListener('click', () => {
      const cfg = collectUserConfig();
      const yaml =
        typeof window.applyUserConfig === 'function' && state.templateText
          ? window.applyUserConfig(state.templateText, cfg)
          : state.templateText;
      downloadFile('eao-proxy.yaml', yaml, 'text/yaml;charset=utf-8');
      $('#status-line').textContent = 'Скачан eao-proxy.yaml';
    });

    $('#download-script-btn')?.addEventListener('click', () => {
      const cfg = collectUserConfig();
      const payload = `// Заготовка script.js (ядро ещё не подключено)\nconst USER_CONFIG = ${JSON.stringify(cfg, null, 2)};\n`;
      downloadFile('script.js', payload, 'application/javascript;charset=utf-8');
      $('#status-line').textContent = 'Скачан черновик script.js';
    });
  }

  async function init() {
    const rawLink = $('#raw-link');
    if (rawLink) rawLink.href = RAW_TEMPLATE_URL;

    renderSubRows();
    bindEvents();

    try {
      const [tplRes, regRes] = await Promise.all([
        fetch(RAW_TEMPLATE_URL, { cache: 'no-store' }),
        fetch(REGISTRY_URL, { cache: 'no-store' }).catch(() => null),
      ]);
      if (tplRes.ok) state.templateText = await tplRes.text();
      if (regRes && regRes.ok) state.registry = await regRes.json();
      $('#status-line').textContent = state.templateText
        ? 'Каркас загружен (режим заглушки script.js)'
        : 'Не удалось прочитать template.yaml (проверь GitHub Pages / локальный сервер)';
    } catch {
      $('#status-line').textContent = 'Локальный режим без fetch — проверь через Pages или live-server';
    }

    renderPreview();
  }

  init();
})();
