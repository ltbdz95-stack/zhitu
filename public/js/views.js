/* 知图 · 页面视图：首页 / 学科 / 知识点 / 错题本 / 我的 / 搜索 */
(function () {
  'use strict';

  var ZT = window.ZT;
  var esc = ZT.esc;

  function tile(sub, cls) {
    return '<span class="stile ' + (cls || '') + '" style="background:' + sub.color + '">' + esc(sub.short) + '</span>';
  }

  function statusPill(status) {
    if (status !== 'mastered' && status !== 'weak' && status !== 'learning') return '';
    return '<span class="status-pill ' + status + '">' + ZT.statusLabel(status) + '</span>';
  }

  function diffDots(d) {
    var n = ({ basic: 1, standard: 2, advanced: 3, challenge: 4 })[d] || 1;
    var out = '';
    for (var i = 1; i <= 4; i++) out += '<i class="' + (i <= n ? 'on' : '') + '"></i>';
    return '<span class="diff-dots" title="难度：' + ZT.diffLabel(d) + '">' + out + '</span><span class="diff-text">' + ZT.diffLabel(d) + '</span>';
  }

  function recentItems(list) {
    if (!list || !list.length) return '<p class="muted">还没有学习记录。挑一个学科，从诊断或练习开始吧。</p>';
    return '<div class="recent-list">' + list.map(function (r) {
      var modeTxt = r.mode === 'diagnose' ? '诊断' : r.mode === 'review' ? '复习' : r.mode === 'paper' ? '组卷' : '练习';
      var score = r.total ? ('答对 ' + r.score + ' / ' + r.total) : '';
      var outcome = r.mode === 'diagnose'
        ? (r.outcome === 'mastered' ? '已通过' : r.outcome === 'weak' ? '待巩固' : '未查完')
        : '';
      return '<div class="recent-item"><span class="r-chip ' + r.mode + '">' + modeTxt + '</span><span class="r-label">' + esc(r.label || '') + '</span>' +
        (outcome ? '<span class="r-outcome ' + r.outcome + '">' + outcome + '</span>' : '') +
        '<span class="r-score">' + score + '</span><span class="r-time">' + ZT.timeAgo(r.endedAt || r.startedAt) + '</span></div>';
    }).join('') + '</div>';
  }

  function searchFormHtml(value, id) {
    return '<form class="searchbar" id="' + id + '" role="search">' +
      '<span class="sb-ico">' + ZT.icon('search') + '</span>' +
      '<input class="search-input f" id="' + id + '-q" type="search" placeholder="搜索知识点，比如：配方法、二次函数、比喻、牛顿第一定律…" autocomplete="off" value="' + esc(value || '') + '">' +
      '<button class="btn dark search-btn f" type="submit">搜索</button></form>';
  }

  // ======================= 首页 =======================

  ZT.viewHome = async function () {
    var meta = await ZT.fetchMeta();
    var s = ZT.state.summary || await ZT.fetchSummary();
    var stats = s ? s.stats : { mastered: 0, weak: 0, activeWrong: 0, todayAnswered: 0, streak: 0 };
    var last = s ? s.lastStudy : null;
    var byCode = {};
    (s ? s.subjects : []).forEach(function (x) { byCode[x.code] = x; });

    var now = new Date();
    var week = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][now.getDay()];
    var dateStr = (now.getMonth() + 1) + '月' + now.getDate() + '日 · ' + week;
    var hour = now.getHours();
    var greet = hour < 6 ? '夜深了' : hour < 9 ? '早上好' : hour < 12 ? '上午好' : hour < 14 ? '中午好' : hour < 18 ? '下午好' : '晚上好';
    var userName = s && s.profile ? s.profile.name : '同学';

    var subjCards = meta.subjects.map(function (sub) {
      var pr = byCode[sub.code] || { mastered: 0, weak: 0, total: sub.count };
      var pct = sub.count ? Math.round(pr.mastered / sub.count * 100) : 0;
      return '<a class="subj-card f" href="#/s/' + sub.code + '" data-subject="' + sub.code + '" style="--sc:' + sub.color + ';--st:' + sub.tint + '">' +
        '<div class="subj-top">' + tile(sub) + '<div class="subj-name"><h3>' + esc(sub.name) + '</h3><p>' + esc(sub.stage) + '</p></div>' +
        '<span class="subj-arrow" aria-hidden="true">' + ZT.icon('arrowRight') + '</span></div>' +
        '<div class="subj-meta"><span>' + sub.count + ' 个知识点</span><span>' + sub.questionCount + ' 道题</span></div>' +
        '<div class="bar"><i style="width:' + pct + '%"></i></div>' +
        '<div class="subj-foot"><span>' + (pr.mastered ? '已掌握 ' + pr.mastered : '还没开始') + '</span><span>' + pct + '%</span></div>' +
        '</a>';
    }).join('');

    var resumeBtn = '';
    if (last && last.mode) {
      var resumeLabel = last.mode === 'diagnose' ? '继续上次：诊断「' + (last.label || '') + '」' : last.mode === 'review' ? '继续上次：错题复习' : last.mode === 'paper' ? '继续上次：自主组卷' : '继续上次：' + (last.label || '练习');
      resumeBtn = '<button class="btn f hero-resume" type="button" data-act="resume-last">' + ZT.icon('refresh') + ' ' + esc(resumeLabel) + '</button>';
    }

    return '' +
      '<section class="hero">' +
        '<div class="hero-copy">' +
          '<p class="eyebrow">' + esc(dateStr) + ' · ' + greet + '，' + esc(userName) + '</p>' +
          '<h1>先找到真正<br><span class="hl">没学会的那一步</span></h1>' +
          '<p class="hero-sub">沿着先修关系自动出题：答错就往更基础的地方追问，定位根本原因，再给出该先补哪几个知识点的顺序。</p>' +
          '<div class="hero-actions">' +
            '<button class="btn primary big f" type="button" data-act="scroll-subjects" data-autofocus>选学科，开始诊断 ' + ZT.icon('arrowRight') + '</button>' +
            resumeBtn +
          '</div>' +
          '<div class="hero-steps">' +
            '<div><b>1</b><span>选一个没学会的知识点</span></div>' +
            '<div><b>2</b><span>答错自动回溯到先修知识</span></div>' +
            '<div><b>3</b><span>补完再复测，给出补习顺序</span></div>' +
          '</div>' +
        '</div>' +
        '<div class="hero-art" aria-hidden="true">' + heroArt() + '</div>' +
      '</section>' +

      '<section class="stat-strip">' +
        '<div class="stat"><span class="stat-num">' + stats.mastered + '</span><span class="stat-label">已掌握知识点</span></div>' +
        '<div class="stat"><span class="stat-num warm">' + stats.weak + '</span><span class="stat-label">待巩固知识点</span></div>' +
        '<div class="stat"><span class="stat-num coral">' + stats.activeWrong + '</span><span class="stat-label">待订正错题</span></div>' +
        '<div class="stat"><span class="stat-num">' + stats.todayAnswered + '</span><span class="stat-label">今日答题' + (stats.streak ? ' · 连续 ' + stats.streak + ' 天' : '') + '</span></div>' +
      '</section>' +

      searchFormHtml('', 'home-search') +

      '<section class="section" id="subjects">' +
        '<div class="section-head"><h2>选择学科</h2><p>覆盖小学到高中 13 个学科，' + meta.counts.topics + ' 个知识点、' + meta.counts.questions + ' 道题，对齐国家课程标准。</p></div>' +
        '<div class="subj-grid">' + subjCards + '</div>' +
      '</section>' +

      '<section class="section">' +
        '<div class="section-head"><h2>最近学习</h2><p>电脑和电视用的是同一份档案，进度会同步。</p></div>' +
        recentItems(s ? s.recent : null) +
      '</section>';
  };

  function heroArt() {
    // 装饰性的先修关系示意：一元二次方程 ← 配方法 / 公式法 / 因式分解 / 判别式
    function node(x, y, label, sub, cls) {
      return '<g class="ha-node ' + (cls || '') + '">' +
        '<rect x="' + (x - 62) + '" y="' + (y - 21) + '" width="124" height="42" rx="21"></rect>' +
        '<text x="' + x + '" y="' + (y + 6) + '" text-anchor="middle">' + label + '</text>' +
        (sub ? '<text class="ha-sub" x="' + x + '" y="' + (y + 38) + '" text-anchor="middle">' + sub + '</text>' : '') +
        '</g>';
    }
    return '<svg viewBox="0 0 460 340" class="hero-svg">' +
      '<circle cx="230" cy="168" r="150" class="ha-glow"></circle>' +
      '<g class="ha-edges">' +
        '<path d="M112 70 C 160 96, 186 120, 208 146" class="hard"></path>' +
        '<path d="M96 176 C 140 172, 168 170, 196 169" class="hard"></path>' +
        '<path d="M118 282 C 162 256, 188 222, 208 192" class="hard"></path>' +
        '<path d="M372 84 C 320 108, 282 130, 256 148" class="soft"></path>' +
        '<path d="M384 182 C 336 180, 296 175, 266 171" class="soft"></path>' +
        '<path d="M364 284 C 318 252, 284 216, 262 188" class="soft"></path>' +
      '</g>' +
      node(230, 168, '一元二次方程', '九年级上', 'center') +
      node(104, 66, '配方法', '') +
      node(86, 176, '直接开平方', '') +
      node(112, 286, '因式分解', '') +
      node(376, 80, '公式法', '') +
      node(392, 182, '判别式', '') +
      node(368, 288, '根与系数', '') +
      '</svg>' +
      '<div class="hero-badge"><b>诊断结论示例</b><span>根因：配方法 → 先补「完全平方公式」</span></div>';
  }

  // ======================= 学科页 =======================

  ZT.viewSubject = async function (code, grade) {
    await ZT.fetchMeta();
    var data = await ZT.fetchSubject(code);
    var statuses = await ZT.fetchProgress(code).catch(function () { return {}; });
    var meta = data.meta;
    var sub = { color: meta.color, short: meta.short, name: meta.name, tint: meta.tint };
    var groups = data.groups;
    if (!groups.length) return '<div class="panel"><h2>暂无内容</h2></div>';

    var active = null;
    var saved = null;
    try { saved = window.localStorage.getItem('zhitu.grade.' + code); } catch (e) { saved = null; }
    var want = grade || saved;
    if (want) active = groups.filter(function (g) { return g.label === want; })[0] || null;
    if (!active) active = groups[0];

    var mastered = 0, weak = 0;
    data.groups.forEach(function (g) {
      g.chapters.forEach(function (c) {
        c.topics.forEach(function (t) {
          var st = statuses[t.id];
          if (st === 'mastered') mastered++;
          else if (st === 'weak') weak++;
        });
      });
    });
    var pct = meta.count ? Math.round(mastered / meta.count * 100) : 0;

    var tabs = groups.map(function (g) {
      var on = g.label === active.label;
      return '<a class="gtab f' + (on ? ' active' : '') + '" href="#/s/' + code + '/' + encodeURIComponent(g.label) + '" data-grade="' + esc(g.label) + '"' + (on ? ' data-autofocus' : '') + '>' +
        esc(g.label) + '<em>' + g.count + '</em></a>';
    }).join('');

    var chaptersHtml = active.chapters.map(function (ch) {
      var cards = ch.topics.map(function (t) {
        var st = statuses[t.id] || 'new';
        return '<a class="topic-card f" href="#/t/' + t.id + '" data-topic="' + t.id + '">' +
          '<div class="tc-top"><span class="tag">' + esc(t.domain) + '</span><span class="tag soft">' + ZT.typeLabel(t.type) + '</span>' + statusPill(st) + '</div>' +
          '<h4>' + esc(t.name) + '</h4>' +
          '<div class="tc-foot">' + (t.prereqCount ? '先修 ' + t.prereqCount + ' 个' : '起点知识') + (t.hasMathLinks ? ' · 用到数学' : '') + '</div>' +
          '</a>';
      }).join('');
      return '<section class="chapter">' +
        '<div class="chapter-head"><h3>' + esc(ch.title) + '</h3><span>' + ch.topics.length + ' 个知识点</span></div>' +
        '<div class="topic-grid">' + cards + '</div>' +
        '</section>';
    }).join('');

    return '' +
      '<div class="page-head">' +
        '<a class="backlink f" href="#/">' + ZT.icon('arrowLeft') + ' 全部学科</a>' +
        '<div class="ph-row">' +
          '<div class="ph-title">' + tile(sub) + '<div><h1>' + esc(meta.name) + '</h1><p class="ph-sub">' + esc(meta.stage) + ' · ' + meta.count + ' 个知识点 · ' + meta.questionCount + ' 道题</p></div></div>' +
          '<div class="ph-progress"><div class="ph-nums"><span><b>' + mastered + '</b> 已掌握</span><span><b>' + weak + '</b> 待巩固</span><span><b>' + pct + '%</b> 进度</span></div><div class="bar"><i style="width:' + pct + '%;background:' + meta.color + '"></i></div></div>' +
        '</div>' +
      '</div>' +
      '<div class="grade-tabs" role="tablist">' + tabs + '</div>' +
      '<div class="list-toolbar">' +
        '<div class="lt-left"><b>' + esc(active.label) + '</b><span>' + active.count + ' 个知识点 · 按教材章节排列</span></div>' +
        '<div class="lt-actions">' +
          '<button class="btn f" type="button" data-act="open-paper" data-subject="' + code + '" data-grade="' + esc(active.label) + '">' + ZT.icon('check') + ' 自主组卷</button>' +
          '<button class="btn primary f" type="button" data-act="practice-grade" data-subject="' + code + '" data-grade="' + esc(active.label) + '">' + ZT.icon('play') + ' 随机练习本册</button>' +
        '</div>' +
      '</div>' +
      '<div class="chapters">' + chaptersHtml + '</div>' +
      '<p class="foot-note">先修关系与题目由 AI 生成、未经教师审核，仅供学习参考。点「随机练习本册」会从本册每题里随机抽题；点「自主组卷」可以自己挑知识点，并为每个知识点设定题量和题型。</p>';
  };

  // ======================= 知识点详情 =======================

  function egoNode(p, side) {
    return '<a class="ego-node f ' + side + ' ' + p.strength + '" href="#/t/' + p.id + '" title="' + esc(p.reason || '') + '" data-ego="' + side + '">' +
      '<span class="en-name">' + esc(p.name) + '</span>' +
      '<span class="en-meta">' + (p.strength === 'hard' ? '硬性先修' : '软性先修') + ' · ' + esc(p.groupLabel) + '</span>' +
      '</a>';
  }

  function egoBlock(t) {
    var MAX = 5;
    var pre = t.prereqs.slice(0, MAX), dep = t.dependents.slice(0, MAX);
    var left = pre.length ? pre.map(function (p) { return egoNode(p, 'pre'); }).join('') : '<div class="ego-empty">没有先修知识点<br>这是整棵知识树的起点</div>';
    if (t.prereqs.length > MAX) left += '<div class="ego-more">还有 ' + (t.prereqs.length - MAX) + ' 个先修，见下方列表</div>';
    var right = dep.length ? dep.map(function (p) { return egoNode(p, 'post'); }).join('') : '<div class="ego-empty">暂时没有后续知识点</div>';
    if (t.dependents.length > MAX) right += '<div class="ego-more">还有 ' + (t.dependents.length - MAX) + ' 个后续，见下方列表</div>';
    return '<div class="ego" id="ego">' +
      '<svg class="ego-lines" id="ego-lines" aria-hidden="true"></svg>' +
      '<div class="ego-col left"><div class="ego-col-title">先修（学它之前要会）</div>' + left + '</div>' +
      '<div class="ego-col mid"><div class="ego-col-title">当前知识点</div>' +
        '<div class="ego-node center"><span class="en-name">' + esc(t.name) + '</span><span class="en-meta">' + esc(t.groupLabel) + ' · ' + ZT.typeLong(t.type) + '</span></div>' +
      '</div>' +
      '<div class="ego-col right"><div class="ego-col-title">后续（学完它可以学）</div>' + right + '</div>' +
      '</div>' +
      '<div class="ego-legend"><span><i class="lg hard"></i>硬性先修：不会它就学不动</span><span><i class="lg soft"></i>软性先修：会了更有帮助</span></div>';
  }

  ZT.drawEgo = function () {
    var ego = document.getElementById('ego');
    var svg = document.getElementById('ego-lines');
    if (!ego || !svg) return;
    var er = ego.getBoundingClientRect();
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    var center = ego.querySelector('.ego-node.center');
    if (!center || er.width < 640) { svg.style.display = 'none'; return; }
    var W = er.width, H = er.height;
    if (W < 10 || H < 10) return;
    svg.style.display = 'block';
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    svg.setAttribute('width', W);
    svg.setAttribute('height', H);
    var NS = 'http://www.w3.org/2000/svg';
    function add(attrs) {
      var el = document.createElementNS(NS, 'path');
      for (var k in attrs) el.setAttribute(k, attrs[k]);
      svg.appendChild(el);
    }
    function box(el) { var r = el.getBoundingClientRect(); return { l: r.left - er.left, r: r.right - er.left, cy: r.top - er.top + r.height / 2 }; }
    function curve(a, b, soft) {
      var mid = (a.x + b.x) / 2;
      add({
        d: 'M' + a.x + ' ' + a.y + ' C' + mid + ' ' + a.y + ', ' + mid + ' ' + b.y + ', ' + b.x + ' ' + b.y,
        'class': 'ego-edge' + (soft ? ' soft' : '')
      });
    }
    var cb = box(center);
    var i, els, b;
    els = ego.querySelectorAll('.ego-col.left .ego-node');
    for (i = 0; i < els.length; i++) {
      b = box(els[i]);
      curve({ x: b.r + 2, y: b.cy }, { x: cb.l - 4, y: cb.cy }, els[i].classList.contains('soft'));
    }
    els = ego.querySelectorAll('.ego-col.right .ego-node');
    for (i = 0; i < els.length; i++) {
      b = box(els[i]);
      curve({ x: cb.r + 4, y: cb.cy }, { x: b.l - 2, y: b.cy }, els[i].classList.contains('soft'));
    }
  };

  function relItem(p, kind) {
    return '<a class="rel-item f ' + p.strength + '" href="#/t/' + p.id + '">' +
      '<div class="rel-top"><strong>' + esc(p.name) + '</strong>' +
      '<span class="strength ' + p.strength + '">' + (p.strength === 'hard' ? '硬性先修' : '软性先修') + '</span>' +
      '<span class="rel-grade">' + esc(p.groupLabel) + '</span></div>' +
      '<p class="rel-reason">' + esc(p.reason || (kind === 'pre' ? '学习本知识点前建议先掌握。' : '学完本知识点后可以继续学习它。')) + '</p>' +
      '</a>';
  }

  ZT.viewTopic = async function (id) {
    var t = await ZT.fetchTopic(id);
    var statuses = await ZT.fetchProgress(t.subject).catch(function () { return {}; });
    var st = statuses[id] ? statuses[id].status : 'new';
    var sub = { color: t.subjectColor, short: ZT.subjectMeta(t.subject).short, tint: ZT.subjectMeta(t.subject).tint };
    var confLabel = { exact: '直接对应', inferred: '推断对应', partial: '部分对应' };

    var criteria = t.mastery_criteria.length
      ? '<ul class="criteria">' + t.mastery_criteria.map(function (c) { return '<li>' + esc(c) + '</li>'; }).join('') + '</ul>'
      : '<p class="muted">暂无掌握标准。</p>';

    var standardsHtml = t.standards.length ? t.standards.map(function (s) {
      return '<div class="std-item">' +
        '<div class="std-head"><span class="std-id">' + esc(s.id) + '</span>' +
        '<span class="std-src">' + esc(s.sourceTitle) + (s.section ? ' · ' + esc(s.section) : '') + '</span>' +
        (s.confidence ? '<span class="conf">' + esc(confLabel[s.confidence] || s.confidence) + '</span>' : '') + '</div>' +
        (s.exists ? '<p class="std-text">' + esc(s.text) + '</p>' : '<p class="muted">未找到对应条文原文。</p>') +
        (s.note ? '<p class="std-note">' + esc(s.note) + '</p>' : '') +
        (s.exists && !s.verbatim ? '<p class="std-note">课标条文为公开转述，不是逐字原文，仅供对照。</p>' : '') +
        '</div>';
    }).join('') : '<p class="muted">这个知识点暂未挂接课标条目。</p>';

    var mathLinksHtml = '';
    if (t.mathLinks.length) {
      mathLinksHtml = '<section class="panel"><h2>用到的数学知识 <span class="count">' + t.mathLinks.length + '</span></h2><div class="rel-list">' +
        t.mathLinks.map(function (m) {
          return '<a class="rel-item f" href="#/t/' + m.id + '"><div class="rel-top"><strong>' + esc(m.name) + '</strong><span class="rel-grade">' + esc(m.subjectName) + '</span></div><p class="rel-reason">' + esc(m.reason) + '</p></a>';
        }).join('') + '</div></section>';
    }

    return '' +
      '<div class="page-head topic-head">' +
        '<a class="backlink f" href="#/s/' + t.subject + '/' + encodeURIComponent(t.groupLabel) + '">' + ZT.icon('arrowLeft') + ' ' + esc(t.subjectName) + ' · ' + esc(t.groupLabel) + '</a>' +
        '<div class="ph-row">' +
          '<div class="ph-title">' + tile(sub) + '<div><h1>' + esc(t.name) + '</h1>' +
            '<p class="ph-sub">' + esc(t.chapterTitle) + ' · ' + esc(t.domain) + ' · ' + ZT.typeLong(t.type) + ' ' + statusPill(st) + '</p></div></div>' +
          '<div class="topic-actions">' +
            (t.questionCount
              ? '<button class="btn primary big f" type="button" data-act="start-diagnose" data-topic="' + t.id + '" data-autofocus>' + ZT.icon('play') + ' 开始前置诊断</button>' +
                '<button class="btn f" type="button" data-act="practice-topic" data-topic="' + t.id + '">练习这 ' + t.questionCount + ' 道题</button>'
              : '<span class="muted">这个知识点暂无题目，先看讲解吧</span>') +
          '</div>' +
        '</div>' +
      '</div>' +

      '<div class="two-col">' +
        '<section class="panel">' +
          '<h2>这个知识点讲什么</h2>' +
          '<p class="desc">' + esc(t.description) + '</p>' +
          '<h3 class="panel-sub">掌握标准</h3>' + criteria +
          (t.root_reason ? '<div class="root-note"><b>为什么它是起点</b><span>' + esc(t.root_reason) + '</span></div>' : '') +
        '</section>' +
        '<section class="panel">' +
          '<h2>先修关系图</h2>' + egoBlock(t) +
        '</section>' +
      '</div>' +

      '<div class="two-col">' +
        '<section class="panel">' +
          '<h2>先修知识点 <span class="count">' + t.prereqs.length + '</span></h2>' +
          (t.prereqs.length ? '<div class="rel-list">' + t.prereqs.map(function (p) { return relItem(p, 'pre'); }).join('') + '</div>' : '<p class="muted">这是起始知识点，没有先修要求，可以直接学。</p>') +
        '</section>' +
        '<section class="panel">' +
          '<h2>后续知识点 <span class="count">' + t.dependents.length + '</span></h2>' +
          (t.dependents.length ? '<div class="rel-list">' + t.dependents.slice(0, 12).map(function (p) { return relItem(p, 'post'); }).join('') + '</div>' +
            (t.dependents.length > 12 ? '<p class="muted">还有 ' + (t.dependents.length - 12) + ' 个后续知识点未列出。</p>' : '') : '<p class="muted">暂时没有依赖它的后续知识点。</p>') +
        '</section>' +
      '</div>' +

      mathLinksHtml +

      '<section class="panel"><h2>课标依据</h2>' + standardsHtml + '</section>' +
      '<p class="foot-note">说明：掌握标准、先修关系与题目均由 AI 生成，未经一线教师审核，仅供学习参考；课标条文以官方发布文件为准。</p>';
  };

  // ======================= 错题本 =======================

  ZT.viewWrong = async function () {
    await ZT.fetchMeta();
    var pid = ZT.state.profileId;
    var data = await ZT.api('GET', '/api/profiles/' + encodeURIComponent(pid) + '/wrongbook');
    var items = data.items || [];
    var active = items.filter(function (w) { return !w.corrected; });
    var done = items.filter(function (w) { return w.corrected; });

    var head = '<div class="page-head">' +
      '<a class="backlink f" href="#/">' + ZT.icon('arrowLeft') + ' 首页</a>' +
      '<div class="ph-row"><div class="ph-title"><span class="stile" style="background:#c0392b">错</span><div><h1>错题本</h1>' +
      '<p class="ph-sub">做错的题会自动收进来；复习答对后标记为「已订正」。待订正 <b>' + active.length + '</b> 道</p></div></div>' +
      '<div class="topic-actions">' + (active.length
        ? '<button class="btn primary big f" type="button" data-act="start-review" data-autofocus>' + ZT.icon('play') + ' 开始复习（' + Math.min(active.length, 10) + ' 题）</button>'
        : '') + '</div></div></div>';

    if (!items.length) {
      return head + '<div class="panel empty-panel"><div class="empty-ico">' + ZT.icon('check') + '</div><h2>错题本是空的</h2><p>去挑一个学科做几道练习，答错的题会自动出现在这里，方便以后重做。</p>' +
        '<div class="actions"><a class="btn primary f" href="#/" data-autofocus>去挑一个学科</a></div></div>';
    }

    function groupBySubject(list) {
      var order = [];
      var map = {};
      list.forEach(function (w) {
        if (!map[w.subject]) { map[w.subject] = []; order.push(w.subject); }
        map[w.subject].push(w);
      });
      return order.map(function (code) { return { code: code, items: map[code] }; });
    }

    function itemCard(w) {
      return '<div class="wrong-item">' +
        '<div class="wi-main">' +
          '<div class="wi-meta"><a class="wi-topic f" href="#/t/' + w.topicId + '">' + esc(w.topicName) + '</a>' +
          '<span class="wi-loc">' + esc(w.groupLabel) + ' · ' + esc(w.chapterTitle) + '</span>' +
          '<span class="wi-count">错 ' + w.wrongCount + ' 次</span>' +
          (w.corrected ? '<span class="status-pill mastered">已订正</span>' : '') + '</div>' +
          '<p class="wi-prompt">' + esc(w.prompt) + '</p>' +
        '</div>' +
        '<div class="wi-actions">' +
          '<a class="btn small f" href="#/t/' + w.topicId + '">看知识点</a>' +
          '<button class="btn small ghost f" type="button" data-act="wrong-remove" data-qid="' + esc(w.questionId) + '">' + ZT.icon('trash') + ' 移出</button>' +
        '</div>' +
      '</div>';
    }

    var groups = groupBySubject(active);
    var body = groups.map(function (g) {
      var sub = ZT.subjectMeta(g.code);
      return '<section class="wrong-group"><div class="wg-head">' + tile(sub) + '<h2>' + esc(sub.name) + '</h2><span>' + g.items.length + ' 道待订正</span></div>' +
        g.items.map(itemCard).join('') + '</section>';
    }).join('');

    if (!active.length) {
      body = '<div class="panel empty-panel small"><h2>全部订正完了</h2><p>错题都答对过一次啦。再遇到不会的题会自动收进来，或者去做几道新练习。</p><div class="actions"><a class="btn primary f" href="#/" data-autofocus>回首页选学科</a></div></div>';
    }

    var doneHtml = '';
    if (done.length) {
      doneHtml = '<section class="wrong-group done-group"><div class="wg-head"><h2>已订正</h2><span>' + done.length + ' 道</span></div>' +
        '<div class="done-list">' + done.map(function (w) {
          return '<div class="done-item"><span class="di-tick">' + ZT.icon('check') + '</span>' +
            '<span class="di-prompt">' + esc(w.prompt) + '</span>' +
            '<span class="di-topic">' + esc(w.topicName) + '</span>' +
            '<button class="btn small ghost f" type="button" data-act="wrong-remove" data-qid="' + esc(w.questionId) + '">' + ZT.icon('trash') + ' 移出</button></div>';
        }).join('') + '</div></section>';
    }

    return head + body + doneHtml;
  };

  // ======================= 我的 =======================

  ZT.viewMe = async function () {
    var meta = await ZT.fetchMeta();
    var s = await ZT.fetchSummary() || ZT.state.summary;
    var pdata = await ZT.api('GET', '/api/profiles');
    var profiles = pdata.profiles || [];
    var colors = pdata.colors || [];
    var st = s.stats;
    var acc = st.answered ? Math.round(st.correct / st.answered * 100) : 0;
    if (!ZT._newColor) ZT._newColor = profiles.length ? colors[profiles.length % colors.length] : colors[0];

    var profHtml = profiles.map(function (p) {
      var on = p.id === s.profile.id;
      return '<button class="prof-chip f' + (on ? ' active' : '') + '" type="button" data-act="switch-profile" data-pid="' + p.id + '">' +
        '<span class="avatar" style="background:' + p.color + '">' + esc(String(p.name).slice(0, 1)) + '</span>' +
        '<span class="pc-name">' + esc(p.name) + '</span>' + (on ? '<span class="pc-on">' + ZT.icon('check') + ' 当前</span>' : '') + '</button>';
    }).join('');

    var swatches = colors.map(function (c) {
      return '<button class="swatch f' + (c === ZT._newColor ? ' on' : '') + '" type="button" style="background:' + c + '" data-act="pick-color" data-color="' + c + '" aria-label="选择颜色"></button>';
    }).join('');

    var subjStats = s.subjects.map(function (x) {
      var pct = x.total ? Math.round(x.mastered / x.total * 100) : 0;
      return '<div class="ms-row"><span class="ms-name">' + esc(x.name) + '</span>' +
        '<div class="bar"><i style="width:' + pct + '%;background:' + x.color + '"></i></div>' +
        '<span class="ms-num">' + x.mastered + ' / ' + x.total + (x.weak ? ' · 待巩固 ' + x.weak : '') + '</span></div>';
    }).join('');

    return '' +
      '<div class="page-head"><a class="backlink f" href="#/">' + ZT.icon('arrowLeft') + ' 首页</a>' +
        '<div class="ph-row"><div class="ph-title"><span class="avatar big" style="background:' + s.profile.color + '">' + esc(String(s.profile.name).slice(0, 1)) + '</span>' +
        '<div><h1>' + esc(s.profile.name) + '</h1><p class="ph-sub">学习档案 · 电脑和电视共用这一份进度</p></div></div></div></div>' +

      '<div class="two-col">' +
        '<section class="panel">' +
          '<h2>学习统计</h2>' +
          '<div class="me-stats">' +
            '<div class="me-stat"><b>' + st.answered + '</b><span>累计答题</span></div>' +
            '<div class="me-stat"><b>' + acc + '%</b><span>正确率</span></div>' +
            '<div class="me-stat"><b>' + st.streak + '</b><span>连续学习天数</span></div>' +
            '<div class="me-stat"><b>' + (st.mastered + st.weak + st.learning) + '</b><span>已诊断知识点</span></div>' +
          '</div>' +
          '<div class="ms-list">' + subjStats + '</div>' +
        '</section>' +
        '<section class="panel">' +
          '<h2>学习档案</h2>' +
          '<p class="muted">给家里每个人建一个档案，进度和错题分开记录。</p>' +
          '<div class="prof-list">' + profHtml + '</div>' +
          '<div class="new-prof">' +
            '<input class="f text-input" id="new-prof-name" type="text" maxlength="12" placeholder="新档案的名字，如：小宇" autocomplete="off">' +
            '<div class="swatches">' + swatches + '</div>' +
            '<button class="btn primary f" type="button" data-act="create-profile">新建档案</button>' +
          '</div>' +
        '</section>' +
      '</div>' +

      '<div class="two-col">' +
        '<section class="panel">' +
          '<h2>显示与设备</h2>' +
          '<p class="muted">电视上建议开启大屏模式：字号、按钮更大，遥控器方向键移动焦点，确定键选择，返回键回退。</p>' +
          '<div class="actions">' +
            '<button class="btn f" type="button" data-act="toggle-tv">' + ZT.icon('tv') + ' ' + (ZT.state.tv ? '关闭大屏模式' : '开启大屏模式') + '</button>' +
            '<button class="btn f" type="button" data-act="fullscreen">' + ZT.icon('fullscreen') + ' 全屏显示</button>' +
          '</div>' +
          '<div class="tip-box"><b>在电视上打开</b><span>电视浏览器访问 <code>http://电脑的局域网IP:' + (location.port || '8080') + '/?tv=1</code>（启动日志里会打印完整地址）。也可以用手机 / 电脑投屏。</span></div>' +
        '</section>' +
        '<section class="panel">' +
          '<h2>数据与说明</h2>' +
          '<p class="muted">数据来源：<a class="inline-link" href="' + esc(meta.dataSource.repo) + '" target="_blank" rel="noopener">cn-math-taxonomy</a> 中小学知识图谱数据集，许可 ' + esc(meta.dataSource.license) + '，本应用仅作个人学习与家庭使用。</p>' +
          '<p class="muted">题目、先修关系与掌握标准由 AI 生成并经自动核验，但未经一线教师审核，可能出现错误，请以教材和老师的讲解为准。</p>' +
          '<p class="muted small">知图 本地版 v' + esc(meta.app.version) + ' · ' + meta.counts.topics + ' 个知识点 · ' + meta.counts.dependencies + ' 条先修关系 · ' + meta.counts.questions + ' 道题 · ' + meta.counts.standards + ' 条课标</p>' +
        '</section>' +
      '</div>' +
      '<p class="foot-note">' + '学习记录保存在运行服务的电脑上（Docker 数据卷），清理浏览器缓存不会丢失。</p>';
  };

  // ======================= 搜索 =======================

  ZT.viewSearch = async function (q) {
    await ZT.fetchMeta();
    var query = String(q || '').trim();
    var results = [];
    if (query) {
      var data = await ZT.api('GET', '/api/search?q=' + encodeURIComponent(query));
      results = data.results || [];
    }
    var listHtml = results.length ? '<div class="search-results">' + results.map(function (t) {
      var sub = ZT.subjectMeta(t.subject);
      return '<a class="sr-item f" href="#/t/' + t.id + '">' + tile(sub, 'small') +
        '<div class="sr-main"><div class="sr-title"><h3>' + esc(t.name) + '</h3><span class="sr-loc">' + esc(t.subjectName) + ' · ' + esc(t.groupLabel) + ' · ' + esc(t.chapterTitle) + '</span></div>' +
        '<p class="sr-desc">' + esc(t.description || '') + '</p></div>' +
        '<span class="sr-go">' + ZT.icon('arrowRight') + '</span></a>';
    }).join('') + '</div>'
      : '<div class="panel empty-panel small"><h2>没有找到相关知识点</h2><p>' + (query ? '换个更短的关键词试试，比如只搜「函数」「比喻」「电路」。' : '输入关键词开始搜索。') + '</p>' +
        '<p class="muted">可以试试：配方法 · 二次函数 · 比喻 · 文言文 · 牛顿第一定律 · 现在完成时</p></div>';

    return '<div class="page-head"><a class="backlink f" href="#/">' + ZT.icon('arrowLeft') + ' 首页</a>' +
      '<div class="ph-row"><div class="ph-title"><div><h1>搜索' + (query ? '「' + esc(query) + '」' : '知识点') + '</h1>' +
      '<p class="ph-sub">' + (query ? '找到 ' + results.length + ' 个相关知识点' : '输入关键词查找知识点') + '</p></div></div></div></div>' +
      searchFormHtml(query, 'search-page') +
      listHtml;
  };

  // ======================= 自主组卷 =======================

  var PAPER_TYPE_KEYS = ['choice', 'numeric', 'short', 'self'];
  var PAPER_MAX_ITEMS = 40;
  var PAPER_MAX_PER_TOPIC = 20;
  var PAPER_MAX_TOTAL = 60;

  function paperState(code) {
    if (!ZT._paper || ZT._paper.subject !== code) {
      ZT._paper = { subject: code, sel: {}, active: null };
    }
    return ZT._paper;
  }

  function paperAvailable(t, types) {
    var qt = (t && t.questionTypes) || {};
    var total = 0;
    for (var i = 0; i < PAPER_TYPE_KEYS.length; i++) {
      var k = PAPER_TYPE_KEYS[i];
      if (!types || !types.length || types.indexOf(k) !== -1) total += (qt[k] || 0);
    }
    return total;
  }

  function paperTotalCount(sel) {
    var n = 0;
    Object.keys(sel).forEach(function (id) { n += sel[id].count; });
    return n;
  }

  function paperTypeSummary(qtypes) {
    var parts = [];
    PAPER_TYPE_KEYS.forEach(function (k) {
      var n = (qtypes && qtypes[k]) || 0;
      if (n) parts.push(ZT.qtypeLabel(k) + ' ' + n);
    });
    return parts.length ? parts.join(' · ') : '暂无题目';
  }

  function paperCardHtml(t, sel, auto, totalCount) {
    var entry = sel[t.id];
    var on = !!entry;
    var qc = t.questionCount || 0;
    var qtypes = t.questionTypes || {};
    if (!qc) {
      return '<div class="paper-topic disabled" data-topic="' + t.id + '">' +
        '<div class="pt-head"><span class="pt-box" aria-hidden="true"></span>' +
        '<div class="pt-name"><h4>' + esc(t.name) + '</h4><span class="pt-meta">' + esc(t.domain) + ' · ' + ZT.typeLabel(t.type) + ' · 暂无题目</span></div></div>' +
      '</div>';
    }
    var head = '<div class="pt-head">' +
      '<button class="pt-box f' + (on ? ' on' : '') + '" type="button" data-act="paper-toggle" data-topic="' + t.id + '" aria-pressed="' + (on ? 'true' : 'false') + '" aria-label="' + (on ? '移出组卷：' : '加入组卷：') + esc(t.name) + '" data-fk="toggle:' + t.id + '"' + (auto ? ' data-autofocus' : '') + '>' + (on ? ZT.icon('check') : '') + '</button>' +
      '<div class="pt-name"><h4>' + esc(t.name) + '</h4><span class="pt-meta">' + esc(t.domain) + ' · ' + ZT.typeLabel(t.type) + ' · 共 ' + qc + ' 题</span></div>' +
    '</div>';
    if (!on) {
      return '<div class="paper-topic" data-topic="' + t.id + '">' + head +
        '<div class="pt-foot"><span class="pt-add">' + ZT.icon('check') + ' 加入组卷</span><span class="pt-types-sum">' + esc(paperTypeSummary(qtypes)) + '</span></div>' +
      '</div>';
    }
    var avail = paperAvailable(t, entry.types);
    var max = Math.min(PAPER_MAX_PER_TOPIC, avail);
    if (max < 1) max = 1;
    var typeBtns = PAPER_TYPE_KEYS.map(function (k) {
      var n = qtypes[k] || 0;
      var active = entry.types.indexOf(k) !== -1;
      return '<button class="ptype f' + (active ? ' on' : '') + '" type="button" data-act="paper-type" data-topic="' + t.id + '" data-type="' + k + '" data-fk="type:' + k + ':' + t.id + '" aria-pressed="' + (active ? 'true' : 'false') + '"' + (n ? '' : ' disabled') + '>' +
        ZT.qtypeLabel(k) + ' <em>' + n + '</em></button>';
    }).join('');
    var typeHint = entry.types.length ? ('已限定 ' + entry.types.length + ' 种题型') : '不限题型（该知识点的全部题型）';
    var atTotal = totalCount >= PAPER_MAX_TOTAL;
    return '<div class="paper-topic selected" data-topic="' + t.id + '">' + head +
      '<div class="pt-controls">' +
        '<div class="pt-row"><span class="pt-label">题量</span>' +
          '<div class="stepper">' +
            '<button class="step f" type="button" data-act="paper-count" data-topic="' + t.id + '" data-delta="-1" data-fk="minus:' + t.id + '"' + (entry.count <= 1 ? ' disabled' : '') + ' aria-label="减少一题">−</button>' +
            '<b class="step-val">' + entry.count + '</b>' +
            '<button class="step f" type="button" data-act="paper-count" data-topic="' + t.id + '" data-delta="1" data-fk="plus:' + t.id + '"' + (entry.count >= max || atTotal ? ' disabled' : '') + ' aria-label="增加一题">+</button>' +
          '</div>' +
          '<span class="pt-avail">当前题型可选 ' + avail + ' 题</span>' +
        '</div>' +
        '<div class="pt-row"><span class="pt-label">题型</span><div class="pt-types">' + typeBtns + '</div></div>' +
        '<div class="pt-tip">' + typeHint + '；点已选题型可取消，全部取消即不限题型</div>' +
      '</div>' +
    '</div>';
  }

  function paperBarHtml(sel) {
    var ids = Object.keys(sel);
    var total = paperTotalCount(sel);
    var over = ids.length > PAPER_MAX_ITEMS || total > PAPER_MAX_TOTAL;
    var chips = ids.map(function (id) {
      var e = sel[id];
      return '<button class="pb-chip f" type="button" data-act="paper-toggle" data-topic="' + id + '" data-fk="chip:' + id + '" title="点击移出组卷">' +
        esc(e.name || id) + ' <em>' + e.count + '</em> ' + ZT.icon('cross') + '</button>';
    }).join('');
    var canStart = ids.length > 0 && !over;
    return '<div class="pb-info"><b>已选 ' + ids.length + ' 个知识点</b><span>共 ' + total + ' 题' + (over ? ' · 超出上限' : '') + '</span></div>' +
      (ids.length ? '<div class="pb-chips">' + chips + '</div>' : '<div class="pb-empty">在下面勾选知识点，再为每个知识点设定题量和题型</div>') +
      '<div class="pb-actions">' +
        (ids.length ? '<button class="btn ghost f" type="button" data-act="paper-clear">清空</button>' : '') +
        '<button class="btn primary big f" type="button" data-act="paper-start"' + (canStart ? '' : ' disabled') + '>' + ZT.icon('play') + ' 开始组卷</button>' +
      '</div>';
  }

  ZT.paperAvailable = paperAvailable;
  ZT.paperTotalCount = paperTotalCount;

  ZT.paperFindTopic = function (id) {
    var ps = ZT._paper;
    if (!ps || !ps.active) return null;
    for (var i = 0; i < ps.active.chapters.length; i++) {
      var ts = ps.active.chapters[i].topics;
      for (var j = 0; j < ts.length; j++) if (ts[j].id === id) return ts[j];
    }
    return null;
  };

  ZT.paperRefresh = function (focusKey) {
    var ps = ZT._paper;
    if (!ps || !ps.active) return;
    var sel = ps.sel;
    var total = paperTotalCount(sel);
    var body = document.getElementById('paper-body');
    var bar = document.getElementById('paper-bar');
    if (body) {
      body.innerHTML = ps.active.chapters.map(function (ch) {
        return '<section class="chapter">' +
          '<div class="chapter-head"><h3>' + esc(ch.title) + '</h3><span>' + ch.topics.length + ' 个知识点</span></div>' +
          '<div class="topic-grid paper-grid">' + ch.topics.map(function (t) { return paperCardHtml(t, sel, false, total); }).join('') + '</div>' +
          '</section>';
      }).join('');
    }
    if (bar) bar.innerHTML = paperBarHtml(sel);
    var target = null;
    if (focusKey) target = document.querySelector('[data-fk="' + focusKey + '"]');
    if (target && target.disabled) target = null;
    if (!target && focusKey) {
      var parts = focusKey.split(':');
      var tid = parts[parts.length - 1];
      target = document.querySelector('#paper-body [data-fk="toggle:' + tid + '"]');
      if (target && target.disabled) target = null;
    }
    if (!target) target = document.querySelector('#paper-body .f:not([disabled])') || document.querySelector('#paper-bar .f:not([disabled])');
    if (target) ZT.focusEl(target);
  };

  ZT.viewPaper = async function (code, grade) {
    await ZT.fetchMeta();
    var data = await ZT.fetchSubject(code);
    var meta = data.meta;
    var sub = { color: meta.color, short: meta.short, name: meta.name, tint: meta.tint };
    var groups = data.groups;
    if (!groups.length) return '<div class="panel"><h2>暂无内容</h2></div>';

    var active = null;
    var saved = null;
    try { saved = window.localStorage.getItem('zhitu.grade.' + code); } catch (e) { saved = null; }
    var want = grade || saved;
    if (want) active = groups.filter(function (g) { return g.label === want; })[0] || null;
    if (!active) active = groups[0];

    var ps = paperState(code);
    ps.active = active;
    var sel = ps.sel;

    var tabs = groups.map(function (g) {
      var on = g.label === active.label;
      return '<a class="gtab f' + (on ? ' active' : '') + '" href="#/paper/' + code + '/' + encodeURIComponent(g.label) + '" data-grade="' + esc(g.label) + '">' +
        esc(g.label) + '<em>' + g.count + '</em></a>';
    }).join('');

    var firstSelectable = true;
    var chaptersHtml = active.chapters.map(function (ch) {
      var cards = ch.topics.map(function (t) {
        var auto = false;
        if (firstSelectable && (t.questionCount || 0) > 0) { firstSelectable = false; auto = true; }
        return paperCardHtml(t, sel, auto, paperTotalCount(sel));
      }).join('');
      return '<section class="chapter">' +
        '<div class="chapter-head"><h3>' + esc(ch.title) + '</h3><span>' + ch.topics.length + ' 个知识点</span></div>' +
        '<div class="topic-grid paper-grid">' + cards + '</div>' +
        '</section>';
    }).join('');

    return '' +
      '<div class="page-head">' +
        '<a class="backlink f" href="#/s/' + code + '/' + encodeURIComponent(active.label) + '">' + ZT.icon('arrowLeft') + ' ' + esc(meta.name) + ' · ' + esc(active.label) + '</a>' +
        '<div class="ph-row">' +
          '<div class="ph-title">' + tile(sub) + '<div><h1>自主组卷</h1><p class="ph-sub">' + esc(meta.name) + ' · 勾选知识点，为每个知识点分别设定题量和题型；可切换册次跨册选题</p></div></div>' +
        '</div>' +
      '</div>' +
      '<div class="grade-tabs" role="tablist">' + tabs + '</div>' +
      '<div class="paper-bar" id="paper-bar">' + paperBarHtml(sel) + '</div>' +
      '<div class="chapters" id="paper-body">' + chaptersHtml + '</div>' +
      '<p class="foot-note">每个知识点最多抽 ' + PAPER_MAX_PER_TOPIC + ' 题，一张卷最多 ' + PAPER_MAX_TOTAL + ' 题、' + PAPER_MAX_ITEMS + ' 个知识点。题目由 AI 生成、未经教师审核，仅供学习参考。</p>';
  };

  // ======================= 试卷导出（A4 / PDF） =======================

  var PRINT_SECS = [
    { key: 'choice', name: '选择题' },
    { key: 'numeric', name: '填空题' },
    { key: 'short', name: '简答题' },
    { key: 'self', name: '开放题' }
  ];
  var CN_NUM = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];

  function printDate(ts) {
    var d = new Date(ts || Date.now());
    return d.getFullYear() + ' 年 ' + (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日';
  }

  function printChoicesHtml(q) {
    var list = q.choices || [];
    var hasFig = list.some(function (c) { return !!c.figure; });
    var longText = list.some(function (c) { return (c.text || '').length > 12; });
    // 带图形的选项横向并排；纯文字选项短的两列、长的单列
    var cols = hasFig ? ' fig-cols' : (longText ? ' one-col' : '');
    return '<div class="pq-choices' + cols + '">' + list.map(function (c) {
      var body = '';
      if (c.figure) body += '<span class="pq-cfig">' + c.figure + '</span>';
      if (!(q.hideChoiceText && c.figure)) body += '<span class="pq-ctext">' + esc(c.text) + '</span>';
      return '<div class="pq-opt"><b class="pq-ckey">' + esc(c.key) + '．</b><span class="pq-cbody">' + body + '</span></div>';
    }).join('') + '</div>';
  }

  function printQuestionHtml(q) {
    var html = '<div class="pq pq-' + esc(q.type) + '">';
    html += '<div class="pq-prompt"><span class="pq-no">' + q.printNo + '．</span><span class="pq-ptext">' + esc(q.prompt) + '</span></div>';
    if (q.figure) html += '<div class="pq-figure">' + q.figure + '</div>';
    if (q.type === 'choice') {
      html += printChoicesHtml(q);
    } else if (q.type === 'numeric') {
      html += '<div class="pq-write pq-write-num"><span class="pq-wlabel">答：</span><i class="pq-wline"></i></div>';
    } else if (q.type === 'short') {
      html += '<div class="pq-write"><i class="pq-wline"></i><i class="pq-wline"></i><i class="pq-wline"></i></div>';
    } else {
      html += '<div class="pq-write"><i class="pq-wline"></i><i class="pq-wline"></i><i class="pq-wline"></i><i class="pq-wline"></i><i class="pq-wline"></i></div>';
    }
    html += '</div>';
    return html;
  }

  function printKeyHtml(q) {
    return '<div class="pk-item">' +
      '<div class="pk-head"><b class="pk-no">' + q.printNo + '．</b>' +
        '<span class="pk-tag">' + ZT.qtypeLabel(q.type) + '</span>' +
        '<span class="pk-topic">' + esc(q.topicName) + (q.groupLabel ? ' · ' + esc(q.groupLabel) : '') + '</span>' +
      '</div>' +
      '<div class="pk-ans"><span class="pk-label">答案</span>' + esc(q.answer || '') + '</div>' +
      (q.explanation ? '<div class="pk-exp"><span class="pk-label">解析</span>' + esc(q.explanation) + '</div>' : '') +
    '</div>';
  }

  ZT.viewPrint = async function (sessionId) {
    var data;
    try {
      data = await ZT.api('GET', '/api/sessions/' + encodeURIComponent(sessionId) + '/paper');
    } catch (err) {
      return '<div class="panel empty-panel"><h2>试卷暂时无法导出</h2><p>' + esc(err.message || '这组练习可能已过期，请重新组卷') + '</p>' +
        '<div class="actions"><a class="btn primary f" href="#/" data-autofocus>回首页</a><a class="btn f" href="#/study">返回答题</a></div></div>';
    }
    var qs = data.questions || [];
    var items = data.items || [];
    var names = items.map(function (x) { return x.topicName; });
    var scope = names.length > 6
      ? names.slice(0, 6).join('、') + ' 等 ' + names.length + ' 个知识点'
      : names.join('、');
    var title = (data.subjectName ? data.subjectName + ' · ' : '') + '自主组卷';
    var sub = '命题范围：' + scope + ' · 共 ' + data.total + ' 题 · ' + printDate(data.createdAt);

    var groups = [];
    PRINT_SECS.forEach(function (sec) {
      var list = qs.filter(function (q) { return q.type === sec.key; });
      if (list.length) groups.push({ name: sec.name, list: list });
    });
    // 按试卷上的印刷顺序（选择题 → 填空题 → 简答题 → 开放题）重新连续编号，答案页沿用同一编号
    var ordered = [];
    groups.forEach(function (g) {
      g.list.forEach(function (q) { q.printNo = ordered.length + 1; ordered.push(q); });
    });
    var secHtml = groups.map(function (g, i) {
      return '<section class="psheet-sec">' +
        '<h2 class="psheet-sec-title"><span>' + (CN_NUM[i] || (i + 1)) + '、' + g.name + '</span><small>（共 ' + g.list.length + ' 题）</small></h2>' +
        g.list.map(printQuestionHtml).join('') +
      '</section>';
    }).join('');

    var backHref = (ZT.state.session && ZT.state.session.sessionId === sessionId) ? '#/study' : '#/';
    var backLabel = backHref === '#/study' ? '返回答题' : '回首页';

    return '<div class="print-wrap">' +
      '<div class="print-bar no-print">' +
        '<a class="backlink f" href="' + backHref + '">' + ZT.icon('arrowLeft') + ' ' + backLabel + '</a>' +
        '<div class="print-actions">' +
          '<button class="btn primary big f" type="button" data-act="print-paper" data-autofocus>' + ZT.icon('download') + ' 打印 / 导出 PDF</button>' +
        '</div>' +
        '<p class="print-tip">点「打印 / 导出 PDF」后，在浏览器的打印窗口里把「目标打印机」选为 <b>「另存为 PDF」</b>，纸张 <b>A4</b>，边距保持默认即可保存为 PDF 文件；也可以直接打印纸质版。试卷按 A4 排版，参考答案与解析会自动另起一页。</p>' +
      '</div>' +
      '<article class="sheet" id="paper-sheet">' +
        '<header class="sheet-head">' +
          '<div class="sh-kicker">知图 · 自主组卷</div>' +
          '<h1 class="sh-title">' + esc(title) + '</h1>' +
          '<p class="sh-sub">' + esc(sub) + '</p>' +
          '<div class="sh-info">' +
            '<span><em>姓名</em><i></i></span>' +
            '<span><em>班级</em><i></i></span>' +
            '<span><em>用时</em><i></i></span>' +
            '<span><em>得分</em><i></i></span>' +
          '</div>' +
          '<p class="sh-note">本卷由「知图」根据所选知识点自动抽题生成；题目由 AI 生成、未经教师审核，仅供学习参考。</p>' +
        '</header>' +
        secHtml +
        '<section class="psheet-key" id="paper-key">' +
          '<h2 class="psheet-sec-title"><span>参考答案与解析</span><small>（共 ' + ordered.length + ' 题）</small></h2>' +
          ordered.map(printKeyHtml).join('') +
        '</section>' +
      '</article>' +
    '</div>';
  };

  // ======================= 公共：渲染后钩子 =======================

  function bindSearch(id) {
    var form = document.getElementById(id);
    if (!form) return;
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var input = document.getElementById(id + '-q');
      var v = input && input.value ? input.value.trim() : '';
      if (!v) { ZT.toast('先输入要搜索的关键词', 'warn'); return; }
      ZT.go('#/search/' + encodeURIComponent(v));
    });
  }

  ZT.afterRender = function (r) {
    bindSearch('home-search');
    bindSearch('search-page');
    if (r && r.name === 'study' && ZT.studyAfterRender) ZT.studyAfterRender();
    if (r && r.name === 'topic') {
      setTimeout(ZT.drawEgo, 30);
    }
    if (r && r.name === 'me') {
      var inp = document.getElementById('new-prof-name');
      if (inp) {
        inp.addEventListener('keydown', function (e) {
          if (e.key === 'Enter' || e.keyCode === 13) {
            e.preventDefault();
            ZT.app.createProfile();
          }
        });
      }
    }
  };

  var resizeTimer = null;
  window.addEventListener('resize', function () {
    if (resizeTimer) clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      if (document.getElementById('ego')) ZT.drawEgo();
    }, 120);
  });

})();
