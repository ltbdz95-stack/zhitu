'use strict';

/**
 * 知图 · 学习会话引擎
 * 四种模式：
 *   diagnose —— 前置诊断：从目标知识点出发，答错就沿先修关系向前回溯出题，补完再回头复测目标
 *   practice —— 练习：按知识点 / 整册 / 整科随机出题
 *   paper    —— 自主组卷：用户自己挑知识点，每个知识点单独设定题量和题型
 *   review   —— 错题复习：重做错题本里还没订正的题
 */

const store = require('./store');
const quiz = require('./quiz');
const profiles = require('./profiles');

const MAX_DIAGNOSE_QUESTIONS = 20;
const MAX_BRANCH = 3; // 每次回溯最多补几个直接先修点

// 自主组卷限制
const PAPER_TYPES = ['choice', 'numeric', 'short', 'self'];
const PAPER_MAX_ITEMS = 40;      // 一次最多选几个知识点
const PAPER_MAX_PER_TOPIC = 20;  // 单个知识点最多抽几题
const PAPER_MAX_TOTAL = 60;      // 一张卷最多几题

const sessions = new Map();

function httpError(status, code, message) {
  var e = new Error(message || code);
  e.status = status || 400;
  e.code = code || 'bad_request';
  return e;
}

function shuffle(arr) {
  var a = arr.slice();
  for (var i = a.length - 1; i > 0; i--) {
    var j = Math.floor(Math.random() * (i + 1));
    var tmp = a[i]; a[i] = a[j]; a[j] = tmp;
  }
  return a;
}

function topicBrief(id) {
  var t = store.topicMap[id];
  if (!t) return null;
  return {
    id: t.id, name: t.name, subject: t.subject, subjectName: t.subjectName,
    grade: t.grade, groupLabel: t.groupLabel, chapterTitle: t.chapterTitle, domain: t.domain
  };
}

function byGrade(a, b) {
  var ta = store.topicMap[a], tb = store.topicMap[b];
  if (!ta || !tb) return 0;
  if (ta.grade !== tb.grade) return ta.grade - tb.grade;
  return ta.id < tb.id ? -1 : 1;
}

function pickQuestionForTopic(topicId) {
  var qs = store.questionsByTopic[topicId] || [];
  if (!qs.length) return null;
  var pool = qs.filter(function (q) { return q.difficulty === 'basic'; });
  if (!pool.length) pool = qs.filter(function (q) { return q.difficulty === 'standard'; });
  if (!pool.length) pool = qs;
  return pool[Math.floor(Math.random() * Math.min(pool.length, 2))];
}

// ================= 创建会话 =================

