/* 知图 · 前端核心：状态、接口、图标、空间导航（方向键 / 确认键 / 返回键） */
(function () {
  'use strict';

  var ZT = window.ZT = window.ZT || {};

  // ---------------- 本地存储 ----------------
  function lsGet(k) {
    try { return window.localStorage.getItem(k); } catch (e) { return null; }
  }
  function lsSet(k, v) {
    try { window.localStorage.setItem(k, v); } catch (e) { /* ignore */ }
  }

  ZT.state = {
    meta: null,
    summary: null,
    profileId: lsGet('zhitu.profile') || null,
    tv: lsGet('zhitu.tv') === '1',
    session: null,
    route: null
  };

  // ---------------- 基础工具 ----------------
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  ZT.esc = esc;

  ZT.$ = function (sel, root) { return (root || document).querySelector(sel); };
  ZT.$$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  ZT.typeLabel = function (t) {
    return ({ conceptual: '概念', procedural: '方法', reasoning: '推理', application: '应用', modeling: '建模' })[t] || '知识';
  };
  ZT.typeLong = function (t) {
    return ({ conceptual: '概念理解', procedural: '方法步骤', reasoning: '推理证明', application: '实际应用', modeling: '建模实践' })[t] || '知识点';
  };
  ZT.diffLabel = function (d) {
    return ({ basic: '基础', standard: '标准', advanced: '进阶', challenge: '挑战' })[d] || '基础';
  };
  ZT.statusLabel = function (s) {
    return ({ mastered: '已掌握', weak: '待巩固', learning: '学习中', new: '未开始' })[s] || '未开始';
  };
  ZT.qtypeLabel = function (t) {
    return ({ choice: '选择题', numeric: '填空题', short: '简答题', self: '开放题' })[t] || '题目';
  };

  ZT.timeAgo = function (ts) {
    var diff = Date.now() - ts;
    if (diff < 60 * 1000) return '刚刚';
    if (diff < 3600 * 1000) return Math.floor(diff / 60000) + ' 分钟前';
    if (diff < 24 * 3600 * 1000) return Math.floor(diff / 3600000) + ' 小时前';
    if (diff < 7 * 24 * 3600 * 1000) return Math.floor(diff / 86400000) + ' 天前';
    var d = new Date(ts);
    return (d.getMonth() + 1) + '月' + d.getDate() + '日';
  };

  // ---------------- 图标 ----------------
  var ICONS = {
    logo: '<svg viewBox="0 0 40 40" width="36" height="36" aria-hidden="true"><rect width="40" height="40" rx="11" fill="currentColor"/><g fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round"><path d="M20 11v18M20 15l-7 5M20 15l7 5M13 20v5M27 20v5"/></g><g fill="#fff"><circle cx="20" cy="10" r="3"/><circle cx="12" cy="26" r="3"/><circle cx="28" cy="26" r="3"/></g></svg>',
    arrowLeft: '<svg viewBox="0 0 24 24" width="1.15em" height="1.15em" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
    arrowRight: '<svg viewBox="0 0 24 24" width="1.1em" height="1.1em" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>',
    check: '<svg viewBox="0 0 24 24" width="1.1em" height="1.1em" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.2 4.2L19 6.8"/></svg>',
    cross: '<svg viewBox="0 0 24 24" width="1.1em" height="1.1em" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    search: '<svg viewBox="0 0 24 24" width="1.1em" height="1.1em" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>',
    tv: '<svg viewBox="0 0 24 24" width="1.15em" height="1.15em" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="12" rx="2"/><path d="M8 21h8M12 17v4"/></svg>',
    trash: '<svg viewBox="0 0 24 24" width="1.1em" height="1.1em" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M9 7V5h6v2M6 7l1 13h10l1-13"/></svg>',
    refresh: '<svg viewBox="0 0 24 24" width="1.1em" height="1.1em" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 10-2.3 5.7"/><path d="M20 5v6h-6"/></svg>',
    play: '<svg viewBox="0 0 24 24" width="1.1em" height="1.1em" fill="currentColor" aria-hidden="true"><path d="M7 5l12 7-12 7z"/></svg>',
    flame: '<svg viewBox="0 0 24 24" width="1.1em" height="1.1em" fill="currentColor" aria-hidden="true"><path d="M12 2c1 4 5 5.5 5 10a5 5 0 01-10 0c0-1.8.7-3 1.6-4.2.3 1.2.9 1.7 1.5 2.1C10.4 7 11 4.4 12 2z"/></svg>',
    fullscreen: '<svg viewBox="0 0 24 24" width="1.1em" height="1.1em" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
    download: '<svg viewBox="0 0 24 24" width="1.1em" height="1.1em" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11"/><path d="M7.5 11l4.5 4.5 4.5-4.5"/><path d="M5 19.5h14"/></svg>'
  };
  ZT.icon = function (name) { return ICONS[name] || ''; };

  // ---------------- 接口 ----------------
  ZT.api = function (method, path, body) {
    return new Promise(function (resolve, reject) {
      var xhr = new XMLHttpRequest();
      xhr.open(method, path, true);
      xhr.timeout = 30000;
      if (body !== undefined) xhr.setRequestHeader('Content-Type', 'application/json');
      xhr.onload = function () {
        var data = {};
        try { data = xhr.responseText ? JSON.parse(xhr.responseText) : {}; } catch (e) { data = {}; }
        if (xhr.status >= 200 && xhr.status < 300) resolve(data);
        else {
          var msg = (data && data.error && data.error.message) || ('请求失败（' + xhr.status + '）');
          var err = new Error(msg);
          err.code = data && data.error && data.error.code;
          err.status = xhr.status;
          reject(err);
        }
      };
      xhr.onerror = function () { reject(new Error('连接不上服务，请确认知图服务正在运行')); };
      xhr.ontimeout = function () { reject(new Error('请求超时，请检查网络后再试')); };
      xhr.send(body !== undefined ? JSON.stringify(body) : null);
    });
  };

  var cache = { meta: null, subjects: {}, topics: {} };

  ZT.fetchMeta = function (force) {
    if (ZT.state.meta && !force) return Promise.resolve(ZT.state.meta);
    if (cache.meta && !force) { ZT.state.meta = cache.meta; return Promise.resolve(cache.meta); }
    return ZT.api('GET', '/api/meta').then(function (meta) {
      cache.meta = meta;
      ZT.state.meta = meta;
      return meta;
    });
  };
  ZT.fetchSubject = function (code) {
    if (cache.subjects[code]) return Promise.resolve(cache.subjects[code]);
    return ZT.api('GET', '/api/subjects/' + encodeURIComponent(code)).then(function (data) {
      cache.subjects[code] = data;
      return data;
    });
  };
  ZT.fetchTopic = function (id) {
    if (cache.topics[id]) return Promise.resolve(cache.topics[id]);
    return ZT.api('GET', '/api/topics/' + encodeURIComponent(id)).then(function (data) {
      cache.topics[id] = data;
      return data;
    });
  };
  ZT.fetchSummary = function () {
    var pid = ZT.state.profileId;
    if (!pid) return Promise.resolve(null);
    return ZT.api('GET', '/api/profiles/' + encodeURIComponent(pid) + '/summary').then(function (s) {
      ZT.state.summary = s;
      ZT.state.profileId = s.profile.id;
      lsSet('zhitu.profile', s.profile.id);
      ZT.renderChrome();
      return s;
    }).catch(function () { return null; });
  };
  ZT.fetchProgress = function (subject) {
    var pid = ZT.state.profileId;
    return ZT.api('GET', '/api/profiles/' + encodeURIComponent(pid) + '/progress?subject=' + encodeURIComponent(subject))
      .then(function (d) { return d.statuses || {}; });
  };

  ZT.subjectMeta = function (code) {
    var meta = ZT.state.meta;
    if (!meta) return { name: code, color: '#0f6b5e', tint: '#e3f2ee', short: '学', code: code };
    for (var i = 0; i < meta.subjects.length; i++) {
      if (meta.subjects[i].code === code) return meta.subjects[i];
    }
    return { name: code, color: '#0f6b5e', tint: '#e3f2ee', short: '学', code: code };
  };

  // ---------------- 顶栏 / 提示 ----------------
  ZT.renderChrome = function () {
    var s = ZT.state.summary;
    var nameEl = document.getElementById('user-name');
    var avEl = document.getElementById('user-avatar');
    var dot = document.getElementById('nav-wrong-dot');
    if (s && s.profile) {
      if (nameEl) nameEl.textContent = s.profile.name;
      if (avEl) {
        avEl.textContent = String(s.profile.name || '学').slice(0, 1);
        avEl.style.background = s.profile.color || '#0f6b5e';
      }
      if (dot) dot.hidden = !(s.stats && s.stats.activeWrong > 0);
    }
    var tvBtn = document.getElementById('btn-tv');
    if (tvBtn) tvBtn.className = 'tvbtn f' + (ZT.state.tv ? ' on' : '');
    var tvLabel = document.getElementById('btn-tv-label');
    if (tvLabel) tvLabel.textContent = ZT.state.tv ? '大屏已开' : '大屏模式';
  };

  ZT.setTV = function (on) {
    ZT.state.tv = !!on;
    document.documentElement.className = on ? 'tv' : '';
    lsSet('zhitu.tv', on ? '1' : '0');
    ZT.renderChrome();
    if (ZT.onTvChange) ZT.onTvChange();
  };

  ZT.toggleTV = function () {
    ZT.setTV(!ZT.state.tv);
    ZT.toast(ZT.state.tv ? '已切换到大屏模式：字号和按钮更大，适合电视遥控器' : '已切回标准模式', 'ok');
  };

  var toastTimer = null;
  ZT.toast = function (msg, type) {
    var el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.className = 'toast show ' + (type || '');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.className = 'toast'; }, 3200);
  };

  // ---------------- 路由 ----------------
  ZT.parseHash = function () {
    var raw = (location.hash || '#/').replace(/^#/, '');
    var qi = raw.indexOf('?');
    var query = {};
    if (qi !== -1) {
      raw.slice(qi + 1).split('&').forEach(function (kv) {
        var p = kv.split('=');
        if (p[0]) query[decodeURIComponent(p[0])] = decodeURIComponent(p[1] || '');
      });
      raw = raw.slice(0, qi);
    }
    var parts = raw.split('/').filter(Boolean).map(function (x) {
      try { return decodeURIComponent(x); } catch (e) { return x; }
    });
    if (!parts.length) return { name: 'home', parts: parts, query: query };
    if (parts[0] === 's' && parts[1]) return { name: 'subject', code: parts[1], grade: parts[2] || null, parts: parts, query: query };
    if (parts[0] === 'paper' && parts[1]) return { name: 'paper', code: parts[1], grade: parts[2] || null, parts: parts, query: query };
    if (parts[0] === 't' && parts[1]) return { name: 'topic', id: parts[1], parts: parts, query: query };
    if (parts[0] === 'study') return { name: 'study', parts: parts, query: query };
    if (parts[0] === 'print' && parts[1]) return { name: 'print', sessionId: parts[1], parts: parts, query: query };
    if (parts[0] === 'wrong') return { name: 'wrong', parts: parts, query: query };
    if (parts[0] === 'me') return { name: 'me', parts: parts, query: query };
    if (parts[0] === 'search') return { name: 'search', q: parts[1] || query.q || '', parts: parts, query: query };
    return { name: 'home', parts: parts, query: query };
  };

  ZT.go = function (hash) {
    if (location.hash === hash) { ZT.render(); return; }
    location.hash = hash;
  };

  ZT.goBack = function () {
    var r = ZT.state.route;
    if (r && r.name === 'study') {
      ZT.exitStudy();
      return;
    }
    if (window.history && window.history.length > 1) window.history.back();
    else ZT.go('#/');
  };

  ZT.highlightNav = function () {
    var r = ZT.state.route || { name: 'home' };
    var map = { home: 'home', subject: 'home', paper: 'home', topic: 'home', search: 'home', study: 'home', print: 'home', wrong: 'wrong', me: 'me' };
    ZT.$$('.navlink').forEach(function (a) {
      a.classList.toggle('active', a.getAttribute('data-nav') === map[r.name]);
    });
  };

  // ---------------- 空间导航（电视遥控器 / 键盘方向键） ----------------
  function isTextInput(el) {
    if (!el) return false;
    var tag = el.tagName;
    if (tag === 'TEXTAREA') return true;
    if (tag === 'INPUT') {
      var t = (el.getAttribute('type') || 'text').toLowerCase();
      return ['text', 'search', 'number', 'tel', 'email', 'password', 'url'].indexOf(t) !== -1;
    }
    return el.isContentEditable === true;
  }

  function getFocusables() {
    var mainEl = document.getElementById('main');
    return ZT.$$('.f').filter(function (el) {
      if (el.disabled) return false;
      if (el.getAttribute('aria-hidden') === 'true') return false;
      if (el.closest && el.closest('[hidden]')) return false;
      var r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) return false;
      var style = window.getComputedStyle(el);
      if (style.visibility === 'hidden' || style.display === 'none') return false;
      return true;
    }).sort(function (a, b) {
      // 主内容区优先（初始聚焦时用）
      var am = mainEl && mainEl.contains(a) ? 0 : 1;
      var bm = mainEl && mainEl.contains(b) ? 0 : 1;
      return am - bm;
    });
  }

  function focusEl(el) {
    if (!el) return;
    try { el.focus({ preventScroll: true }); } catch (e) { try { el.focus(); } catch (e2) { /* ignore */ } }
    try {
      el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'auto' });
    } catch (e3) {
      try { el.scrollIntoView(false); } catch (e4) { /* ignore */ }
    }
  }
  ZT.focusEl = focusEl;

  ZT.focusInitial = function () {
    var mainEl = document.getElementById('main');
    if (!mainEl) return;
    var target = mainEl.querySelector('[data-autofocus]') || mainEl.querySelector('.f');
    if (target) focusEl(target);
    else { try { mainEl.focus(); } catch (e) { /* ignore */ } }
  };

  function moveFocus(dir) {
    var list = getFocusables();
    if (!list.length) return false;
    var cur = document.activeElement;
    if (!cur || list.indexOf(cur) === -1) { focusEl(list[0]); return true; }
    var cr = cur.getBoundingClientRect();
    var ccx = cr.left + cr.width / 2, ccy = cr.top + cr.height / 2;
    var best = null, bestScore = Infinity;
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      if (el === cur) continue;
      // 不跳到被聚焦元素的内部子元素（按包含关系）
      if (el.contains(cur) || cur.contains(el)) continue;
      var r = el.getBoundingClientRect();
      var ecx = r.left + r.width / 2, ecy = r.top + r.height / 2;
      var dx = Math.abs(ecx - ccx), dy = Math.abs(ecy - ccy);
      var score;
      if (dir === 'right') {
        if (r.left < cr.right - 10) continue;
        score = Math.max(0, r.left - cr.right) + dy * 2.6;
      } else if (dir === 'left') {
        if (r.right > cr.left + 10) continue;
        score = Math.max(0, cr.left - r.right) + dy * 2.6;
      } else if (dir === 'down') {
        if (r.top < cr.bottom - 12) continue;
        score = Math.max(0, r.top - cr.bottom) + dx * 2.6;
      } else {
        if (r.bottom > cr.top + 12) continue;
        score = Math.max(0, cr.top - r.bottom) + dx * 2.6;
      }
      if (score < bestScore - 0.01) { bestScore = score; best = el; }
    }
    if (best) { focusEl(best); return true; }
    return false;
  }
  ZT.moveFocus = moveFocus;

  function keyName(e) {
    if (e.key) return e.key;
    var k = e.keyCode || e.which;
    return ({ 37: 'ArrowLeft', 38: 'ArrowUp', 39: 'ArrowRight', 40: 'ArrowDown', 13: 'Enter', 8: 'Backspace', 27: 'Escape' })[k] || '';
  }

  document.addEventListener('keydown', function (e) {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    var key = keyName(e);
    var dirs = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
    var active = document.activeElement;
    var inInput = isTextInput(active);

    if (dirs[key]) {
      if (inInput && (key === 'ArrowLeft' || key === 'ArrowRight')) return; // 输入框内左右移动光标
      var moved = moveFocus(dirs[key]);
      if (moved) e.preventDefault();
      return;
    }
    if (key === 'Enter') {
      if (inInput) return; // 输入框自己的 Enter 处理
      if (active && active.classList && active.classList.contains('f')) {
        e.preventDefault();
        active.click();
      }
      return;
    }
    if (key === 'Escape' || key === 'Backspace' || key === 'GoBack' || key === 'BrowserBack') {
      if (inInput) {
        if (key === 'Backspace') return; // 输入框里退格是删字
        active.blur();
        e.preventDefault();
        return;
      }
      e.preventDefault();
      ZT.goBack();
    }
  }, false);

  ZT.isTextInput = isTextInput;

  // ---------------- 渲染入口 ----------------
  ZT.render = function () {
    var r = ZT.parseHash();
    ZT.state.route = r;
    ZT.highlightNav();
    var mainEl = document.getElementById('main');
    if (!mainEl) return;
    var seq = ZT._renderSeq = (ZT._renderSeq || 0) + 1;

    var task;
    try {
      if (r.name === 'home') task = ZT.viewHome();
      else if (r.name === 'subject') task = ZT.viewSubject(r.code, r.grade);
      else if (r.name === 'paper') task = ZT.viewPaper(r.code, r.grade);
      else if (r.name === 'topic') task = ZT.viewTopic(r.id);
      else if (r.name === 'study') task = ZT.viewStudy();
      else if (r.name === 'print') task = ZT.viewPrint(r.sessionId);
      else if (r.name === 'wrong') task = ZT.viewWrong();
      else if (r.name === 'me') task = ZT.viewMe();
      else if (r.name === 'search') task = ZT.viewSearch(r.q);
      else task = ZT.viewHome();
    } catch (err) {
      task = Promise.reject(err);
    }

    Promise.resolve(task).then(function (html) {
      if (seq !== ZT._renderSeq) return;
      mainEl.innerHTML = html;
      if (r.name !== 'study') window.scrollTo(0, 0);
      if (ZT.afterRender) ZT.afterRender(r);
      ZT.focusInitial();
    }).catch(function (err) {
      if (seq !== ZT._renderSeq) return;
      mainEl.innerHTML = '<div class="panel error-panel"><h2>页面加载失败</h2><p>' + esc(err && err.message || '未知错误') + '</p><div class="actions"><a class="btn f" href="#/" data-autofocus>回到首页</a><button class="btn ghost f" type="button" onclick="location.reload()">重新加载</button></div></div>';
      ZT.focusInitial();
    });
  };

})();
