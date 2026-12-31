{
  const $ = id => document.getElementById(id), root = document.documentElement;
  const SVG = 'http://www.w3.org/2000/svg';
  const icon = name => {
    const s = document.createElementNS(SVG, 'svg'), u = document.createElementNS(SVG, 'use');
    s.setAttribute('class', 'i'); s.setAttribute('aria-hidden', 'true'); u.setAttribute('href', '#i-' + name); s.append(u); return s;
  };
  const el = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids); return e; };
  const btn = (cls, label, pic, run) => {
    const b = el('button', cls, icon(pic)); b.type = 'button'; b.title = label; b.setAttribute('aria-label', label); b.onclick = run; return b;
  };
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const small = () => matchMedia('(max-width:900px)').matches;

  /* ---------- Saved data: kept in this browser only ---------- */
  // A chat holds its messages as a tree, so an edited question or a second try keeps the older version.
  // nodes[id] = { role, text, files, kids: [ids], at: which kid is shown }. The first node is 'top'.
  const CHATS = '4bricks-chats', PREFS = '4bricks-chat-prefs', THEME = '4bricks-theme';
  const read = (key, other) => { try { return JSON.parse(localStorage.getItem(key)) ?? other; } catch { return other; } };
  const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; } };
  const valid = c => c && typeof c.id === 'string' && /^[a-z0-9]+$/.test(c.id) && typeof c.title === 'string' && c.nodes?.top
    && Object.values(c.nodes).every(n => n && Array.isArray(n.kids) && n.kids.every(k => Object.hasOwn(c.nodes, k)) && (n === c.nodes.top || typeof n.text === 'string'));
  const load = () => { const l = read(CHATS, []); return Array.isArray(l) ? l.filter(valid) : []; };
  let chats = load();
  const prefs = { mini: false, enterSends: true, draft: '', ...read(PREFS, {}) };
  const savePrefs = () => write(PREFS, prefs);
  let warned = false;
  const save = () => {
    if (write(CHATS, chats)) warned = false;
    else if (!warned) { warned = true; toast('This browser has no room left to save chats.'); }
  };

  let current = null;            // the chat on screen, or null for a new one
  let temporary = false;         // the next chat is a temporary one
  let files = [], renaming = null, editing = null;
  const live = new Map();        // chat id -> { node, stop } while a reply is being written

  const path = c => {
    const out = []; let n = c.nodes.top;
    while (n.kids.length) { const id = n.kids[Math.min(n.at || 0, n.kids.length - 1)], parent = n; n = c.nodes[id]; out.push({ id, n, parent }); }
    return out;
  };
  const addNode = (c, parent, node) => {
    const id = newId(); c.nodes[id] = { kids: [], at: 0, ...node };
    parent.kids.push(id); parent.at = parent.kids.length - 1; return c.nodes[id];
  };

  /* ---------- Notices ---------- */
  let toastTimer = 0;
  const toast = (text, undo) => {
    $('toastText').textContent = text; $('undo').hidden = !undo; $('toast').hidden = false;
    $('undo').onclick = () => { $('toast').hidden = true; undo(); };
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('toast').hidden = true; }, undo ? 7000 : 3500);
  };
  const copy = async (text, b) => {
    try { await navigator.clipboard.writeText(text); } catch { return toast('Copying isn’t allowed here.'); }
    if (!b) return toast('Copied');
    const svg = b.querySelector('svg'), done = icon('ok'); svg.replaceWith(done); setTimeout(() => done.replaceWith(svg), 1400);
  };

  /* ---------- Theme, shared with the 4bricks homepage ---------- */
  let theme = ''; try { theme = localStorage.getItem(THEME) || ''; } catch {}
  const showTheme = () => {
    root.dataset.mode = theme || root.dataset.theme || (matchMedia('(prefers-color-scheme:dark)').matches ? 'dark' : 'light');
    document.querySelector('meta[name=theme-color]').content = root.dataset.mode === 'dark' ? '#0b0a09' : '#ffffff';
    for (const b of $('themes').children) b.setAttribute('aria-pressed', String(b.dataset.themeIs === theme));
  };
  for (const b of $('themes').children) b.onclick = () => {
    theme = b.dataset.themeIs;
    try { if (theme) localStorage.setItem(THEME, theme); else localStorage.removeItem(THEME); } catch {}
    showTheme();
  };
  matchMedia('(prefers-color-scheme:dark)').addEventListener('change', showTheme);
  const themeWatch = new MutationObserver(showTheme);
  themeWatch.observe(root, { attributes: true, attributeFilter: ['data-theme'] });

  /* ---------- Formatted text ---------- */
  DOMPurify.addHook('afterSanitizeAttributes', n => {
    if (n.tagName === 'A' && n.hasAttribute('href')) { n.target = '_blank'; n.rel = 'noopener noreferrer'; }
  });
  const format = (box, text) => {
    box.innerHTML = DOMPurify.sanitize(marked.parse(text, { gfm: true }), { FORBID_TAGS: ['style', 'form', 'button', 'textarea', 'select', 'img', 'video', 'audio', 'svg', 'math'], FORBID_ATTR: ['style', 'id', 'name'] });
    for (const code of box.querySelectorAll('pre>code')) {
      const lang = (code.className.match(/language-([\w+#.-]+)/) || [])[1] || '', raw = code.textContent;
      if (hljs.getLanguage(lang)) code.innerHTML = hljs.highlight(raw, { language: lang, ignoreIllegals: true }).value;
      const b = el('button', '', icon('copy'), 'Copy'); b.type = 'button'; b.onclick = () => copy(raw, b);
      const pre = code.parentElement, wrap = el('div', 'code', el('div', '', el('span', '', lang || 'text'), b));
      pre.replaceWith(wrap); wrap.append(pre);
    }
    for (const t of box.querySelectorAll('table')) { const w = el('div', 'scroll'); t.replaceWith(w); w.append(t); }
  };

  /* ---------- Sidebar ---------- */
  const showSide = () => {
    const mini = prefs.mini && !small();
    document.body.classList.toggle('mini', mini);
    const label = mini ? 'Open sidebar' : 'Close sidebar';
    $('fold').setAttribute('aria-label', label); $('fold').title = label + ' (Ctrl+Shift+S)';
  };
  const drawer = open => document.body.classList.toggle('drawer', open);
  const toggleSide = () => { if (small()) drawer(!document.body.classList.contains('drawer')); else { prefs.mini = !prefs.mini; savePrefs(); showSide(); } };
  $('fold').onclick = toggleSide;
  $('menuBtn').onclick = () => { drawer(true); $('fold').focus(); };
  $('scrim').onclick = () => drawer(false);
  addEventListener('resize', showSide);

  const groupOf = c => {
    if (c.pinned) return 'Pinned';
    const day = new Date(); day.setHours(0, 0, 0, 0);
    const days = Math.ceil((day - c.time) / 864e5);
    return days <= 0 ? 'Today' : days === 1 ? 'Yesterday' : days <= 7 ? 'Previous 7 days' : days <= 30 ? 'Previous 30 days' : 'Older';
  };
  const drawList = () => {
    const sorted = [...chats].sort((a, b) => !!b.pinned - !!a.pinned || b.time - a.time), out = [];
    let group = '', ul;
    for (const c of sorted) {
      if (groupOf(c) !== group) { group = groupOf(c); ul = el('ul'); out.push(el('h2', '', group), ul); }
      const li = el('li', c === current ? 'on' : '');
      ul.append(li);
      if (renaming === c.id) {
        const input = el('input'); input.id = 'newName'; input.value = c.title; input.setAttribute('aria-label', 'Chat name');
        let done = false;
        const end = keep => { if (done) return; done = true; if (keep && input.value.trim()) c.title = input.value.trim(); renaming = null; save(); drawList(); showTitle(); };
        input.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) end(true); if (e.key === 'Escape') { e.stopPropagation(); end(false); } };
        input.onblur = () => end(true);
        li.append(input); continue;
      }
      const open = el('button', 'open', c.title); open.type = 'button'; open.title = c.title;
      if (c === current) open.setAttribute('aria-current', 'true');
      open.onclick = () => go(c);
      const more = btn('opts', 'Options for ' + c.title, 'dots', () => chatMenu(c, more));
      li.append(open, more);
    }
    $('list').replaceChildren(...(out.length ? out : [el('p', 'none', 'Your chats will show here.')]));
  };

  /* ---------- Menus ---------- */
  let opener = null;
  const closeMenus = () => { $('models').hidden = $('menu').hidden = true; $('pick').setAttribute('aria-expanded', 'false'); };
  const place = (menu, by, items) => {
    const same = !menu.hidden && opener === by; closeMenus(); if (same) return;
    opener = by; menu.replaceChildren(...items); menu.hidden = false;
    const r = by.getBoundingClientRect(), m = menu.getBoundingClientRect();
    menu.style.left = Math.max(12, Math.min(r.left, innerWidth - m.width - 12)) + 'px';
    menu.style.top = Math.max(12, r.bottom + 4 + m.height > innerHeight ? r.top - m.height - 4 : r.bottom + 4) + 'px';
    menu.querySelector('button,a')?.focus({ focusVisible: false });
  };
  const item = (label, pic, run, cls = '') => {
    const b = el('button', 'row ' + cls, icon(pic), el('span', '', label)); b.type = 'button';
    b.onclick = () => { closeMenus(); run(); }; return b;
  };
  const chatMenu = (c, by) => {
    const saved = chats.includes(c);
    place($('menu'), by, [
      ...(saved ? [
        item(c.pinned ? 'Unpin' : 'Pin', 'pin', () => { c.pinned = !c.pinned; save(); drawList(); }),
        item('Rename', 'pen', () => { renaming = c.id; if (small()) drawer(true); else if (prefs.mini) toggleSide(); drawList(); $('newName')?.select(); })] : []),
      item('Copy as text', 'copy', () => copy(asText(c))),
      ...(saved ? [item('Delete', 'bin', () => removeChat(c), 'del')] : []),
    ]);
  };
  const asText = c => `# ${c.title}\n\n` + path(c).map(({ n }) => `**${n.role === 'user' ? 'You' : '4bricks'}:** ${n.text}`).join('\n\n');
  const removeChat = c => {
    live.get(c.id)?.stop(); const wasOpen = current === c;
    chats = chats.filter(x => x !== c); save(); if (wasOpen) go(null); else drawList();
    toast('Chat deleted', () => { chats.push(c); save(); if (wasOpen) go(c); else drawList(); });
  };
  const modelRow = (name, about, on) => {
    const d = el('div', 'model' + (on ? '' : ' off'), el('span', '', el('b', '', name), el('small', '', about)));
    if (on) d.append(icon('ok')); return d;
  };
  $('pick').onclick = () => {
    const link = el('a', 'row', icon('out'), el('span', '', 'Follow on Hugging Face')); link.href = 'https://huggingface.co/4bricks';
    place($('models'), $('pick'), Replies.connected
      ? [modelRow('4bricks', 'Trained from scratch by 4bricks.', true), link]
      : [modelRow('Built-in answers', 'A few fixed answers about 4bricks. This is not an AI.', true),
        modelRow('First 4bricks model', 'Not released yet.', false), link]);
    $('pick').setAttribute('aria-expanded', String(!$('models').hidden));
  };
  $('more').onclick = () => chatMenu(current, $('more'));
  document.addEventListener('pointerdown', e => { if (!e.target.closest('.menu') && !opener?.contains(e.target)) closeMenus(); });
  $('list').addEventListener('scroll', closeMenus);

  /* ---------- Conversation ---------- */
  const fileChip = (name, remove) => {
    const f = el('div', 'file', icon('doc'), el('span', '', name));
    if (remove) f.append(btn('', 'Remove ' + name, 'x', remove));
    return f;
  };
  const versions = (c, parent) => {
    if (parent.kids.length < 2) return [];
    const step = d => { parent.at += d; save(); drawChat(true); }, busy = live.has(c.id);
    const back = btn('', 'Previous version', 'left', () => step(-1)), next = btn('', 'Next version', 'right', () => step(1));
    back.disabled = busy || parent.at === 0; next.disabled = busy || parent.at === parent.kids.length - 1;
    return [back, el('span', 'n', `${parent.at + 1}/${parent.kids.length}`), next];
  };
  const userView = (c, { id, n, parent }) => {
    const box = el('div', 'user');
    if (n.files?.length) box.append(el('div', 'files', ...n.files.map(f => fileChip(f.name))));
    if (editing === id) {
      box.classList.add('editing');
      const area = el('textarea'); area.id = 'editText'; area.value = n.text; area.setAttribute('aria-label', 'Edit message');
      const ok = el('button', 'btn main', 'Send'), no = el('button', 'btn', 'Cancel'); ok.type = no.type = 'button';
      const end = () => { editing = null; drawChat(true); };
      const send = () => {
        const text = area.value.trim(); if (!text || live.has(c.id)) return;
        editing = null; ask(c, addNode(c, parent, { role: 'user', text, files: n.files }));
      };
      const size = () => { area.style.height = '0'; area.style.height = area.scrollHeight + 'px'; ok.disabled = !area.value.trim(); };
      area.oninput = size; no.onclick = end; ok.onclick = send;
      area.onkeydown = e => { if (e.key === 'Escape') { e.stopPropagation(); end(); } if (sends(e)) { e.preventDefault(); send(); } };
      box.append(el('div', 'edit', area, el('div', '', no, ok)));
      requestAnimationFrame(() => { size(); area.focus(); });
      return box;
    }
    if (n.text) box.append(el('div', 'text', n.text));
    const acts = el('div', 'acts', ...versions(c, parent));
    if (n.text) acts.append(btn('', 'Copy', 'copy', e => copy(n.text, e.currentTarget)));
    if (!live.has(c.id)) acts.append(btn('', 'Edit message', 'pen', () => { editing = id; drawChat(true); }));
    box.append(acts); return box;
  };
  // A simple version of the logo: four flat bricks as [x, y, width, height]. Their colors are in chat.css.
  const BRICKS = [[0, 0, 28, 67], [33, 0, 67, 28], [72, 33, 28, 67], [0, 72, 67, 28]];
  const brickLogo = building => {
    const s = document.createElementNS(SVG, 'svg'); s.setAttribute('viewBox', '0 0 100 100'); s.setAttribute('class', building ? 'logo building' : 'logo');
    for (const [x, y, width, height] of BRICKS) {
      const i = document.createElementNS(SVG, 'rect');
      for (const [k, v] of Object.entries({ x, y, width, height, rx: 7 })) i.setAttribute(k, v);
      s.append(i);
    }
    s.setAttribute('role', 'img'); s.setAttribute('aria-label', building ? '4bricks is thinking' : '4bricks'); return s;
  };
  // Once the first words arrive, any brick still in the air lands and the logo stays whole.
  const land = logo => {
    if (!logo.classList.contains('building')) return;
    const now = [...logo.children].map(i => { const { opacity, transform } = getComputedStyle(i); return { opacity, transform }; });
    logo.setAttribute('class', 'logo'); logo.setAttribute('aria-label', '4bricks');
    [...logo.children].forEach((i, k) => i.animate([now[k], { opacity: 1, transform: 'none' }], { duration: 250, easing: 'ease-out' }));
  };
  const botView = (c, { n, parent }) => {
    const writing = live.get(c.id)?.node === n, logo = brickLogo(writing && !n.text);
    const body = el('div', 'md'), box = el('div', 'bot', logo, body);
    if (writing) { live.get(c.id).body = body; drawLive(live.get(c.id)); return box; }
    const inner = el('div'); body.className = ''; inner.className = 'md'; format(inner, n.text); body.append(inner);
    if (n.stopped) body.append(el('p', 'stopped', 'You stopped this reply.'));
    if (n.error) body.append(el('p', 'err', n.error));
    const rate = (label, pic, v) => {
      const b = btn('', label, pic, () => { n.vote = n.vote === v ? 0 : v; save(); good.setAttribute('aria-pressed', String(n.vote === 1)); bad.setAttribute('aria-pressed', String(n.vote === -1)); });
      b.setAttribute('aria-pressed', String(n.vote === v)); return b;
    };
    const good = rate('Good reply', 'good', 1), bad = rate('Bad reply', 'bad', -1);
    const acts = el('div', 'acts', ...versions(c, parent));
    if (n.text) {
      acts.append(btn('', 'Copy', 'copy', e => copy(n.text, e.currentTarget)), good, bad);
      if ('speechSynthesis' in window) {
        const say = btn('', 'Read aloud', 'say', () => {
          const on = speechSynthesis.speaking; speechSynthesis.cancel(); if (on) return;
          const u = new SpeechSynthesisUtterance(inner.innerText); u.lang = 'en'; u.onend = u.onerror = () => say.setAttribute('aria-pressed', 'false');
          say.setAttribute('aria-pressed', 'true'); speechSynthesis.speak(u);
        });
        acts.append(say);
      }
    }
    const again = btn('', 'Try again', 'again', () => { if (!live.has(c.id)) answer(c, parent); }); again.disabled = live.has(c.id);
    acts.append(again); box.append(acts); return box;
  };
  const drawLive = l => { if (l.node.text) { format(l.body, l.node.text); if (l.body.isConnected) land(l.body.previousSibling); } };

  const log = $('log');
  let stick = true;               // follow the newest text unless the reader has scrolled up
  const toEnd = () => { log.scrollTop = log.scrollHeight; };
  const atEnd = () => log.scrollHeight - log.scrollTop - log.clientHeight < 60;
  log.addEventListener('scroll', () => { stick = atEnd(); $('bottom').hidden = stick; });
  $('bottom').onclick = () => { stick = true; toEnd(); };

  const showTitle = () => { document.title = current ? current.title + ' - 4bricks Chat' : '4bricks Chat'; };
  const drawChat = keep => {
    const c = current, at = log.scrollTop;
    $('main').classList.toggle('empty', !c);
    $('more').hidden = !c; $('temp').hidden = !!c && !c.temporary;
    $('temp').disabled = !!c;
    $('temp').setAttribute('aria-pressed', String(c ? !!c.temporary : temporary));
    $('hello').textContent = temporary ? 'Temporary chat' : 'What can I help with?'; $('tempNote').hidden = !temporary;
    $('hint').textContent = Replies.connected ? '4bricks can make mistakes. Check important information.' : 'No 4bricks model is released yet, so replies are built in.';
    showTitle(); showSend();
    $('msgs').replaceChildren(...(c ? path(c).map(m => (m.n.role === 'user' ? userView : botView)(c, m)) : []));
    if (keep) log.scrollTop = at; else { stick = true; toEnd(); }
    $('bottom').hidden = !c || atEnd();
  };
  const go = c => {
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    current = c; editing = null; temporary = false; drawer(false); closeMenus();
    const hash = c && !c.temporary ? '#' + c.id : '';
    if (location.hash !== hash) history.replaceState(null, '', hash || location.pathname + location.search);
    drawList(); drawChat(); if (!small()) $('draft').focus();
  };
  $('new').onclick = $('newTop').onclick = () => go(null);
  $('temp').onclick = () => { temporary = !temporary; drawChat(); $('draft').focus(); };
  addEventListener('hashchange', () => { const c = chats.find(x => '#' + x.id === location.hash); if (c && c !== current) go(c); });

  /* ---------- Asking and answering ---------- */
  const forModel = m => ({
    role: m.role,
    content: [m.text, ...(m.files || []).map(f => `File ${f.name}:\n${f.text}`)].filter(Boolean).join('\n\n'),
  });
  const ask = (c, node) => { c.time = Date.now(); drawList(); return answer(c, node); };
  const answer = async (c, question) => {
    const history = [];
    for (const { n } of path(c)) { history.push(forModel(n)); if (n === question) break; }
    const node = addNode(c, question, { role: 'assistant', text: '' }), ctrl = new AbortController();
    const l = { node, stop: () => ctrl.abort(), body: null };
    live.set(c.id, l); save(); drawChat();
    let due = false;
    const paint = () => { due = false; if (current === c && live.get(c.id) === l) { drawLive(l); if (stick) toEnd(); else $('bottom').hidden = false; } };
    try {
      for await (const piece of Replies.stream(history, ctrl.signal)) {
        node.text += piece; if (!due) { due = true; requestAnimationFrame(paint); }
      }
    } catch (e) {
      if (ctrl.signal.aborted) node.stopped = true;
      else node.error = e instanceof TypeError ? 'The model server can’t be reached. Check your connection and try again.' : e.message;
    }
    live.delete(c.id); save();
    if (current === c) drawChat(!stick);
  };

  /* ---------- Message box ---------- */
  const draft = $('draft');
  const showSend = () => {
    const busy = !!current && live.has(current.id), b = $('send');
    b.disabled = !busy && !draft.value.trim() && !files.length;
    b.setAttribute('aria-label', busy ? 'Stop' : 'Send'); b.title = busy ? 'Stop' : 'Send';
    b.replaceChildren(icon(busy ? 'stop' : 'up'));
  };
  const fit = () => { draft.style.height = '38px'; draft.style.height = Math.min(220, draft.scrollHeight) + 'px'; showSend(); };
  const setDraft = text => { draft.value = prefs.draft = text; savePrefs(); fit(); };
  const sends = e => e.key === 'Enter' && !e.isComposing && (prefs.enterSends ? !e.shiftKey : e.ctrlKey || e.metaKey);
  draft.oninput = () => { prefs.draft = draft.value; savePrefs(); fit(); };
  draft.onkeydown = e => { if (sends(e)) { e.preventDefault(); if (!current || !live.has(current.id)) submit(); } };
  $('form').querySelector('.box').onclick = e => { if (!e.target.closest('button,textarea')) draft.focus(); };
  const submit = text => {
    text = (text ?? draft.value).trim(); if (!text && !files.length) return;
    let c = current;
    if (!c) {
      c = { id: newId(), title: (text || files[0].name).split('\n')[0].slice(0, 60), time: Date.now(), nodes: { top: { kids: [], at: 0 } } };
      if (temporary) c.temporary = true; else { chats.push(c); history.replaceState(null, '', '#' + c.id); }
      current = c; temporary = false;
    }
    const last = path(c).at(-1)?.n || c.nodes.top, node = addNode(c, last, { role: 'user', text, files });
    files = []; drawFiles(); setDraft(''); editing = null; ask(c, node);
  };
  $('form').onsubmit = e => { e.preventDefault(); if (current && live.has(current.id)) live.get(current.id).stop(); else submit(); };

  const drawFiles = () => {
    $('files').hidden = !files.length;
    $('files').replaceChildren(...files.map((f, i) => fileChip(f.name, () => { files.splice(i, 1); drawFiles(); })));
    fit();
  };
  const addFiles = async list => {
    for (const f of list) {
      if (f.size > 100000) { toast(`${f.name} is too big. The limit is 100 KB.`); continue; }
      const text = await f.text();
      if (text.includes('\0') || text.includes('\ufffd')) { toast(`${f.name} isn’t a text file. Only text files work for now.`); continue; }
      files.push({ name: f.name, text });
    }
    drawFiles(); draft.focus();
  };
  $('add').onclick = () => $('pickFile').click();
  $('pickFile').onchange = async e => { await addFiles([...e.target.files]); e.target.value = ''; };
  $('main').addEventListener('dragover', e => e.preventDefault());
  $('main').addEventListener('drop', e => { if (e.dataTransfer.files.length) { e.preventDefault(); addFiles([...e.dataTransfer.files]); } });

  const ideas = ['What does “from scratch” mean?', 'How is a model trained?', 'Show me a tiny training loop', 'Which models are released?'];
  $('ideas').append(...ideas.map((text, i) => {
    const tile = el('i'); tile.style.background = `var(--c${i + 1})`;
    const b = el('button', '', tile, text); b.type = 'button'; b.onclick = () => submit(text); return b;
  }));

  /* ---------- Search ---------- */
  const find = () => {
    const q = $('query').value.trim().toLowerCase();
    const hits = [...chats].sort((a, b) => b.time - a.time)
      .map(c => ({ c, line: q ? path(c).map(m => m.n.text).find(t => t.toLowerCase().includes(q)) : '' }))
      .filter(h => !q || h.line || h.c.title.toLowerCase().includes(q));
    $('hits').replaceChildren(...hits.map(({ c, line }) => {
      const b = el('button', 'row', c.title); b.type = 'button';
      if (line && line !== c.title) { const at = Math.max(0, line.toLowerCase().indexOf(q) - 30); b.append(el('small', '', (at ? '…' : '') + line.slice(at, at + 120))); }
      b.onclick = () => { $('finder').close(); go(c); }; return b;
    }));
    if (!hits.length) $('hits').append(el('p', 'none', q ? 'No chats match.' : 'You have no chats yet.'));
  };
  const openFind = () => { drawer(false); closeMenus(); $('query').value = ''; find(); if (!$('finder').open) $('finder').showModal(); $('query').focus(); };
  $('search').onclick = openFind; $('query').oninput = find;
  $('query').onkeydown = e => { if (e.key === 'Enter') $('hits').querySelector('button')?.click(); };

  /* ---------- Settings ---------- */
  let sure = false;
  const showSettings = () => {
    sure = false; $('wipe').textContent = 'Delete all'; $('enterSends').checked = prefs.enterSends;
    $('count').textContent = `${chats.length} saved in this browser only.`; $('export').disabled = $('wipe').disabled = !chats.length;
  };
  $('gear').onclick = () => { drawer(false); showSettings(); $('settings').showModal(); };
  $('enterSends').onchange = e => { prefs.enterSends = e.target.checked; savePrefs(); };
  $('export').onclick = () => {
    const a = el('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ app: '4bricks-chat', chats }, null, 1)], { type: 'application/json' }));
    a.download = '4bricks-chats.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  $('import').onclick = () => $('importFile').click();
  $('importFile').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    let list = []; try { list = JSON.parse(await f.text()).chats.filter(valid); } catch {}
    e.target.value = '';
    const have = new Set(chats.map(c => c.id)), fresh = list.filter(c => !have.has(c.id));
    chats.push(...fresh); save(); drawList(); showSettings();
    toast(fresh.length ? `Added ${fresh.length} ${fresh.length === 1 ? 'chat' : 'chats'}.` : list.length ? 'Those chats are already here.' : 'That file has no 4bricks chats in it.');
  };
  $('wipe').onclick = () => {
    if (!sure) { sure = true; $('wipe').textContent = 'Really delete all?'; return; }
    for (const l of live.values()) l.stop();
    chats = []; save(); $('settings').close(); go(null); toast('All chats deleted');
  };
  for (const d of document.querySelectorAll('dialog')) {
    d.onclick = e => { if (e.target === d) d.close(); };
    d.querySelector('[data-close]').onclick = () => d.close();
  }

  /* ---------- Keyboard and other tabs ---------- */
  addEventListener('keydown', e => {
    const mod = e.ctrlKey || e.metaKey, key = e.key.toLowerCase();
    if (mod && !e.shiftKey && key === 'k') { e.preventDefault(); openFind(); }
    if (mod && e.shiftKey && key === 'o') { e.preventDefault(); go(null); }
    if (mod && e.shiftKey && key === 's') { e.preventDefault(); toggleSide(); }
    if (e.key === 'Escape' && !document.querySelector('dialog[open]')) {
      if (!$('models').hidden || !$('menu').hidden) { closeMenus(); opener?.focus(); }
      else if (document.body.classList.contains('drawer')) drawer(false);
      else if (current) live.get(current.id)?.stop();
    }
  });
  addEventListener('storage', e => {
    if (e.key === THEME) { theme = e.newValue || ''; showTheme(); }
    if (e.key !== CHATS || live.size || editing || renaming) return;
    const id = current?.id, temp = current?.temporary; chats = load();
    if (!temp && id) { current = chats.find(c => c.id === id) || null; drawChat(true); }
    drawList();
  });
  addEventListener('pagehide', () => { if (live.size) save(); });

  draft.value = prefs.draft;
  current = chats.find(c => '#' + c.id === location.hash) || null;
  showTheme(); showSide(); drawList(); drawFiles(); drawChat();
  if (!small()) draft.focus();
}