function createSession(body) {
  body = body || {};
  var mode = body.mode;
  if (['diagnose', 'practice', 'paper', 'review'].indexOf(mode) === -1) throw httpError(400, 'bad_mode', '未知的学习模式');
  var profile = profiles.ensureProfile(body.profileId);
  var now = Date.now();
  var reqCount = parseInt(body.count, 10);
  var count = reqCount > 0 ? Math.min(20, reqCount) : 0; // 0 表示按模式取默认值

  var session = {
    id: 's' + now.toString(36) + Math.floor(Math.random() * 1e6).toString(36),
    profileId: profile.id,
    mode: mode,
    createdAt: now,
    updatedAt: now,
    phase: 'ask',
    current: null,
    pending: null,
    report: null,
    answeredCount: 0,
    correctCount: 0,
    trail: []
  };

  if (mode === 'diagnose') {
    var topic = store.topicMap[body.targetId];
    if (!topic) throw httpError(404, 'topic_not_found', '没有找到这个知识点');
    var qs = store.questionsByTopic[topic.id] || [];
    if (!qs.length) throw httpError(400, 'no_questions', '这个知识点暂时没有题目，无法诊断');
    session.targetId = topic.id;
    session.subject = topic.subject;
    session.subjectName = topic.subjectName;
    session.maxQuestions = MAX_DIAGNOSE_QUESTIONS;
    session.asked = 0;
    session.stack = [{ topicId: topic.id, attempt: 0 }];
    session.mastered = [];
    session.weak = [];
    session.results = [];
    session.usedByTopic = {};
    session.title = '前置诊断 · ' + topic.name;
    session.subtitle = topic.subjectName + ' · ' + topic.groupLabel;
    session.config = { targetId: topic.id };

    sessions.set(session.id, session);
    nextDiagnose(session);
    profiles.setLastStudy(profile, {
      mode: 'diagnose', targetId: topic.id, subject: topic.subject,
      subjectName: topic.subjectName, label: topic.name, at: now
    });
  } else if (mode === 'practice') {
    var queue = [];
    var subjMeta = null;
    var cfg = { targetId: null, subject: null, grade: null, count: count || 8 };
    if (body.targetId) {
      var t2 = store.topicMap[body.targetId];
      if (!t2) throw httpError(404, 'topic_not_found', '没有找到这个知识点');
      var list = store.questionsByTopic[t2.id] || [];
      if (!list.length) throw httpError(400, 'no_questions', '这个知识点暂时没有练习题');
      queue = list.slice(0, count || 6).map(function (q) { return q.id; });
      cfg.targetId = t2.id; cfg.subject = t2.subject; cfg.count = count || 6;
      session.title = '练习 · ' + t2.name;
      session.subtitle = t2.subjectName + ' · ' + t2.groupLabel + ' · 共 ' + queue.length + ' 题';
    } else {
      var code = body.subject || 'math';
      var sd = store.subjectData[code];
      if (!sd) throw httpError(404, 'subject_not_found', '没有找到这个学科');
      subjMeta = sd.meta;
      var poolTopics = sd.topicIds.slice();
      var gradeLabel = body.grade || null;
      if (gradeLabel) {
        var grp = sd.groups.filter(function (g) { return g.label === gradeLabel; })[0];
        if (!grp) throw httpError(404, 'grade_not_found', '没有找到这个册次');
        poolTopics = [];
        grp.chapters.forEach(function (ch) { ch.topics.forEach(function (id) { poolTopics.push(id); }); });
      }
      poolTopics = poolTopics.filter(function (id) { return (store.questionsByTopic[id] || []).length > 0; });
      if (!poolTopics.length) throw httpError(400, 'no_questions', '这个范围暂时没有题目');
      var target = cfg.count;
      shuffle(poolTopics).forEach(function (tid) {
        if (queue.length >= target) return;
        var q = pickQuestionForTopic(tid);
        if (q && queue.indexOf(q.id) === -1) queue.push(q.id);
      });
      if (!queue.length) throw httpError(400, 'no_questions', '这个范围暂时没有题目');
      cfg.subject = code; cfg.grade = gradeLabel; cfg.count = target;
      session.title = '练习 · ' + subjMeta.name + (gradeLabel ? ' · ' + gradeLabel : '');
      session.subtitle = (gradeLabel ? gradeLabel + ' · ' : '') + '随机 ' + queue.length + ' 题';
    }
    session.queue = queue;
    session.qIndex = 0;
    session.config = cfg;
    session.subject = cfg.subject;
    session.subjectName = store.SUBJECT_BY_CODE[cfg.subject].name;
    session.current = { questionId: queue[0], topicId: store.questionsById[queue[0]].topicId };
    sessions.set(session.id, session);
    profiles.setLastStudy(profile, {
      mode: 'practice', targetId: cfg.targetId || null, subject: cfg.subject,
      subjectName: session.subjectName, grade: cfg.grade || null,
      gradeName: cfg.grade || null, label: session.title, at: now
    });
  } else if (mode === 'paper') {
    // 自主组卷：items = [{ topicId, count, types }]
    var reqItems = Array.isArray(body.items) ? body.items : [];
    if (!reqItems.length) throw httpError(400, 'empty_paper', '请至少选择一个知识点');
    if (reqItems.length > PAPER_MAX_ITEMS) throw httpError(400, 'too_many_items', '一次最多选择 ' + PAPER_MAX_ITEMS + ' 个知识点');
    var paperQueue = [];
    var cfgItems = [];
    var seenTopics = {};
    var reqTotal = 0;
    for (var pi = 0; pi < reqItems.length; pi++) {
      var pit = reqItems[pi] || {};
      var ptopic = store.topicMap[pit.topicId];
      if (!ptopic) throw httpError(404, 'topic_not_found', '没有找到这个知识点');
      if (seenTopics[ptopic.id]) throw httpError(400, 'duplicate_topic', '同一个知识点只能选一次：' + ptopic.name);
      seenTopics[ptopic.id] = true;
      var pall = store.questionsByTopic[ptopic.id] || [];
      if (!pall.length) throw httpError(400, 'no_questions', '「' + ptopic.name + '」暂时没有题目，无法组卷');
      var wantCount = parseInt(pit.count, 10);
      if (!(wantCount >= 1 && wantCount <= PAPER_MAX_PER_TOPIC)) {
        throw httpError(400, 'bad_count', '每个知识点的题量需要在 1–' + PAPER_MAX_PER_TOPIC + ' 之间');
      }
      var ptypes = [];
      if (Array.isArray(pit.types)) {
        for (var ti = 0; ti < pit.types.length; ti++) {
          if (PAPER_TYPES.indexOf(pit.types[ti]) !== -1 && ptypes.indexOf(pit.types[ti]) === -1) ptypes.push(pit.types[ti]);
        }
      }
      var ppool = ptypes.length
        ? pall.filter(function (q) { return ptypes.indexOf(q.type) !== -1; })
        : pall.slice();
      if (!ppool.length) throw httpError(400, 'no_questions', '「' + ptopic.name + '」没有所选题型的题目');
      reqTotal += wantCount;
      if (reqTotal > PAPER_MAX_TOTAL) throw httpError(400, 'too_many_total', '一张卷最多 ' + PAPER_MAX_TOTAL + ' 题');
      var picked = shuffle(ppool).slice(0, wantCount);
      for (var qi = 0; qi < picked.length; qi++) paperQueue.push(picked[qi].id);
      cfgItems.push({
        topicId: ptopic.id, topicName: ptopic.name, subject: ptopic.subject,
        count: picked.length, requested: wantCount, available: ppool.length, types: ptypes
      });
    }
    if (!paperQueue.length) throw httpError(400, 'no_questions', '所选知识点暂时没有题目');
    var paperSubject = cfgItems[0].subject;
    var sameSubject = cfgItems.every(function (x) { return x.subject === paperSubject; });
    if (!sameSubject) paperSubject = null;
    var paperSubjectName = paperSubject ? store.SUBJECT_BY_CODE[paperSubject].name : null;
    var shortCount = cfgItems.filter(function (x) { return x.count < x.requested; }).length;
    session.queue = paperQueue;
    session.qIndex = 0;
    session.subject = paperSubject;
    session.subjectName = paperSubjectName;
    session.title = '自主组卷';
    session.subtitle = (paperSubjectName ? paperSubjectName + ' · ' : '') + cfgItems.length + ' 个知识点 · 共 ' + paperQueue.length + ' 题' +
      (shortCount ? ' · ' + shortCount + ' 个知识点题量不足，已按实际题数抽取' : '');
    session.config = {
      targetId: null, subject: paperSubject, grade: null,
      items: cfgItems, total: paperQueue.length
    };
    session.current = { questionId: paperQueue[0], topicId: store.questionsById[paperQueue[0]].topicId };
    sessions.set(session.id, session);
    profiles.setLastStudy(profile, {
      mode: 'paper', targetId: null, subject: paperSubject, subjectName: paperSubjectName,
      label: '自主组卷', at: now,
      paperItems: cfgItems.map(function (x) { return { topicId: x.topicId, count: x.requested, types: x.types }; })
    });
  } else {
    // review
    var items = profiles.wrongList(profile.id, body.subject || null).filter(function (w) { return !w.corrected; });
    if (!items.length) throw httpError(400, 'no_wrong', '错题本是空的，先去做几道练习吧');
    var pool = shuffle(items.map(function (w) { return w.questionId; }));
    var limit = count || 10;
    pool = pool.slice(0, limit);
    session.queue = pool;
    session.qIndex = 0;
    session.config = { count: limit, subject: body.subject || null };
    session.subject = body.subject || null;
    session.subjectName = body.subject ? store.SUBJECT_BY_CODE[body.subject].name : null;
    session.title = '错题复习';
    session.subtitle = (session.subjectName ? session.subjectName + ' · ' : '') + '共 ' + pool.length + ' 题';
    session.current = { questionId: pool[0], topicId: store.questionsById[pool[0]].topicId };
    sessions.set(session.id, session);
    profiles.setLastStudy(profile, {
      mode: 'review', targetId: null, subject: session.subject, subjectName: session.subjectName,
      label: '错题复习', at: now
    });
  }

  // 清理过期会话
  if (sessions.size > 400) {
    var old = [];
    sessions.forEach(function (s, k) { if (now - s.updatedAt > 6 * 3600 * 1000) old.push(k); });
    old.forEach(function (k) { sessions.delete(k); });
  }
  return sessionView(session, { initial: true });
}

