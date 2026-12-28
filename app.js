(() => {
  const RAW_TEMPLATE_URL = new URL('./template.yaml', window.location.href).href;
  const REGISTRY_URL = new URL('./registry.json', window.location.href).href;

  const state = {
    templateText: '',
    registry: null,
    activeTab: 'yaml',
  };

  const $ = (sel) => document.querySelector(sel);

  function collectUserConfig() {
    const subs = [...document.querySelectorAll('[data-sub]')].reduce((acc, el) => {
      acc[el.dataset.sub] = el.checked;
      return acc;
    }, {});

    return {
      subscriptions: {
        presets: subs,
        customUrls: ($('#custom-subs')?.value || '')
          .split(/\r?\n/)
          .map((s) => s.trim())
          .filter(Boolean),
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
      el.addEventListener('input', renderPreview);
      el.addEventListener('change', renderPreview);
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
