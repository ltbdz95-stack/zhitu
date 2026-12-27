'use strict';

/**
 * 知图 · 本地档案存储
 * 学习档案、进度、错题本、练习记录都保存在一个 JSON 文件里（Docker 中挂载到数据卷），
 * 电脑和电视访问同一个服务时共用同一份档案。
 */

const fs = require('fs');
const path = require('path');
const store = require('./store');

const STATE_DIR = process.env.ZHITU_STATE || path.join(__dirname, '..', 'state');
const STATE_FILE = path.join(STATE_DIR, 'state.json');

const PROFILE_COLORS = ['#2f6bff', '#d9482f', '#0d9488', '#6d4aff', '#c2710a', '#c0266d', '#1f8a4c', '#0b7fab'];

let state = null;
let saveTimer = null;
let dirty = false;

function dayKey(ts) {
  var d = new Date(ts || Date.now());
  var y = d.getFullYear();
  var m = String(d.getMonth() + 1).padStart(2, '0');
  var dd = String(d.getDate()).padStart(2, '0');
  return y + '-' + m + '-' + dd;
}

function newId() {
  return 'p' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36);
}

function defaultProfile() {
  var now = Date.now();
  return {
    id: newId(),
    name: '学习者',
    color: PROFILE_COLORS[0],
    createdAt: now,
    progress: {},
    wrong: {},
    stats: { answered: 0, correct: 0, days: {} },
    sessions: [],
    lastStudy: null
  };
}

function freshState() {
  return { version: 1, profiles: [defaultProfile()], updatedAt: Date.now() };
}

function ensureDir() {
  try { fs.mkdirSync(STATE_DIR, { recursive: true }); } catch (e) { /* ignore */ }
}

function load() {
  if (state) return state;
  ensureDir();
  try {
    if (fs.existsSync(STATE_FILE)) {
      var raw = fs.readFileSync(STATE_FILE, 'utf8');
      var parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.profiles) && parsed.profiles.length) {
        parsed.profiles.forEach(function (p) {
          p.progress = p.progress || {};
          p.wrong = p.wrong || {};
          p.stats = p.stats || { answered: 0, correct: 0, days: {} };
          p.stats.days = p.stats.days || {};
          p.sessions = p.sessions || [];
        });
        state = parsed;
        return state;
      }
    }
  } catch (e) {
    try { fs.copyFileSync(STATE_FILE, STATE_FILE + '.broken-' + Date.now()); } catch (e2) { /* ignore */ }
  }
  state = freshState();
  saveNow();
  return state;
}

function saveNow() {
  ensureDir();
  state.updatedAt = Date.now();
  try {
    var tmp = STATE_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(state), 'utf8');
    fs.renameSync(tmp, STATE_FILE);
    dirty = false;
  } catch (e) {
    console.error('[state] 保存失败：', e.message);
  }
}

function saveSoon() {
  dirty = true;
  if (saveTimer) return;
  saveTimer = setTimeout(function () {
    saveTimer = null;
    if (dirty) saveNow();
  }, 400);
  if (saveTimer.unref) saveTimer.unref();
}

process.on('exit', function () { if (state && dirty) saveNow(); });
process.on('SIGINT', function () { saveNow(); process.exit(0); });
process.on('SIGTERM', function () { saveNow(); process.exit(0); });

// ---------------- 档案 ----------------

function listProfiles() {
  load();
  return state.profiles.map(function (p) {
    return { id: p.id, name: p.name, color: p.color, createdAt: p.createdAt };
  });
}

function getProfile(id) {
  load();
  return state.profiles.filter(function (p) { return p.id === id; })[0] || null;
}

function ensureProfile(id) {
  var p = getProfile(id);
  if (!p) {
    var list = listProfiles();
    p = getProfile(list[0].id);
  }
  return p;
}

function createProfile(name, color) {
  load();
  var clean = String(name || '').trim().slice(0, 12) || '学习者';
  var p = {
    id: newId(),
    name: clean,
    color: color || PROFILE_COLORS[state.profiles.length % PROFILE_COLORS.length],
    createdAt: Date.now(),
    progress: {},
    wrong: {},
    stats: { answered: 0, correct: 0, days: {} },
    sessions: [],
    lastStudy: null
  };
  state.profiles.push(p);
  saveSoon();
  return p;
}