// ================= 题目视图 =================

function presentCurrent(session) {
  var cur = session.current;
  if (!cur) return null;
  var q = store.questionsById[cur.questionId];
  var t = store.topicMap[cur.topicId];
  var v = quiz.questionView(q);
  v.topicId = t.id;
  v.topicName = t.name;
  v.topicSubject = t.subject;
  v.topicSubjectName = t.subjectName;
  v.groupLabel = t.groupLabel;
  v.mode = session.mode;
  if (session.mode === 'diagnose') {
    v.index = session.asked;
    v.total = session.maxQuestions;
    v.attempt = cur.attempt || 0;
  } else {
    v.index = session.qIndex + 1;
    v.total = session.queue.length;
  }
  return v;
}

function progressOf(session) {
  var total, index;
  if (session.mode === 'diagnose') { total = session.maxQuestions; index = session.asked; }
  else { total = session.queue.length; index = Math.min(session.qIndex + 1, total); }
  return {
    index: index, total: total,
    answered: session.answeredCount, correct: session.correctCount,
    mode: session.mode
  };
}

function sessionView(session, opts) {
  session.updatedAt = Date.now();
  var base = {
    sessionId: session.id,
    mode: session.mode,
    title: session.title,
    subtitle: session.subtitle,
    targetId: session.targetId || null,
    subject: session.subject || null,
    subjectName: session.subjectName || null,
    config: session.config || null
  };
  if (session.phase === 'done') {
    return Object.assign(base, { status: 'done', report: session.report, progress: progressOf(session) });
  }
  if (session.phase === 'selfcheck') {
    var qs = store.questionsById[session.current.questionId];
    return Object.assign(base, {
      status: 'selfcheck',
      question: presentCurrent(session),
      revealed: { answer: quiz.answerText(qs), explanation: qs.explanation || '' },
      note: (session.pending && session.pending.note) || '',
      progress: progressOf(session)
    });
  }
  return Object.assign(base, { status: 'ask', question: presentCurrent(session), progress: progressOf(session) });
}

