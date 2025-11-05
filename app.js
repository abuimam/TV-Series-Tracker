// TV Series Tracker - PWA
// Storage: localStorage
// Auto-fetch: TVMaze (no API key)
// Offline: App shell cached by service worker. Manual add works offline.

(function() {
  // ----- Helpers -----
  const $ = sel => document.querySelector(sel);
  const $$ = sel => Array.from(document.querySelectorAll(sel));
  const STORAGE_KEY = 'tvtracker:shows';

  function makeId() { return Math.random().toString(36).slice(2, 10); }
  function episodesFromCount(count) { return Array.from({ length: Math.max(0, Number(count) || 0) }, () => false); }

  function computeNextEpisode(show) {
    const seasons = Object.keys(show.seasons).map(n => Number(n)).sort((a,b)=>a-b);
    for (const s of seasons) {
      const list = show.progress?.[s] || episodesFromCount(show.seasons[s]);
      const idx = list.findIndex(v => !v);
      if (idx !== -1) return { season: s, episode: idx + 1 };
    }
    return null;
  }

  function countRemaining(show) {
    let total=0, watched=0;
    for (const k of Object.keys(show.seasons)) {
      const s = Number(k);
      const n = show.seasons[s];
      total += n;
      const prog = show.progress?.[s] || episodesFromCount(n);
      watched += prog.filter(Boolean).length;
    }
    return { total, watched, remaining: total - watched };
  }

  function save(shows) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(shows));
  }
  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch (e) {
      return [];
    }
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>\"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
  }

  // ----- State -----
  let shows = load();

  // ----- UI refs -----
  const tabList = $('#tab-list');
  const tabAdd = $('#tab-add');
  const listView = $('#list-view');
  const addView = $('#add-view');
  const useInternet = $('#use-internet');
  const manualFields = $('#manual-fields');
  const titleInput = $('#title');
  const manualSeasons = $('#manual-seasons');
  const manualEpisodes = $('#manual-episodes');
  const addBtn = $('#add-btn');
  const status = $('#status');
  const btnExport = $('#btn-export');
  const fileImport = $('#file-import');

  // ----- Tabs -----
  function setTab(which) {
    if (which === 'list') {
      listView.classList.remove('hidden');
      addView.classList.add('hidden');
      tabList.classList.add('active'); tabAdd.classList.remove('active');
    } else {
      listView.classList.add('hidden');
      addView.classList.remove('hidden');
      tabAdd.classList.add('active'); tabList.classList.remove('active');
    }
  }
  tabList.onclick = () => setTab('list');
  tabAdd.onclick = () => setTab('add');

  // ----- Rendering -----
  function renderList() {
    if (!shows.length) {
      listView.innerHTML = `
        <article class="section">
          <div class="section-head"><strong>No shows yet</strong></div>
          <p class="muted" style="margin-bottom:10px;">Add a show to get started. You can auto-fetch or add manually.</p>
          <button class="btn" id="go-add">Add your first show</button>
        </article>`;
      $('#go-add').onclick = () => setTab('add');
      return;
    }

    const blocks = shows.map(show => {
      const next = computeNextEpisode(show);
      const counts = countRemaining(show);
      const seasonBlocks = Object.keys(show.seasons)
        .map(Number).sort((a,b)=>a-b)
        .map(s => seasonBlock(show, s)).join('');

      return `
        <article class="section">
          <div class="section-head">
            <strong>${escapeHtml(show.title)}</strong>
            <button class="btn danger" data-del="${show.id}">Delete</button>
          </div>
          <div>
            <span class="pill">${counts.watched}/${counts.total} watched</span>
            <span class="pill">${counts.remaining} remaining</span>
            <span class="pill">${next ? `Next: S${next.season}·E${next.episode}` : 'All caught up 🎉'}</span>
          </div>
          ${seasonBlocks}
        </article>
      `;
    }).join('');

    listView.innerHTML = blocks;

    // wire delete buttons
    $$('#list-view [data-del]').forEach(btn => {
      btn.onclick = () => {
        const id = btn.getAttribute('data-del');
        if (confirm('Delete this show?')) {
          shows = shows.filter(s => s.id !== id);
          save(shows); renderList();
        }
      };
    });

    // wire episode toggles and episode count save buttons
    $$('#list-view [data-toggle]').forEach(tile => {
      tile.onclick = () => {
        const [showId, season, ep] = tile.getAttribute('data-toggle').split(':');
        toggleEpisode(showId, Number(season), Number(ep));
      };
    });

    $$('#list-view [data-savecount]').forEach(btn => {
      btn.onclick = () => {
        const [showId, season] = btn.getAttribute('data-savecount').split(':');
        const inp = document.querySelector(`[data-inpcount="${showId}:${season}"]`);
        const n = Math.max(0, parseInt(inp.value || '0', 10));
        setEpisodeCount(showId, Number(season), n);
      };
    });

    $$('#list-view [data-cancelcount]').forEach(btn => {
      btn.onclick = () => renderList();
    });
  }

  function seasonBlock(show, season) {
    const epCount = show.seasons[season];
    const progress = show.progress?.[season] || episodesFromCount(epCount);
    const watched = progress.filter(Boolean).length;

    const tiles = Array.from({ length: epCount }).map((_, i) => {
      const ep = i + 1;
      const checked = !!progress[i];
      return `
        <div class="eptile ${checked ? 'watched' : ''}" data-toggle="${show.id}:${season}:${ep}">
          <div>
            <div><strong>E${ep}</strong></div>
            <div class="muted small">${checked ? 'Watched' : 'Click to tick'}</div>
          </div>
        </div>
      `;
    }).join('');

    return `
      <details>
        <summary>
          <span><strong>Season ${season}</strong></span>
          <span class="muted">${watched}/${epCount} watched</span>
        </summary>
        <div style="padding:10px">
          <div style="margin-bottom:8px;">
            <input class="input" type="number" min="0" value="${epCount}" data-inpcount="${show.id}:${season}" style="max-width:120px">
            <button class="btn" data-savecount="${show.id}:${season}" style="margin-left:8px;">Save</button>
            <button class="btn" data-cancelcount="${show.id}:${season}" style="margin-left:6px;">Cancel</button>
          </div>
          <div class="epgrid">${tiles}</div>
        </div>
      </details>
    `;
  }

  function toggleEpisode(showId, season, episode) {
    shows = shows.map(sh => {
      if (sh.id !== showId) return sh;
      const prog = { ...(sh.progress || {}) };
      const list = [...(prog[season] || episodesFromCount(sh.seasons[season]))];
      const idx = episode - 1;
      list[idx] = !list[idx];
      prog[season] = list;
      return { ...sh, progress: prog };
    });
    save(shows); renderList();
  }

  function setEpisodeCount(showId, season, n) {
    shows = shows.map(sh => {
      if (sh.id !== showId) return sh;
      const seasons = { ...sh.seasons, [season]: n };
      const old = (sh.progress?.[season] || []);
      const resized = Array.from({ length: n }, (_, i) => old[i] || false);
      const progress = { ...(sh.progress || {}), [season]: resized };
      return { ...sh, seasons, progress };
    });
    save(shows); renderList();
  }

  // ----- Add flow -----
  useInternet.onchange = () => {
    manualFields.classList.toggle('hidden', useInternet.checked);
  };

  addBtn.onclick = async () => {
    const title = (titleInput.value || '').trim();
    if (!title) { alert('Enter a series title'); return; }

    addBtn.disabled = true; status.textContent = useInternet.checked ? 'Fetching…' : 'Adding…';

    try {
      if (useInternet.checked) {
        const fetched = await fetchShow(title);
        const show = buildShowFromFetched(fetched);
        shows = [show, ...shows];
      } else {
        const S = Math.max(0, parseInt(manualSeasons.value || '0', 10));
        const E = Math.max(0, parseInt(manualEpisodes.value || '0', 10));
        const show = buildShowManual(title, S, E);
        shows = [show, ...shows];
      }
      save(shows);
      titleInput.value = '';
      manualSeasons.value = '1';
      manualEpisodes.value = '10';
      setTab('list');
      renderList();
    } catch (e) {
      alert(`Could not add show: ${e?.message || e}`);
    } finally {
      addBtn.disabled = false; status.textContent = '';
    }
  };

  function buildShowManual(title, seasonsCount, episodesPerSeason) {
    const seasons = {};
    const progress = {};
    for (let s = 1; s <= seasonsCount; s++) {
      seasons[s] = episodesPerSeason;
      progress[s] = episodesFromCount(episodesPerSeason);
    }
    return { id: makeId(), title: title || 'Untitled Show', seasons, progress };
  }

  function buildShowFromFetched(fetched) {
    const seasons = fetched.seasons;
    const progress = {};
    for (const sKey of Object.keys(seasons)) {
      const s = Number(sKey);
      progress[s] = episodesFromCount(seasons[s]);
    }
    return { id: makeId(), title: fetched.title, seasons, progress };
  }

  // ----- TVMaze -----
  async function fetchShow(name) {
    // Use TVMaze single search with embedded episodes
    const url = `https://api.tvmaze.com/singlesearch/shows?q=${encodeURIComponent(name)}&embed=episodes`;
    const res = await fetch(url, { mode: 'cors' });
    if (!res.ok) throw new Error('Network error fetching show');
    const data = await res.json();
    const eps = (data?._embedded?.episodes) || [];
    if (!eps.length) throw new Error('No episodes found for that title');

    const seasonMap = {};
    for (const e of eps) {
      const s = Number(e.season);
      seasonMap[s] = (seasonMap[s] || 0) + 1;
    }
    return { title: data?.name || name, seasons: seasonMap };
  }

  // ----- Export / Import -----
  btnExport.onclick = () => {
    const blob = new Blob([JSON.stringify(shows, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'tvtracker-data.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  fileImport.onchange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      if (!Array.isArray(data)) throw new Error('Invalid file contents');
      shows = data;
      save(shows);
      renderList();
      alert('Import successful');
    } catch (err) {
      alert('Import failed: ' + (err?.message || err));
    } finally {
      fileImport.value = '';
    }
  };

  // ----- Boot -----
  renderList();
  setTab('list');
})();