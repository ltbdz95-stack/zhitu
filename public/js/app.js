/* 知图 · 应用入口：交互动作、个人档案、启动 */
(function () {
  'use strict';

  var ZT = window.ZT;

  function closestAttr(node, attr) {
    while (node && node !== document) {
      if (node.getAttribute && node.hasAttribute && node.hasAttribute(attr)) return node;
      node = node.parentNode;
    }
    return null;
  }

  function createProfile() {
    var input = document.getElementById('new-prof-name');
    var name = input ? String(input.value || '').trim() : '';
    if (!name) {
      ZT.toast('先给新档案起个名字', 'warn');
      if (input) ZT.focusEl(input);
      return;
    }
    ZT.api('POST', '/api/profiles', { name: name, color: ZT._newColor }).then(function (res) {
      var pid = res.profile.id;
      ZT.state.profileId = pid;
      try { window.localStorage.setItem('zhitu.profile', pid); } catch (e) { /* ignore */ }
      return ZT.fetchSummary();
    }).then(function () {
      ZT._newColor = null;
      ZT.toast('已新建并切换到「' + ZT.state.summary.profile.name + '」的档案', 'ok');
      ZT.render();
    }).catch(function (err) {
      ZT.toast(err.message || '新建档案失败', 'bad');
    });
  }

  function toggleFullscreen() {
    var doc = document;
    var el = doc.documentElement;
    var isFs = doc.fullscreenElement || doc.webkitFullscreenElement;
    try {
      if (!isFs) {
        var req = el.requestFullscreen || el.webkitRequestFullscreen;
        if (req) {
          var p = req.call(el);
          if (p && p.catch) p.catch(function () { ZT.toast('当前浏览器不支持全屏，可以用电视浏览器的全屏功能', 'warn'); });
        } else ZT.toast('当前浏览器不支持全屏', 'warn');
      } else {
        var exit = doc.exitFullscreen || doc.webkitExitFullscreen;
        if (exit) exit.call(doc);
      }
    } catch (e) {
      ZT.toast('全屏切换失败', 'warn');
    }
  }

  function toggleTvFromUi() {
    ZT.toggleTV();
    if (ZT.state.route && (ZT.state.route.name === 'me')) ZT.render();
  }

  var actions = {
    'scroll-subjects': function () {
      var el = document.getElementById('subjects');
      if (el) {
        try { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) { el.scrollIntoView(); }
      }
      var first = document.querySelector('.subj-card');
      if (first) setTimeout(function () { ZT.focusEl(first); }, 260);
    },
    'resume-last': function () {
      var sum = ZT.state.summary;
      var last = sum && sum.lastStudy;
      if (!last || !last.mode) { ZT.toast('还没有可以继续的学习记录', 'warn'); return; }
      if (last.mode === 'diagnose' && last.targetId) ZT.startSession({ mode: 'diagnose', targetId: last.targetId });
      else if (last.mode === 'paper' && last.paperItems && last.paperItems.length) ZT.startSession({ mode: 'paper', items: last.paperItems });
      else if (last.mode === 'practice') ZT.startSession({ mode: 'practice', subject: last.subject || 'math', grade: last.gradeName || last.grade || null, targetId: last.targetId || null });
      else ZT.startSession({ mode: 'review', subject: last.subject || null });
    },
    'practice-grade': function (el) {
      ZT.startSession({ mode: 'practice', subject: el.getAttribute('data-subject'), grade: el.getAttribute('data-grade') });
    },
    'open-paper': function (el) {
      var subject = el.getAttribute('data-subject');
      var grade = el.getAttribute('data-grade');
      ZT._paper = { subject: subject, sel: {}, active: null };
      ZT.go('#/paper/' + subject + (grade ? '/' + encodeURIComponent(grade) : ''));
    },
    'paper-toggle': function (el) {
      var ps = ZT._paper;
      if (!ps) return;
      var tid = el.getAttribute('data-topic');
      if (ps.sel[tid]) {
        delete ps.sel[tid];
        ZT.paperRefresh('toggle:' + tid);
        return;
      }
      if (Object.keys(ps.sel).length >= 40) { ZT.toast('一张卷最多选 40 个知识点', 'warn'); return; }
      var t = ZT.paperFindTopic(tid);
      if (!t) return;
      var avail = ZT.paperAvailable(t, []);
      if (!avail) { ZT.toast('这个知识点暂时没有题目', 'warn'); return; }
      ps.sel[tid] = { count: Math.min(3, avail, 20), types: [], name: t.name };
      ZT.paperRefresh('toggle:' + tid);
    },
    'paper-count': function (el) {
      var ps = ZT._paper;
      if (!ps) return;
      var tid = el.getAttribute('data-topic');
      var e = ps.sel[tid];
      if (!e) return;
      var t = ZT.paperFindTopic(tid);
      if (!t) return;
      var delta = parseInt(el.getAttribute('data-delta'), 10) || 0;
      var max = Math.min(20, ZT.paperAvailable(t, e.types));
      var next = e.count + delta;
      if (next < 1) next = 1;
      if (next > max) { ZT.toast('这个知识点当前题型最多可选 ' + max + ' 题', 'warn'); return; }
      if (delta > 0 && ZT.paperTotalCount(ps.sel) >= 60) { ZT.toast('一张卷最多 60 题，先减少其他知识点的题量', 'warn'); return; }
      e.count = next;
      ZT.paperRefresh((delta > 0 ? 'plus:' : 'minus:') + tid);
    },
    'paper-type': function (el) {
      var ps = ZT._paper;
      if (!ps) return;
      var tid = el.getAttribute('data-topic');
      var type = el.getAttribute('data-type');
      var e = ps.sel[tid];
      if (!e) return;
      var t = ZT.paperFindTopic(tid);
      if (!t) return;
      var idx = e.types.indexOf(type);
      if (idx === -1) e.types.push(type);
      else e.types.splice(idx, 1);
      var order = ['choice', 'numeric', 'short', 'self'];
      e.types.sort(function (a, b) { return order.indexOf(a) - order.indexOf(b); });
      var max = Math.min(20, ZT.paperAvailable(t, e.types));
      if (e.count > max) e.count = max;
      if (e.count < 1) e.count = 1;
      ZT.paperRefresh('type:' + type + ':' + tid);
    },
    'paper-clear': function () {
      var ps = ZT._paper;
      if (!ps) return;
      ps.sel = {};
      ZT.paperRefresh();
    },
    'paper-start': function () {
      var ps = ZT._paper;
      if (!ps) return;
      var ids = Object.keys(ps.sel);
      if (!ids.length) { ZT.toast('先勾选至少一个知识点', 'warn'); return; }
      if (ids.length > 40) { ZT.toast('一张卷最多选 40 个知识点', 'warn'); return; }
      var total = 0;
      var items = ids.map(function (id) {
        var e = ps.sel[id];
        total += e.count;
        var it = { topicId: id, count: e.count };
        if (e.types.length) it.types = e.types.slice();
        return it;
      });
      if (total > 60) { ZT.toast('一张卷最多 60 题，先减少一些题量', 'warn'); return; }
      ZT.startSession({ mode: 'paper', items: items });
    },
    'start-diagnose': function (el) {
      ZT.startSession({ mode: 'diagnose', targetId: el.getAttribute('data-topic') });
    },
    'practice-topic': function (el) {
      ZT.startSession({ mode: 'practice', targetId: el.getAttribute('data-topic') });
    },
    'start-review': function () {
      ZT.startSession({ mode: 'review' });
    },
    'exit-study': function () {
      ZT.exitStudy();
    },
    'print-paper': function () {
      try { window.print(); } catch (e) { ZT.toast('当前浏览器不支持直接打印，请用浏览器菜单里的「打印」', 'warn'); }
    },
    'wrong-remove': function (el) {
      var qid = el.getAttribute('data-qid');
      var pid = ZT.state.profileId;
      ZT.api('DELETE', '/api/profiles/' + encodeURIComponent(pid) + '/wrongbook/' + encodeURIComponent(qid)).then(function () {
        ZT.toast('已移出错题本', 'ok');
        return ZT.fetchSummary();
      }).then(function () {
        ZT.render();
        ZT.focusInitial();
      }).catch(function (err) {
        ZT.toast(err.message || '操作失败', 'bad');
      });
    },
    'switch-profile': function (el) {
      var pid = el.getAttribute('data-pid');
      if (pid === ZT.state.profileId) return;
      ZT.state.profileId = pid;
      try { window.localStorage.setItem('zhitu.profile', pid); } catch (e) { /* ignore */ }
      ZT.fetchSummary().then(function () {
        if (ZT.state.summary) ZT.toast('已切换到「' + ZT.state.summary.profile.name + '」的档案', 'ok');
        ZT.render();
      });
    },
    'pick-color': function (el) {
      ZT._newColor = el.getAttribute('data-color');
      var sw = el.parentNode;
      if (sw && sw.children) {
        for (var i = 0; i < sw.children.length; i++) sw.children[i].classList.remove('on');
      }
      el.classList.add('on');
    },
    'create-profile': function () {
      createProfile();
    },
    'toggle-tv': function () {
      toggleTvFromUi();
    },
    'fullscreen': function () {
      toggleFullscreen();
    },
    'self-judge': function (el) {
      ZT.selfJudge(el.getAttribute('data-ok') === '1');
    },
    'next-question': function () {
      ZT.nextQuestion();
    },
    'retry-session': function () {
      var s = ZT.state.session;
      if (!s || !s.params) return;
      ZT.startSession(s.params);
    },
    'submit-numeric': function () { ZT.submitNumeric(); },
    'submit-short': function () { ZT.submitShort(); },
    'give-up': function () { ZT.giveUp(); },
    'back-home': function () { ZT.go('#/'); }
  };

  // ---------------- 全局点击委托 ----------------
  document.addEventListener('click', function (e) {
    var choiceEl = closestAttr(e.target, 'data-choice');
    if (choiceEl) {
      e.preventDefault();
      if (ZT.submitChoice) ZT.submitChoice(choiceEl.getAttribute('data-choice'));
      return;
    }
    var keyEl = closestAttr(e.target, 'data-key');
    if (keyEl) {
      e.preventDefault();
      if (ZT.keypadPress) ZT.keypadPress(keyEl.getAttribute('data-key'));
      return;
    }
    var actEl = closestAttr(e.target, 'data-act');
    if (!actEl) return;
    var act = actEl.getAttribute('data-act');
    var fn = actions[act];
    if (!fn) return;
    e.preventDefault();
    fn(actEl);
  });

  // 记住每个学科上次看的册次
  document.addEventListener('click', function (e) {
    var g = closestAttr(e.target, 'data-grade');
    if (!g) return;
    var href = g.getAttribute('href') || '';
    var m = /^#\/s\/([^\/]+)\//.exec(href);
    if (m) {
      try { window.localStorage.setItem('zhitu.grade.' + m[1], g.getAttribute('data-grade')); } catch (err) { /* ignore */ }
    }
  });

  ZT.app = { createProfile: createProfile };

  // ---------------- 启动 ----------------
  function boot() {
    // 电视模式：?tv=1 或上次设置
    var search = location.search || '';
    if (/[?&]tv=1(&|$)/.test(search)) {
      ZT.state.tv = true;
      try { window.localStorage.setItem('zhitu.tv', '1'); } catch (e) { /* ignore */ }
    }
    document.documentElement.className = ZT.state.tv ? 'tv' : '';
    ZT.renderChrome();

    var TVBtn = document.getElementById('btn-tv');
    if (TVBtn) TVBtn.addEventListener('click', function () { toggleTvFromUi(); });

    ZT.fetchMeta().then(function (meta) {
      var list = meta.hasProfiles || [];
      var exists = list.some(function (p) { return p.id === ZT.state.profileId; });
      if (!exists) ZT.state.profileId = list.length ? list[0].id : null;
      return ZT.fetchSummary();
    }).then(function () {
      ZT.renderChrome();
      ZT.render();
    }).catch(function (err) {
      var main = document.getElementById('main');
      if (main) {
        main.innerHTML = '<div class="panel error-panel"><h2>连接不上知图服务</h2><p>' + ZT.esc(err && err.message || '请确认 Docker 容器正在运行') + '</p>' +
          '<div class="actions"><button class="btn primary f" type="button" onclick="location.reload()" data-autofocus>重新加载</button></div></div>';
      }
    });

    window.addEventListener('hashchange', function () {
      ZT.render();
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

})();