// ================= 试卷导出（自主组卷） =================

/**
 * 导出整张试卷所需的数据（题干、选项、图形、答案与解析），供前端 A4 模板渲染并打印为 PDF。
 * 组卷会话在内存里保留，作答前 / 作答中 / 交卷后都可以导出。
 */
function paperView(sessionId) {
  var session = getSession(sessionId);
  if (session.mode !== 'paper') throw httpError(400, 'not_paper', '只有自主组卷可以导出试卷');
  var items = (session.config && session.config.items) || [];
  var questions = session.queue.map(function (qid, i) {
    var q = store.questionsById[qid];
    var t = store.topicMap[q.topicId];
    var v = quiz.questionView(q);
    v.number = i + 1;
    v.topicName = t.name;
    v.groupLabel = t.groupLabel;
    v.subject = t.subject;
    v.subjectName = t.subjectName;
    v.answer = quiz.answerText(q);
    v.explanation = q.explanation || '';
    return v;
  });
  var profile = profiles.getProfile(session.profileId);
  return {
    sessionId: session.id,
    mode: 'paper',
    title: session.title,
    subtitle: session.subtitle,
    subject: session.subject,
    subjectName: session.subjectName,
    createdAt: session.createdAt,
    items: items.map(function (x) {
      return {
        topicId: x.topicId, topicName: x.topicName, count: x.count,
        requested: x.requested, types: x.types || []
      };
    }),
    total: questions.length,
    profileName: profile ? profile.name : null,
    questions: questions
  };
}

// ================= 诊断引擎 =================

function inStack(session, topicId) {
  return session.stack.some(function (s) { return s.topicId === topicId; });
}