function updateProfile(id, patch) {
  var p = getProfile(id);
  if (!p) return null;
  if (patch.name != null) {
    var clean = String(patch.name).trim().slice(0, 12);
    if (clean) p.name = clean;
  }
  if (patch.color && /^#[0-9a-fA-F]{6}$/.test(patch.color)) p.color = patch.color;
  saveSoon();
  return p;
}

function deleteProfile(id) {
  load();
  if (state.profiles.length <= 1) return { ok: false, error: '至少保留一个学习档案' };
  var before = state.profiles.length;
  state.profiles = state.profiles.filter(function (p) { return p.id !== id; });
  if (state.profiles.length === before) return { ok: false, error: '档案不存在' };
  saveSoon();
  return { ok: true };
}

// ---------------- 学习记录 ----------------

function pruneDays(days) {
  var keys = Object.keys(days).sort();
  if (keys.length > 120) {
    keys.slice(0, keys.length - 120).forEach(function (k) { delete days[k]; });
  }
}

function recordAnswer(profile, info) {
  var now = Date.now();
  profile.stats.answered = (profile.stats.answered || 0) + 1;
  if (info.correct) profile.stats.correct = (profile.stats.correct || 0) + 1;
  var day = dayKey(now);
  var d = profile.stats.days[day] || { answered: 0, correct: 0 };
  d.answered++;
  if (info.correct) d.correct++;
  profile.stats.days[day] = d;
  pruneDays(profile.stats.days);

  var pr = profile.progress[info.topicId] || { status: 'new', correct: 0, wrong: 0 };
  if (info.correct) pr.correct++;
  else pr.wrong++;
  pr.updatedAt = now;
  pr.lastSource = info.source || null;
  if (info.source === 'practice' || info.source === 'review') {
    if (!info.correct) {
      // 练习或复习答错：未掌握 → 待巩固；已掌握 → 降为待巩固
      pr.status = 'weak';
    } else if (pr.status === 'new') {
      pr.status = 'learning';
    }
  }
  profile.progress[info.topicId] = pr;
  saveSoon();
}

function markMastered(profile, topicId, source) {
  var now = Date.now();
  var pr = profile.progress[topicId] || { status: 'new', correct: 0, wrong: 0 };
  pr.status = 'mastered';
  pr.masteredAt = now;
  pr.updatedAt = now;
  pr.lastSource = source || 'diagnose';
  profile.progress[topicId] = pr;
  saveSoon();
}

function markWeak(profile, topicId, source) {
  var now = Date.now();
  var pr = profile.progress[topicId] || { status: 'new', correct: 0, wrong: 0 };
  pr.status = 'weak';
  pr.updatedAt = now;
  pr.lastSource = source || 'diagnose';
  profile.progress[topicId] = pr;
  saveSoon();
}

function activeWrongCountForTopic(profile, topicId) {
  var n = 0;
  Object.keys(profile.wrong).forEach(function (qid) {
    var w = profile.wrong[qid];
    if (w.topicId === topicId && !w.corrected) n++;
  });
  return n;
}

function settleTopicAfterReview(profile, topicId) {
  var pr = profile.progress[topicId];
  if (pr && pr.status === 'weak' && activeWrongCountForTopic(profile, topicId) === 0) {
    pr.status = 'learning';
    pr.updatedAt = Date.now();
    saveSoon();
  }
}

// ---------------- 错题本 ----------------

function wrongAdd(profile, questionId, topicId, source) {
  var now = Date.now();
  var w = profile.wrong[questionId];
  if (!w) {
    w = { questionId: questionId, topicId: topicId, addedAt: now, wrongCount: 0, corrected: false };
    profile.wrong[questionId] = w;
  }
  w.wrongCount++;
  w.lastWrongAt = now;
  w.lastSource = source || null;
  w.corrected = false;
  delete w.correctedAt;
  saveSoon();
  return w;
}

function wrongCorrect(profile, questionId) {
  var w = profile.wrong[questionId];
  if (!w) return null;
  w.corrected = true;
  w.correctedAt = Date.now();
  saveSoon();
  return w;
}

function wrongRemove(profile, questionId) {
  if (!profile.wrong[questionId]) return false;
  delete profile.wrong[questionId];
  saveSoon();
  return true;
}

// ---------------- 会话摘要 ----------------

function addSessionSummary(profile, summary) {
  profile.sessions.unshift(summary);
  if (profile.sessions.length > 20) profile.sessions.length = 20;
  saveSoon();
}

function setLastStudy(profile, lastStudy) {
  profile.lastStudy = lastStudy;
  saveSoon();
}

// ---------------- 汇总 ----------------

function computeStreak(days) {
  var d = new Date();
  var streak = 0;
  // 如果今天还没做题，从昨天开始算
  var todayKey = dayKey(d.getTime());
  if (!days[todayKey]) d.setDate(d.getDate() - 1);
  for (var i = 0; i < 400; i++) {
    var k = dayKey(d.getTime());
    if (days[k] && days[k].answered > 0) {
      streak++;
      d.setDate(d.getDate() - 1);
    } else break;
  }
  return streak;
}

function summary(profileId) {
  var p = ensureProfile(profileId);
  var subjects = store.SUBJECT_META.map(function (meta) {
    var sd = store.subjectData[meta.code];
    var mastered = 0, learning = 0, weak = 0;
    sd.topicIds.forEach(function (tid) {
      var pr = p.progress[tid];
      if (!pr) return;
      if (pr.status === 'mastered') mastered++;
      else if (pr.status === 'weak') weak++;
      else if (pr.status === 'learning') learning++;
    });
    return {
      code: meta.code, name: meta.name, color: meta.color,
      total: sd.count, mastered: mastered, learning: learning, weak: weak
    };
  });
  var activeWrong = 0;
  Object.keys(p.wrong).forEach(function (qid) { if (!p.wrong[qid].corrected) activeWrong++; });
  var todayKey = dayKey(Date.now());
  var today = p.stats.days[todayKey] || { answered: 0, correct: 0 };
  return {
    profile: { id: p.id, name: p.name, color: p.color, createdAt: p.createdAt },
    stats: {
      answered: p.stats.answered || 0,
      correct: p.stats.correct || 0,
      todayAnswered: today.answered || 0,
      todayCorrect: today.correct || 0,
      streak: computeStreak(p.stats.days),
      activeWrong: activeWrong,
      mastered: subjects.reduce(function (s, x) { return s + x.mastered; }, 0),
      learning: subjects.reduce(function (s, x) { return s + x.learning; }, 0),
      weak: subjects.reduce(function (s, x) { return s + x.weak; }, 0)
    },
    subjects: subjects,
    recent: p.sessions.slice(0, 8),
    lastStudy: p.lastStudy || null
  };
}

function progressOfSubject(profileId, subjectCode) {
  var p = ensureProfile(profileId);
  var sd = store.subjectData[subjectCode];
  var out = {};
  if (!sd) return out;
  sd.topicIds.forEach(function (tid) {
    var pr = p.progress[tid];
    if (pr && pr.status && pr.status !== 'new') {
      out[tid] = { status: pr.status, correct: pr.correct || 0, wrong: pr.wrong || 0 };
    }
  });
  return out;
}

function wrongList(profileId, subjectCode) {
  var p = ensureProfile(profileId);
  var items = [];
  Object.keys(p.wrong).forEach(function (qid) {
    var w = p.wrong[qid];
    var topic = store.topicMap[w.topicId];
    var q = store.questionsById[qid];
    if (!topic || !q) return;
    if (subjectCode && topic.subject !== subjectCode) return;
    items.push({
      questionId: qid,
      topicId: w.topicId,
      topicName: topic.name,
      subject: topic.subject,
      subjectName: topic.subjectName,
      groupLabel: topic.groupLabel,
      chapterTitle: topic.chapterTitle,
      prompt: q.prompt,
      type: q.type,
      difficulty: q.difficulty || 'basic',
      wrongCount: w.wrongCount,
      corrected: !!w.corrected,
      addedAt: w.addedAt,
      lastWrongAt: w.lastWrongAt || w.addedAt,
      correctedAt: w.correctedAt || null
    });
  });
  items.sort(function (a, b) {
    if (a.corrected !== b.corrected) return a.corrected ? 1 : -1;
    return (b.lastWrongAt || 0) - (a.lastWrongAt || 0);
  });
  return items;
}

module.exports = {
  STATE_FILE: STATE_FILE,
  load: load,
  saveNow: saveNow,
  listProfiles: listProfiles,
  getProfile: getProfile,
  ensureProfile: ensureProfile,
  createProfile: createProfile,
  updateProfile: updateProfile,
  deleteProfile: deleteProfile,
  recordAnswer: recordAnswer,
  markMastered: markMastered,
  markWeak: markWeak,
  settleTopicAfterReview: settleTopicAfterReview,
  activeWrongCountForTopic: activeWrongCountForTopic,
  wrongAdd: wrongAdd,
  wrongCorrect: wrongCorrect,
  wrongRemove: wrongRemove,
  addSessionSummary: addSessionSummary,
  setLastStudy: setLastStudy,
  summary: summary,
  progressOfSubject: progressOfSubject,
  wrongList: wrongList,
  PROFILE_COLORS: PROFILE_COLORS,
  dayKey: dayKey
};
