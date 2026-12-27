/* 知图 · 学习会话界面：答题、自评、反馈、诊断报告 / 练习结果 */
(function () {
  'use strict';

  var ZT = window.ZT;
  var esc = ZT.esc;

  var MODE_BADGE = { diagnose: '前置诊断', practice: '练习', paper: '自主组卷', review: '错题复习' };

  function diffDots(d) {
    var n = ({ basic: 1, standard: 2, advanced: 3, challenge: 4 })[d] || 1;
    var out = '';
    for (var i = 1; i <= 4; i++) out += '<i class="' + (i <= n ? 'on' : '') + '"></i>';
    return '<span class="diff-dots">' + out + '</span><span class="diff-text">' + ZT.diffLabel(d) + '</span>';
  }

  function renderStudy() {
    if (ZT.state.route && ZT.state.route.name !== 'study') return;
    var main = document.getElementById('main');
    if (!main) return;
    main.innerHTML = viewStudyHtml();
    if (ZT.studyAfterRender) ZT.studyAfterRender();
    ZT.focusInitial();
    window.scrollTo(0, 0);
  }

  // ---------------- 开始 / 退出 ----------------

  ZT.startSession = function (params) {
    var token = (ZT._sessToken || 0) + 1;
    ZT._sessToken = token;
    ZT.state.session = { stage: 'loading', params: params };
    if (location.hash === '#/study') {
      renderStudy();
    } else {
      location.hash = '#/study';
    }
    var body = {};
    for (var k in params) if (Object.prototype.hasOwnProperty.call(params, k) && params[k] != null) body[k] = params[k];
    body.profileId = ZT.state.profileId;
    ZT.api('POST', '/api/sessions', body).then(function (res) {
      if (token !== ZT._sessToken) return;
      ZT.state.session = {
        stage: 'ask',
        params: params,
        sessionId: res.sessionId,
        mode: res.mode,
        title: res.title,
        subtitle: res.subtitle,
        subject: res.subject,
        targetId: res.targetId || (res.config && res.config.targetId) || null,
        config: res.config || null,
        question: res.question,
        progress: res.progress,
        lastQuestion: null,
        feedback: null,
        next: null,
        report: null,
        revealed: null,
        note: '',
        chosen: null,
        chosenText: null
      };
      if (ZT.state.route && ZT.state.route.name === 'study') renderStudy();
    }).catch(function (err) {
      if (token !== ZT._sessToken) return;
      ZT.state.session = null;
      ZT.toast(err.message || '没能开始，请稍后再试', 'bad');
      if (location.hash === '#/study') ZT.go('#/');
    });
  };

  ZT.exitStudy = function () {
    ZT._sessToken = (ZT._sessToken || 0) + 1;
    ZT.state.session = null;
    if (location.hash === '#/' || location.hash === '') ZT.render();
    else ZT.go('#/');
  };

  // ---------------- 提交答案 ----------------

  function currentSession() {
    var s = ZT.state.session;
    if (!s || s.stage !== 'ask') return null;
    return s;
  }

  ZT.submitChoice = function (key) {
    var s = currentSession();
    if (!s) return;
    s.chosen = key;
    s.chosenText = key;
    send({ choice: key });
  };

  ZT.submitNumeric = function () {
    var s = currentSession();
    if (!s) return;
    var input = document.getElementById('num-input');
    var v = input ? String(input.value || '').trim() : '';
    if (!v) {
      ZT.toast('先输入答案，或用下方数字键点一个', 'warn');
      if (input) ZT.focusEl(input);
      return;
    }
    s.chosenText = v;
    send({ input: v });
  };

  ZT.submitShort = function () {
    var s = currentSession();
    if (!s) return;
    var input = document.getElementById('short-input');
    var v = input ? String(input.value || '').trim() : '';
    if (!v) {
      ZT.toast('写出你的答案再提交；不会的话点「不会，看答案」', 'warn');
      if (input) ZT.focusEl(input);
      return;
    }
    s.chosenText = v;
    send({ input: v });
  };

  ZT.giveUp = function () {
    var s = currentSession();
    if (!s) return;
    s.chosenText = '';
    send({ giveUp: true });
  };

  ZT.selfJudge = function (ok) {
    var s = ZT.state.session;
    if (!s || s.stage !== 'selfcheck') return;
    send({ selfJudged: !!ok });
  };

  ZT.keypadPress = function (key) {
    var input = document.getElementById('num-input');
    if (!input) return;
    var v = input.value || '';
    if (key === 'back') v = v.slice(0, -1);
    else if (key === 'clear') v = '';
    else if (v.length < 28) v += key;
    input.value = v;
  };

  ZT.nextQuestion = function () {
    var s = ZT.state.session;
    if (!s) return;
    if (s.report) {
      s.stage = 'report';
      renderStudy();
      return;
    }
    if (s.next) {
      s.question = s.next;
      s.next = null;
      s.stage = 'ask';
      s.feedback = null;
      s.lastQuestion = null;
      s.chosen = null;
      s.chosenText = null;
      renderStudy();
    }
  };

  function send(body) {
    var s = ZT.state.session;
    if (!s || s._sending) return;
    s._sending = true;
    s.lastQuestion = s.question;
    ZT.api('POST', '/api/sessions/' + encodeURIComponent(s.sessionId) + '/answer', body).then(function (res) {
      s._sending = false;
      if (ZT.state.session !== s) return;
      if (res.status === 'selfcheck') {
        s.stage = 'selfcheck';
        s.revealed = res.revealed || {};
        s.note = res.note || '';
        renderStudy();
        return;
      }
      s.stage = 'feedback';
      s.feedback = res.feedback;
      s.next = res.next || null;
      s.report = res.report || null;
      s.progress = res.progress || s.progress;
      renderStudy();
      if (res.status === 'done') ZT.fetchSummary();
    }).catch(function (err) {
      s._sending = false;
      if (ZT.state.session !== s) return;
      ZT.toast(err.message || '提交失败，请再试一次', 'bad');
      if (err.status === 404 || err.status === 409) {
        ZT.state.session = null;
        renderStudy();
      }
    });
  }

  // ---------------- HTML 片段 ----------------

  function progressBar(s) {
    var q = (s.stage === 'ask' || s.stage === 'selfcheck') ? s.question : (s.lastQuestion || s.question);
    if (!q) return { text: '', pct: 0 };
    var idx = q.index || 0, total = q.total || 0;
    var text;
    if (s.mode === 'diagnose') text = '已答 ' + idx + ' 题 · 最多 ' + total + ' 题';
    else text = '第 ' + idx + ' / ' + total + ' 题';
    var pct = total ? Math.min(100, Math.round(idx / total * 100)) : 0;
    return { text: text, pct: pct };
  }

  function qMeta(q, s) {
    var out = '<div class="q-meta">';
    if (s.mode === 'diagnose') out += '<span class="q-index">已答第 ' + q.index + ' 题</span>';
    else out += '<span class="q-index">第 ' + q.index + ' / ' + q.total + ' 题</span>';
    out += '<span class="q-diff">' + diffDots(q.difficulty) + '</span>';
    out += '<span class="tag soft">' + ZT.qtypeLabel(q.type) + '</span>';
    if (q.attempt > 0) out += '<span class="tag retry">补习后复测</span>';
    out += '</div>';
    return out;
  }

  function qTopic(q, s) {
    return '<div class="q-topic"><span class="qt-label">' + (s.mode === 'diagnose' ? '正在检查' : '所属知识点') + '</span>' +
      '<b>' + esc(q.topicName) + '</b><span class="qt-loc">' + esc(q.groupLabel) + ' · ' + esc(q.topicSubjectName) + '</span></div>';
  }

  function choicesHtml(q, opts) {
    opts = opts || {};
    var review = !!opts.review;
    var fb = opts.feedback || null;
    var chosen = opts.chosen || null;
    var correctKey = review && fb ? String(fb.correctAnswer || '').trim().charAt(0).toUpperCase() : null;
    var hasFig = q.choices.some(function (c) { return !!c.figure; });
    var longText = q.choices.some(function (c) { return (c.text || '').length > 14; });
    var cols = (hasFig || longText) ? ' one-col' : '';
    if (hasFig && q.choices.length && !q.hideChoiceText) cols += ' fig-cols';
    var first = true;
    return '<div class="choices' + cols + '">' + q.choices.map(function (c) {
      var body = '';
      if (c.figure) body += '<span class="c-fig">' + c.figure + '</span>';
      if (!(q.hideChoiceText && c.figure)) body += '<span class="c-text">' + esc(c.text) + '</span>';
      if (!review) {
        var focus = first ? ' data-autofocus' : '';
        first = false;
        return '<button class="choice f" type="button" data-choice="' + esc(c.key) + '"' + focus + '>' +
          '<span class="c-key">' + esc(c.key) + '</span><span class="c-body">' + body + '</span></button>';
      }
      var cls = 'choice review';
      var mark = '';
      if (c.key === correctKey) { cls += ' correct'; mark = '<span class="c-mark ok">' + ZT.icon('check') + ' 正确答案</span>'; }
      if (chosen && c.key === chosen && c.key !== correctKey) { cls += ' wrong'; mark = '<span class="c-mark bad">' + ZT.icon('cross') + ' 你的选择</span>'; }
      if (chosen && c.key === chosen && c.key === correctKey) { cls += ' chosen'; mark = '<span class="c-mark ok">' + ZT.icon('check') + ' 你选对了</span>'; }
      return '<div class="' + cls + '"><span class="c-key">' + esc(c.key) + '</span><span class="c-body">' + body + '</span>' + mark + '</div>';
    }).join('') + '</div>';
  }

  function keypadHtml() {
    var keys = [
      ['7', '7'], ['8', '8'], ['9', '9'], ['back', '⌫'],
      ['4', '4'], ['5', '5'], ['6', '6'], [',', ','],
      ['1', '1'], ['2', '2'], ['3', '3'], ['-', '−'],
      ['0', '0'], ['.', '.'], ['/', '/'], ['clear', '清空']
    ];
    return '<div class="keypad" role="group" aria-label="数字键盘">' + keys.map(function (k) {
      return '<button class="key f' + (k[0] === 'back' || k[0] === 'clear' ? ' key-fn' : '') + '" type="button" data-key="' + esc(k[0]) + '">' + k[1] + '</button>';
    }).join('') + '</div>';
  }

  function answerArea(q) {
    if (q.type === 'choice') {
      return '<div class="answer-area">' + choicesHtml(q, {}) + '</div>';
    }
    if (q.type === 'numeric') {
      var multi = (q.maxItems || 1) > 1;
      var hint = multi
        ? '本题有 ' + q.maxItems + ' 个答案：依次填写，用逗号隔开（如 3, -2）。可以填分数，如 1/2。'
        : '填写一个数值；分数写成 1/2 这样即可。电脑上可以直接打字，电视上用右边的数字键。';
      return '<div class="answer-area numeric-area">' +
        '<div class="num-main">' +
          '<input id="num-input" class="f num-input" type="text" inputmode="decimal" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" placeholder="在这里写答案" data-autofocus>' +
          '<p class="num-hint">' + hint + '</p>' +
          '<div class="num-actions">' +
            '<button class="btn primary big f" type="button" data-act="submit-numeric">提交答案</button>' +
            '<button class="btn ghost f" type="button" data-act="give-up">不会，看答案</button>' +
          '</div>' +
        '</div>' +
        keypadHtml() +
      '</div>';
    }
    if (q.type === 'short') {
      return '<div class="answer-area short-area">' +
        '<input id="short-input" class="f text-input" type="text" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" placeholder="写出你的答案" data-autofocus>' +
        '<p class="num-hint">简答题会先和参考答案做精确比对；写法不一样（比如 2x+1 和 1+2x）时，可以对照参考答案自评。</p>' +
        '<div class="num-actions">' +
          '<button class="btn primary big f" type="button" data-act="submit-short">提交答案</button>' +
          '<button class="btn ghost f" type="button" data-act="give-up">不会，看答案</button>' +
        '</div>' +
      '</div>';
    }
    // self 开放题
    return '<div class="answer-area self-area">' +
      '<p class="num-hint">这是一道开放题：先在纸上或心里把答案写出来，再查看参考答案，如实给自己评分。</p>' +
      '<div class="num-actions"><button class="btn primary big f" type="button" data-act="give-up" data-autofocus>查看参考答案</button></div>' +
    '</div>';
  }

  function reviewArea(q, s) {
    var fb = s.feedback;
    if (q.type === 'choice') {
      return '<div class="answer-area">' + choicesHtml(q, { review: true, feedback: fb, chosen: s.chosen }) + '</div>';
    }
    var mine = s.chosenText ? esc(s.chosenText) : '<span class="muted">未作答</span>';
    return '<div class="ans-review">' +
      '<span class="ar-mine">你的作答：<b class="' + (fb.correct ? 'ok' : 'bad') + '">' + mine + '</b></span>' +
      '<span class="ar-right">正确答案：<b>' + esc(fb.correctAnswer) + '</b></span>' +
    '</div>';
  }

  function feedbackBanner(s) {
    var fb = s.feedback;
    var title;
    if (fb.correct) title = fb.self ? '自评：这题答对了' : '答对了';
    else title = fb.self ? '自评：这题没答对' : '没答对，先看看解析';
    var nextLabel = s.report ? (s.mode === 'diagnose' ? '查看诊断报告' : '查看本次结果') : '下一题';
    return '<div class="fb ' + (fb.correct ? 'good' : 'bad') + '">' +
      '<div class="fb-head"><span class="fb-ico">' + (fb.correct ? ZT.icon('check') : ZT.icon('cross')) + '</span><h3>' + title + '</h3>' +
      (fb.self ? '<span class="fb-tag">自评</span>' : '') + '</div>' +
      (fb.type !== 'choice' ? '<p class="fb-ans">正确答案：<b>' + esc(fb.correctAnswer) + '</b></p>' : '') +
      '<p class="fb-exp"><span>解析</span>' + esc(fb.explanation) + '</p>' +
    '</div>' +
    '<div class="fb-next"><button class="btn primary big f" type="button" data-act="next-question" data-autofocus>' + esc(nextLabel) + ' ' + ZT.icon('arrowRight') + '</button>' +
    (s.report ? '' : '<span class="fb-tip">也可以按遥控器的「确定 / OK」键继续</span>') + '</div>';
  }

  function questionCard(q, s, review) {
    var html = '<section class="q-card' + (review ? ' is-review' : '') + '">';
    html += qMeta(q, s);
    html += qTopic(q, s);
    html += '<div class="q-prompt">' + esc(q.prompt) + '</div>';
    if (q.figure) html += '<div class="q-figure">' + q.figure + '</div>';
    if (!review) html += answerArea(q);
    else { html += reviewArea(q, s); html += feedbackBanner(s); }
    html += '</section>';
    return html;
  }

  function selfcheckCard(s) {
    var q = s.question;
    var rv = s.revealed || {};
    var html = '<section class="q-card">';
    html += qMeta(q, s);
    html += qTopic(q, s);
    html += '<div class="q-prompt">' + esc(q.prompt) + '</div>';
    if (q.figure) html += '<div class="q-figure">' + q.figure + '</div>';
    html += '<div class="reveal-panel">' +
      '<div class="reveal-label">参考答案</div>' +
      '<p class="reveal-answer">' + esc(rv.answer || '') + '</p>' +
      '<div class="reveal-label">解析</div>' +
      '<p class="reveal-exp">' + esc(rv.explanation || '') + '</p>' +
      (s.note ? '<p class="reveal-note">' + esc(s.note) + '</p>' : '') +
      '<div class="self-judge">' +
        '<button class="btn ok big f" type="button" data-act="self-judge" data-ok="1" data-autofocus>' + ZT.icon('check') + ' 我答对了</button>' +
        '<button class="btn bad big f" type="button" data-act="self-judge" data-ok="0">' + ZT.icon('cross') + ' 我没答对</button>' +
      '</div>' +
    '</div></section>';
    return html;
  }

  // ---------------- 报告 ----------------

  function targetStatusText(r) {
    if (r.targetStatus === 'mastered') return r.targetHow === 'remediated' ? '先补后测 · 已通过' : '已掌握';
    if (r.targetStatus === 'weak') return '还需要再学';
    return '本次未查完';
  }

  function diagnoseReport(r) {
    var html = '<div class="report">';
    html += '<div class="report-hero status-' + r.targetStatus + '">' +
      '<span class="rh-badge">' + targetStatusText(r) + '</span>' +
      '<h2>' + esc(r.adviceTitle) + '</h2>' +
      '<ul class="rh-lines">' + r.adviceLines.map(function (l) { return '<li>' + esc(l) + '</li>'; }).join('') + '</ul>' +
      '<div class="rh-stats"><span>目标知识点：<b>' + esc(r.target.name) + '</b>（' + esc(r.target.subjectName) + ' · ' + esc(r.target.groupLabel) + '）</span>' +
      '<span>共答 <b>' + r.asked + '</b> 题 · 答对 <b>' + r.correct + '</b> 题</span></div>' +
    '</div>';

    if (r.focus && r.focus.length) {
      html += '<section class="panel"><h2>' + (r.targetStatus === 'weak' ? '建议按这个顺序补' : (r.focus.length > 4 ? '先补这些薄弱点' : '可以顺手补一补')) + ' <span class="count">' + r.focus.length + '</span></h2>' +
        '<div class="focus-list">' + r.focus.map(function (t, i) {
          return '<a class="focus-item f" href="#/t/' + t.id + '">' +
            '<span class="fi-num">' + (i + 1) + '</span>' +
            '<span class="fi-main"><strong>' + esc(t.name) + '</strong><span>' + esc(t.subjectName) + ' · ' + esc(t.groupLabel) + ' · ' + esc(t.chapterTitle) + '</span></span>' +
            '<span class="fi-go">看讲解 ' + ZT.icon('arrowRight') + '</span></a>';
        }).join('') + '</div></section>';
    }

    html += '<div class="two-col">' +
      '<section class="panel"><h2>这次确认已掌握 <span class="count">' + r.mastered.length + '</span></h2>' +
        (r.mastered.length ? '<div class="chips">' + r.mastered.map(function (t) {
          return '<a class="chip f ok" href="#/t/' + t.id + '">' + ZT.icon('check') + ' ' + esc(t.name) + '</a>';
        }).join('') + '</div>' : '<p class="muted">这次还没有确认已掌握的知识点。</p>') +
      '</section>' +
      '<section class="panel"><h2>需要加强 / 待确认 <span class="count">' + (r.weak.length + r.unresolved.length) + '</span></h2>' +
        ((r.weak.length + r.unresolved.length)
          ? '<div class="chips">' +
            r.weak.map(function (t) { return '<a class="chip f bad" href="#/t/' + t.id + '">' + esc(t.name) + ' · ' + esc(t.groupLabel) + '</a>'; }).join('') +
            r.unresolved.map(function (t) { return '<a class="chip f pending" href="#/t/' + t.id + '">' + esc(t.name) + ' · 待确认</a>'; }).join('') +
            '</div>'
          : '<p class="muted">没有需要加强的知识点。</p>') +
      '</section>' +
    '</div>';

    html += '<div class="report-actions">' +
      '<button class="btn primary big f" type="button" data-act="retry-session" data-autofocus>' + ZT.icon('refresh') + ' 再诊断一次</button>' +
      '<a class="btn f" href="#/t/' + r.target.id + '">回到知识点</a>' +
      '<a class="btn f" href="#/s/' + r.target.subject + '/' + encodeURIComponent(r.target.groupLabel) + '">换一个知识点</a>' +
      '<a class="btn ghost f" href="#/">回首页</a>' +
    '</div>';
    html += '<p class="foot-note">诊断结论依据本次作答自动生成，题目与先修关系由 AI 生成、未经教师审核，仅供参考。</p>';
    html += '</div>';
    return html;
  }

  function practiceReport(r, sessionId) {
    var label = r.accuracy >= 85 ? '很棒' : r.accuracy >= 60 ? '不错' : '待加强';
    var html = '<div class="report">';
    html += '<div class="report-hero practice">' +
      '<div class="score-big">' + r.correct + '<small> / ' + r.total + '</small></div>' +
      '<div class="score-copy"><span class="rh-badge">' + label + ' · 正确率 ' + r.accuracy + '%</span>' +
      '<h2>' + esc(r.title) + '</h2>' +
      '<ul class="rh-lines">' + r.lines.map(function (l) { return '<li>' + esc(l) + '</li>'; }).join('') + '</ul></div>' +
    '</div>';

    if (r.wrongTopics && r.wrongTopics.length) {
      html += '<section class="panel"><h2>这次没答对的知识点 <span class="count">' + r.wrongTopics.length + '</span></h2>' +
        '<div class="focus-list">' + r.wrongTopics.map(function (t) {
          return '<a class="focus-item f" href="#/t/' + t.id + '">' +
            '<span class="fi-num bad">' + ZT.icon('cross') + '</span>' +
            '<span class="fi-main"><strong>' + esc(t.name) + '</strong><span>' + esc(t.subjectName) + ' · ' + esc(t.groupLabel) + ' · 错 ' + (t.wrongCount || 1) + ' 题</span></span>' +
            '<span class="fi-go">看讲解 ' + ZT.icon('arrowRight') + '</span></a>';
        }).join('') + '</div></section>';
    }

    html += '<div class="report-actions">' +
      '<button class="btn primary big f" type="button" data-act="retry-session" data-autofocus>' + ZT.icon('refresh') + ' ' + (r.mode === 'paper' ? '再组一张' : '再来一组') + '</button>' +
      (r.mode === 'paper' && sessionId ? '<a class="btn f" href="#/print/' + encodeURIComponent(sessionId) + '">' + ZT.icon('download') + ' 导出试卷 PDF</a>' : '') +
      (r.mode === 'review' ? '<a class="btn f" href="#/wrong">回错题本</a>' : '<a class="btn f" href="#/wrong">看错题本</a>') +
      (r.mode === 'paper' && r.subject ? '<a class="btn f" href="#/paper/' + r.subject + '">重新组卷</a>' : '') +
      (r.targetId ? '<a class="btn f" href="#/t/' + r.targetId + '">回到知识点</a>' : '') +
      '<a class="btn ghost f" href="#/">回首页</a>' +
    '</div></div>';
    return html;
  }

  // ---------------- 主视图 ----------------

  function viewStudyHtml() {
    var s = ZT.state.session;
    if (!s) {
      return '<div class="study-wrap"><div class="panel empty-panel small"><h2>没有正在进行的练习</h2><p>回首页挑一个学科，诊断或练习都会出现在这里。</p>' +
        '<div class="actions"><a class="btn primary f" href="#/" data-autofocus>回首页</a></div></div></div>';
    }
    if (s.stage === 'loading') {
      var p = s.params || {};
      var d = p.mode === 'diagnose' ? '前置诊断' : p.mode === 'review' ? '错题复习' : p.mode === 'paper' ? '自主组卷' : '练习';
      return '<div class="study-wrap"><div class="panel loading-panel"><div class="spinner"></div><h2>正在准备题目…</h2><p class="muted">' + d + ' · 正在从题库里抽题</p></div></div>';
    }

    var bar = progressBar(s);
    var exportBtn = (s.mode === 'paper' && s.sessionId)
      ? '<a class="btn small f st-export" href="#/print/' + encodeURIComponent(s.sessionId) + '">' + ZT.icon('download') + ' 导出 PDF</a>'
      : '';
    var top = '<div class="study-top">' +
      '<button class="backlink f" type="button" data-act="exit-study">' + ZT.icon('arrowLeft') + ' 退出</button>' +
      '<div class="st-head"><span class="mode-badge ' + s.mode + '">' + (MODE_BADGE[s.mode] || '学习') + '</span>' +
      '<h1>' + esc(s.title || '') + '</h1><span class="st-sub">' + esc(s.subtitle || '') + '</span>' + exportBtn + '</div>' +
      '<div class="st-prog"><span class="st-prog-text">' + bar.text + '</span><div class="bar"><i style="width:' + bar.pct + '%"></i></div></div>' +
    '</div>';

    var body = '';
    if (s.stage === 'report') {
      body = s.mode === 'diagnose' ? diagnoseReport(s.report) : practiceReport(s.report, s.sessionId);
      return '<div class="study-wrap mode-' + s.mode + '">' + top + body + '</div>';
    }
    if (s.stage === 'selfcheck') {
      return '<div class="study-wrap mode-' + s.mode + '">' + top + selfcheckCard(s) + '</div>';
    }
    if (s.stage === 'feedback') {
      return '<div class="study-wrap mode-' + s.mode + '">' + top + questionCard(s.lastQuestion, s, true) + '</div>';
    }
    // ask
    var hint = '';
    if (s.mode === 'diagnose' && s.question && s.question.index === 1) {
      hint = '<div class="diag-hint"><b>诊断怎么进行</b><span>先问当前知识点；答错就顺着先修关系追问更基础的知识点，补完再回头复测目标。最多 ' + s.question.total + ' 题。</span></div>';
    }
    body = questionCard(s.question, s, false);
    return '<div class="study-wrap mode-' + s.mode + '">' + top + hint + body + '</div>';
  }

  ZT.viewStudy = function () {
    return Promise.resolve(viewStudyHtml());
  };

  ZT.studyAfterRender = function () {
    var s = ZT.state.session;
    if (!s || s.stage !== 'ask' || !s.question) return;
    if (s.question.type === 'numeric') {
      var ni = document.getElementById('num-input');
      if (ni) {
        ni.addEventListener('keydown', function (e) {
          if (e.key === 'Enter' || e.keyCode === 13) { e.preventDefault(); ZT.submitNumeric(); }
        });
        if (ZT.state.tv) {
          // 电视模式下光标定位到输入框，方向键可进入数字键盘
          ZT.focusEl(ni);
        }
      }
    } else if (s.question.type === 'short') {
      var si = document.getElementById('short-input');
      if (si) {
        si.addEventListener('keydown', function (e) {
          if (e.key === 'Enter' || e.keyCode === 13) { e.preventDefault(); ZT.submitShort(); }
        });
      }
    }
  };

})();