function buildPrereqs(session, topicId) {
  var list = (store.prereqsOf[topicId] || []).filter(function (p) {
    if (p.id === topicId) return false;
    if (session.mastered.indexOf(p.id) !== -1) return false;
    if (session.weak.indexOf(p.id) !== -1) return false;
    if (inStack(session, p.id)) return false;
    return true;
  });
  list.sort(function (a, b) {
    if (a.strength !== b.strength) return a.strength === 'hard' ? -1 : 1;
    var ta = store.topicMap[a.id], tb = store.topicMap[b.id];
    if (ta.grade !== tb.grade) return ta.grade - tb.grade;
    return a.id < b.id ? -1 : 1;
  });
  return list.slice(0, MAX_BRANCH).map(function (p) { return p.id; });
}

function finalizeTopic(session, topicId, status, how) {
  var profile = profiles.getProfile(session.profileId);
  session.results.push({ topicId: topicId, status: status, how: how });
  if (status === 'mastered') {
    if (session.mastered.indexOf(topicId) === -1) session.mastered.push(topicId);
    if (profile) profiles.markMastered(profile, topicId, 'diagnose');
  } else {
    if (session.weak.indexOf(topicId) === -1) session.weak.push(topicId);
    if (profile) profiles.markWeak(profile, topicId, 'diagnose');
  }
}

function nextDiagnose(session) {
  while (session.stack.length > 0) {
    if (session.asked >= session.maxQuestions) {
      finishDiagnose(session, 'limit');
      return;
    }
    var top = session.stack[session.stack.length - 1];
    var qs = store.questionsByTopic[top.topicId] || [];
    var used = session.usedByTopic[top.topicId] || (session.usedByTopic[top.topicId] = []);
    var q = null;
    for (var i = 0; i < qs.length; i++) {
      if (used.indexOf(qs[i].id) === -1) { q = qs[i]; break; }
    }
    if (!q) {
      session.stack.pop();
      finalizeTopic(session, top.topicId, top.attempt > 0 ? 'mastered' : 'weak', 'no_question');
      continue;
    }
    used.push(q.id);
    session.current = { questionId: q.id, topicId: top.topicId, attempt: top.attempt };
    session.asked++;
    session.phase = 'ask';
    return;
  }
  finishDiagnose(session, 'done');
}

function handleDiagnoseAnswer(session, correct) {
  var cur = session.current;
  var top = session.stack[session.stack.length - 1];
  var profileNow = profiles.getProfile(session.profileId);
  if (profileNow) {
    profiles.recordAnswer(profileNow, { topicId: cur.topicId, questionId: cur.questionId, correct: !!correct, source: 'diagnose' });
  }
  session.trail.push({ topicId: cur.topicId, questionId: cur.questionId, correct: !!correct, attempt: cur.attempt || 0 });
  if (correct) {
    session.stack.pop();
    finalizeTopic(session, top.topicId, 'mastered', cur.attempt > 0 ? 'remediated' : 'direct');
  } else if ((cur.attempt || 0) === 0) {
    var cands = buildPrereqs(session, top.topicId);
    if (cands.length) {
      session.stack[session.stack.length - 1] = { topicId: top.topicId, attempt: 1 };
      for (var i = cands.length - 1; i >= 0; i--) {
        session.stack.push({ topicId: cands[i], attempt: 0 });
      }
    } else {
      session.stack.pop();
      finalizeTopic(session, top.topicId, 'weak', 'direct');
    }
  } else {
    session.stack.pop();
    finalizeTopic(session, top.topicId, 'weak', 'retry_wrong');
  }
  session.current = null;
  nextDiagnose(session);
}

function finishDiagnose(session, reason) {
  var target = store.topicMap[session.targetId];
  var results = session.results.slice();
  var targetRes = results.filter(function (r) { return r.topicId === session.targetId; })[0] || null;
  var targetStatus = targetRes ? targetRes.status : 'unresolved';
  var targetHow = targetRes ? targetRes.how : null;
  var weakIds = results.filter(function (r) { return r.status === 'weak'; }).map(function (r) { return r.topicId; });
  weakIds.sort(byGrade);
  var masteredIds = results.filter(function (r) { return r.status === 'mastered'; }).map(function (r) { return r.topicId; });
  var unresolvedIds = session.stack.map(function (s) { return s.topicId; });
  unresolvedIds.sort(byGrade);

  var adviceTitle = '';
  var lines = [];
  var focus = [];
  var testedCount = results.length;

  if (targetStatus === 'mastered' && targetHow === 'direct') {
    adviceTitle = '「' + target.name + '」已掌握';
    lines.push('目标知识点的第一道诊断题就答对了，说明这个知识点本身没问题。');
    if (testedCount > 1) {
      lines.push('本次连带确认了 ' + (testedCount - 1) + ' 个先修知识点，也都没问题。');
    } else {
      lines.push('它没有需要额外检查的先修知识点，可以直接进入练习或往后学。');
    }
    if (weakIds.length) {
      lines.push('不过途中「' + store.topicMap[weakIds[0]].name + '」没答对，虽然不影响这次判断，建议顺手补一补。');
      focus = weakIds;
    }
  } else if (targetStatus === 'mastered' && targetHow === 'remediated') {
    adviceTitle = '先补基础后，「' + target.name + '」已经通过';
    lines.push('目标知识点第一次没答对，说明存在先修缺口；顺着先修关系补完更基础的内容后，回头再答「' + target.name + '」已经答对了。');
    if (weakIds.length) {
      lines.push('补的过程中还有 ' + weakIds.length + ' 个知识点没通过，它们可能还会拖后腿，建议先学扎实。');
      focus = weakIds;
    } else {
      lines.push('建议 1～2 天后再练一次「' + target.name + '」，把这次补上的内容巩固成真正的掌握。');
    }
    if (reason === 'limit') lines.push('本次已问满 ' + session.maxQuestions + ' 题，先到这里。');
  } else if (targetStatus === 'weak') {
    if (weakIds.length && weakIds[0] !== target.id) {
      adviceTitle = '根因可能在「' + store.topicMap[weakIds[0]].name + '」';
      lines.push('「' + target.name + '」这次没答对，别急——顺着先修关系往前查，问题往往出在更基础的地方。');
    } else {
      adviceTitle = '「' + target.name + '」还需要再学一学';
      lines.push('目标知识点没答对，它依赖的先修知识点这次都答对了，说明问题就出在这个知识点本身。');
      lines.push('回去把「' + target.name + '」的讲解和掌握标准再看一遍，弄懂之后回来复测。');
    }
    focus = weakIds.slice();
    if (weakIds.length && weakIds[0] !== target.id) {
      var names = weakIds.slice(0, 4).map(function (id) { return '「' + store.topicMap[id].name + '」'; }).join(' → ');
      lines.push('建议按这个顺序补：' + names + (weakIds.length > 4 ? ' 等 ' + weakIds.length + ' 个' : '') + '。');
    }
    if (reason === 'limit') lines.push('本次已问满 ' + session.maxQuestions + ' 题，还有 ' + unresolvedIds.length + ' 个点没来得及确认，查完已发现的薄弱点后可以再诊断一次。');
  } else {
    adviceTitle = '本次还没查完，先补这些薄弱点';
    lines.push('已问满 ' + session.maxQuestions + ' 题，目标「' + target.name + '」还没轮到复测。');
    var firstWeak = weakIds[0] || unresolvedIds[0];
    if (firstWeak) lines.push('当前最需要确认的是「' + store.topicMap[firstWeak].name + '」，建议先从这里学起，回头再做一次诊断。');
    focus = weakIds.concat(unresolvedIds).filter(function (v, i, a) { return a.indexOf(v) === i; });
    focus.sort(byGrade);
  }

  session.phase = 'done';
  session.current = null;
  session.report = {
    mode: 'diagnose',
    reason: reason,
    target: topicBrief(session.targetId),
    targetStatus: targetStatus,
    targetHow: targetHow,
    asked: session.asked,
    correct: session.correctCount,
    mastered: masteredIds.map(topicBrief),
    weak: weakIds.map(topicBrief),
    unresolved: unresolvedIds.map(topicBrief),
    focus: focus.map(topicBrief),
    adviceTitle: adviceTitle,
    adviceLines: lines,
    trail: session.trail.slice()
  };

  var profile = profiles.getProfile(session.profileId);
  if (profile) {
    profiles.addSessionSummary(profile, {
      id: session.id, mode: 'diagnose', targetId: session.targetId,
      label: '诊断 · ' + target.name, subject: target.subject, subjectName: target.subjectName,
      score: session.correctCount, total: session.asked, outcome: targetStatus,
      startedAt: session.createdAt, endedAt: Date.now()
    });
  }
}

// ================= 练习 / 复习 =================

function handlePracticeAnswer(session, correct) {
  var cur = session.current;
  var profile = profiles.getProfile(session.profileId);
  if (profile) {
    profiles.recordAnswer(profile, { topicId: cur.topicId, questionId: cur.questionId, correct: !!correct, source: 'practice' });
    if (!correct) profiles.wrongAdd(profile, cur.questionId, cur.topicId, 'practice');
  }
  session.trail.push({ topicId: cur.topicId, questionId: cur.questionId, correct: !!correct });
  session.qIndex++;
  session.current = null;
  if (session.qIndex >= session.queue.length) finishPractice(session);
  else session.current = { questionId: session.queue[session.qIndex], topicId: store.questionsById[session.queue[session.qIndex]].topicId };
}

function handleReviewAnswer(session, correct) {
  var cur = session.current;
  var profile = profiles.getProfile(session.profileId);
  if (profile) {
    profiles.recordAnswer(profile, { topicId: cur.topicId, questionId: cur.questionId, correct: !!correct, source: 'review' });
    if (correct) {
      profiles.wrongCorrect(profile, cur.questionId);
      profiles.settleTopicAfterReview(profile, cur.topicId);
    } else {
      profiles.wrongAdd(profile, cur.questionId, cur.topicId, 'review');
    }
  }
  session.trail.push({ topicId: cur.topicId, questionId: cur.questionId, correct: !!correct });
  session.qIndex++;
  session.current = null;
  if (session.qIndex >= session.queue.length) finishPractice(session);
  else session.current = { questionId: session.queue[session.qIndex], topicId: store.questionsById[session.queue[session.qIndex]].topicId };
}

function finishPractice(session) {
  var wrongMap = {};
  session.trail.forEach(function (t) {
    if (!t.correct) {
      wrongMap[t.topicId] = (wrongMap[t.topicId] || 0) + 1;
    }
  });
  var wrongTopicIds = Object.keys(wrongMap).sort(function (a, b) { return wrongMap[b] - wrongMap[a] || byGrade(a, b); });
  var wrongTopics = wrongTopicIds.map(function (id) {
    var b = topicBrief(id); b.wrongCount = wrongMap[id]; return b;
  });
  var total = session.queue.length;
  var correct = session.correctCount;
  var title;
  var lines = [];
  if (session.mode === 'review') {
    title = correct === total ? '错题全部订正' : '还剩 ' + wrongTopics.length + ' 个知识点没订正';
    lines.push('这次复习答对 ' + correct + ' / ' + total + ' 题。');
    if (correct > 0) lines.push('答对的题已经从错题本里标记为「已订正」。');
    if (wrongTopics.length) lines.push('答错的题还在错题本里，弄懂解析后建议隔天再复习一次。');
  } else {
    var unit = session.mode === 'paper' ? '这张卷' : '这组';
    if (total && correct === total) { title = '全部答对，太棒了'; lines.push(unit + ' ' + total + ' 题全部答对，说明掌握得很稳。'); }
    else if (correct >= total * 0.7) { title = '掌握得不错'; lines.push(unit + '答对 ' + correct + ' / ' + total + ' 题，错的题已自动收进错题本。'); }
    else { title = '还需要多练一练'; lines.push(unit + '答对 ' + correct + ' / ' + total + ' 题，错的题已自动收进错题本，弄懂解析后记得复习。'); }
    if (wrongTopics.length) lines.push('没答对的知识点：' + wrongTopics.slice(0, 4).map(function (w) { return '「' + w.name + '」'; }).join('、') + (wrongTopics.length > 4 ? ' 等' : '') + '。');
  }

  session.phase = 'done';
  session.report = {
    mode: session.mode,
    subject: session.subject,
    subjectName: session.subjectName,
    targetId: session.config && session.config.targetId || null,
    total: total, answered: total, correct: correct,
    accuracy: total ? Math.round(correct / total * 100) : 0,
    wrongTopics: wrongTopics,
    title: title,
    lines: lines,
    trail: session.trail.slice()
  };

  var profile = profiles.getProfile(session.profileId);
  if (profile) {
    profiles.addSessionSummary(profile, {
      id: session.id, mode: session.mode, targetId: session.report.targetId,
      label: session.mode === 'paper'
        ? ('自主组卷 · ' + session.config.items.length + ' 个知识点 · ' + total + ' 题')
        : session.title,
      subject: session.subject, subjectName: session.subjectName,
      gradeName: (session.config && session.config.grade) || null,
      score: correct, total: total, outcome: 'done',
      startedAt: session.createdAt, endedAt: Date.now()
    });
  }
}

// ================= 提交答案 =================

function getSession(sessionId) {
  var s = sessions.get(sessionId);
  if (!s) throw httpError(404, 'session_not_found', '这组练习已过期，请重新开始');
  return s;
}

function enterSelfcheck(session, q, note, meta) {
  session.phase = 'selfcheck';
  session.pending = { questionId: q.id, note: note, meta: meta || {} };
  return {
    sessionId: session.id,
    status: 'selfcheck',
    revealed: { answer: quiz.answerText(q), explanation: q.explanation || '' },
    note: note,
    progress: progressOf(session)
  };
}

function submitAnswer(sessionId, body) {
  body = body || {};
  var session = getSession(sessionId);
  if (session.phase === 'done' || !session.current) throw httpError(409, 'session_done', '这组已经结束了');
  var q = store.questionsById[session.current.questionId];

  if (session.phase === 'selfcheck') {
    if (typeof body.selfJudged !== 'boolean') throw httpError(400, 'need_self_judgement', '请先选择「我答对了」或「我没答对」');
    var meta = (session.pending && session.pending.meta) || {};
    meta.self = true;
    return applyJudgement(session, q, body.selfJudged, meta);
  }

  if (body.giveUp === true) {
    return enterSelfcheck(session, q, '已为你展示参考答案。对照一下，如果其实会做，可以选「我答对了」；确实不会，选「我没答对」。', { gaveUp: true });
  }

  if (q.type === 'choice') {
    var pick = body.choice != null ? body.choice : body.input;
    if (pick == null || String(pick).trim() === '') throw httpError(400, 'empty_answer', '请选择一个选项');
    var jc = quiz.judgeChoice(q, pick);
    return applyJudgement(session, q, jc.correct, {});
  }
  if (q.type === 'numeric') {
    var raw = body.input == null ? '' : String(body.input);
    if (!quiz.normalize(raw)) throw httpError(400, 'empty_answer', '请填写答案');
    var jn = quiz.judgeNumeric(q, raw);
    return applyJudgement(session, q, jn.correct, {});
  }
  if (q.type === 'short') {
    var rawS = body.input == null ? '' : String(body.input);
    if (!quiz.normalize(rawS)) throw httpError(400, 'empty_answer', '请填写答案，或者选择「不会，看答案」');
    var js = quiz.judgeShort(q, rawS);
    if (js.correct === true) return applyJudgement(session, q, true, {});
    if (js.correct === false) return applyJudgement(session, q, false, {});
    return enterSelfcheck(session, q, '你写的和参考答案读起来不完全一样。对照参考答案，看看意思是等价的，还是确实没答对。', {});
  }
  // self（开放题）
  return enterSelfcheck(session, q, '这是一道开放题，先自己写出或说出答案，再对照参考答案如实自评。', {});
}

function applyJudgement(session, q, correct, meta) {
  session.phase = 'ask';
  session.pending = null;
  session.answeredCount++;
  if (correct) session.correctCount++;
  if (session.mode === 'diagnose') handleDiagnoseAnswer(session, correct);
  else if (session.mode === 'practice' || session.mode === 'paper') handlePracticeAnswer(session, correct);
  else handleReviewAnswer(session, correct);

  var feedback = {
    correct: !!correct,
    self: !!(meta && meta.self),
    gaveUp: !!(meta && meta.gaveUp),
    correctAnswer: quiz.answerText(q),
    explanation: q.explanation || '',
    type: q.type
  };
  var out = {
    sessionId: session.id,
    feedback: feedback,
    progress: progressOf(session),
    next: null,
    report: null
  };
  if (session.phase === 'done') {
    out.status = 'done';
    out.report = session.report;
  } else {
    out.status = 'next';
    out.next = presentCurrent(session);
  }
  return out;
}

module.exports = {
  createSession: createSession,
  getSessionView: function (sessionId) { return sessionView(getSession(sessionId)); },
  getPaperView: paperView,
  submitAnswer: submitAnswer,
  MAX_DIAGNOSE_QUESTIONS: MAX_DIAGNOSE_QUESTIONS
};
