'use strict';

/**
 * 知图 · 数据层
 * 读取 cn-math-taxonomy 数据集（topics / dependencies / questions / curriculum standards），
 * 建立内存索引，供 API 与诊断引擎使用。
 */

const fs = require('fs');
const path = require('path');

const DATA_DIR = process.env.ZHITU_DATA || path.join(__dirname, '..', 'data');

const DATA_SOURCE = {
  name: 'cn-math-taxonomy 中小学知识图谱数据集',
  repo: 'https://github.com/ltbdz95-stack/cn-math-taxonomy',
  license: 'CC BY-NC 4.0（署名—非商业性使用）',
  note: '本站只做本地浏览、诊断与练习，数据版权归原作者所有；题目与先修关系由 AI 生成，未经教师审核，仅供学习参考。'
};

const SUBJECT_META = [
  { code: 'math',       name: '数学',       short: '数', color: '#2f6bff', tint: '#eaf1ff' },
  { code: 'chinese',    name: '语文',       short: '语', color: '#d9482f', tint: '#fdeeea' },
  { code: 'english',    name: '英语',       short: '英', color: '#0d9488', tint: '#e6f7f4' },
  { code: 'physics',    name: '物理',       short: '物', color: '#6d4aff', tint: '#efecff' },
  { code: 'chemistry',  name: '化学',       short: '化', color: '#c2710a', tint: '#fdf3e2' },
  { code: 'biology',    name: '生物学',     short: '生', color: '#1f8a4c', tint: '#e8f6ed' },
  { code: 'history',    name: '历史',       short: '史', color: '#9a5b2b', tint: '#f7eee6' },
  { code: 'geography',  name: '地理',       short: '地', color: '#0b7fab', tint: '#e6f4fa' },
  { code: 'morality',   name: '道德与法治', short: '道', color: '#c0266d', tint: '#fbeaf2' },
  { code: 'science',    name: '科学',       short: '科', color: '#55801f', tint: '#eef6e3' },
  { code: 'politics',   name: '思想政治',   short: '政', color: '#a83232', tint: '#f9eaea' },
  { code: 'ai_literacy', name: '人工智能素养', short: '智', color: '#5b46c9', tint: '#eeebfb' },
  { code: 'coding',     name: '编程',       short: '码', color: '#3d4c5e', tint: '#eaedf1' }
];

const SUBJECT_BY_CODE = {};
const SUBJECT_ORDER = {};
SUBJECT_META.forEach(function (s, i) {
  SUBJECT_BY_CODE[s.code] = s;
  SUBJECT_ORDER[s.code] = i;
});

const CN_GRADE = ['', '一年级', '二年级', '三年级', '四年级', '五年级', '六年级', '七年级', '八年级', '九年级'];
const DIFFICULTY_ORDER = { basic: 0, standard: 1, advanced: 2, challenge: 3 };
const TYPE_ORDER = { choice: 0, numeric: 1, short: 2, self: 3 };

const STD_SOURCE_TITLES = {
  'cms-2022': '义务教育数学课程标准（2022年版2025年修订）',
  'cms-2017': '普通高中数学课程标准（2017年版2025年修订）',
  'ces-2022': '义务教育英语课程标准（2022年版）',
  'ces-2017': '普通高中英语课程标准（2017年版2020年修订）',
  'cps-2022': '义务教育物理课程标准（2022年版2025年修订）',
  'cps-hs-2017': '普通高中物理课程标准（2017年版2020年修订）',
  'ccs-2022': '义务教育语文课程标准（2022年版）',
  'ccs-hs-2017': '普通高中语文课程标准（2017年版）',
  'cds-2022': '义务教育道德与法治课程标准（2022年版）',
  'chs-2022': '义务教育历史课程标准（2022年版）',
  'chs-hs-2017': '普通高中历史课程标准（2017年版2020年修订）',
  'cgs-2022': '义务教育地理课程标准（2022年版）',
  'cgs-hs-2017': '普通高中地理课程标准（2017年版2020年修订）',
  'cbs-2022': '义务教育生物学课程标准（2022年版）',
  'cbs-hs-2017': '普通高中生物学课程标准（2017年版2020年修订）',
  'cks-2022': '义务教育化学课程标准（2022年版）',
  'cks-hs-2017': '普通高中化学课程标准（2017年版）',
  'css-2022': '义务教育科学课程标准（2022年版）',
  'czs-hs-2017': '普通高中思想政治课程标准（2017年版2020年修订）',
  'cals-2026': '中小学生人工智能素养框架（2026年版）'
};

function readJson(file) {
  return JSON.parse(fs.readFileSync(path.join(DATA_DIR, file), 'utf8'));
}

function normSubject(topic) {
  var s = topic.subject || 'math';
  return SUBJECT_BY_CODE[s] ? s : 'math';
}

function semOrder(sem) {
  if (sem === '下') return 1;
  if (sem === '全') return 2;
  return 0;
}

/** 册次标签：小学初中按「年级 + 学期」，高中取章节首词（如「高一」「选必一」「必修第一册」） */
function groupInfo(topic) {
  if (topic.grade <= 9) {
    var g = CN_GRADE[topic.grade] || (topic.grade + '年级');
    var sem = topic.semester || '上';
    var label = sem === '全' ? g + '（全一册）' : g + sem + '册';
    return { label: label, order: topic.grade * 10 + semOrder(sem) };
  }
  var first = String(topic.chapter || '').split(' ')[0] || ('高中' + (topic.grade - 9));
  return { label: first, order: 100 + topic.grade * 3 + semOrder(topic.semester) };
}

/** 章标题：去掉册次前缀与末尾的小节编号，保留「第X章 名称」或单元名 */
function chapterTitleOf(topic) {
  var chapter = String(topic.chapter || '').trim();
  if (!chapter) return '未分章';
  var tokens = chapter.split(/\s+/);
  var rest = tokens.slice(1).join(' ').trim();
  if (!rest) return chapter;
  if (rest.charAt(0) === '·') return chapter;
  var rTokens = rest.split(/\s+/);
  while (rTokens.length > 1 && /^\d+(\.\d+)*$/.test(rTokens[rTokens.length - 1])) rTokens.pop();
  if (rTokens.length > 1 && /^第.+章$/.test(rTokens[0])) rTokens = rTokens.slice(0, 2);
  var title = rTokens.join(' ').trim();
  return title || chapter;
}

function loadAll() {
  var rawTopics = readJson('topics.json');
  var rawDeps = readJson('dependencies.json');
  var rawQuestions = readJson('questions.json');
  var rawStandards = readJson('cn-curriculum-standards.json');

  // ---------- 知识点 ----------
  var topicMap = {};
  var topics = [];
  rawTopics.forEach(function (t, idx) {
    var subject = normSubject(t);
    var gi = groupInfo(t);
    var item = {
      id: t.id,
      name: t.name,
      subject: subject,
      subjectName: SUBJECT_BY_CODE[subject].name,
      grade: t.grade,
      semester: t.semester || '上',
      chapter: t.chapter || '',
      chapterTitle: chapterTitleOf(t),
      groupLabel: gi.label,
      groupOrder: gi.order,
      domain: t.domain || '',
      type: t.type || '',
      description: t.description || '',
      mastery_criteria: Array.isArray(t.mastery_criteria) ? t.mastery_criteria : [],
      diagnostic_question: t.diagnostic_question || null,
      standards: Array.isArray(t.standards) ? t.standards : [],
      mathLinks: Array.isArray(t.mathLinks) ? t.mathLinks : [],
      lesson: t.lesson || null,
      frames: t.frames || null,
      root_reason: t.root_reason || null,
      _idx: idx
    };
    topicMap[item.id] = item;
    topics.push(item);
  });

  // ---------- 先修边 ----------
  var prereqsOf = {};
  var dependentsOf = {};
  var depStats = { hard: 0, soft: 0 };
  rawDeps.forEach(function (d) {
    if (!topicMap[d.topicId] || !topicMap[d.prerequisiteId]) return;
    if (d.strength !== 'hard' && d.strength !== 'soft') return;
    depStats[d.strength]++;
    (prereqsOf[d.topicId] = prereqsOf[d.topicId] || []).push({
      id: d.prerequisiteId,
      strength: d.strength,
      reason: d.reason || ''
    });
    (dependentsOf[d.prerequisiteId] = dependentsOf[d.prerequisiteId] || []).push({
      id: d.topicId,
      strength: d.strength,
      reason: d.reason || ''
    });
  });

  // ---------- 题库 ----------
  var questionsById = {};
  var questionsByTopic = {};
  var questionCountBySubject = {};
  rawQuestions.forEach(function (q) {
    var topic = topicMap[q.topicId];
    if (!topic) return;
    var item = Object.assign({}, q);
    item.topicId = q.topicId;
    questionsById[item.id] = item;
    (questionsByTopic[q.topicId] = questionsByTopic[q.topicId] || []).push(item);
    questionCountBySubject[topic.subject] = (questionCountBySubject[topic.subject] || 0) + 1;
  });
  var cmpQuestion = function (a, b) {
    var da = DIFFICULTY_ORDER[a.difficulty] == null ? 9 : DIFFICULTY_ORDER[a.difficulty];
    var db = DIFFICULTY_ORDER[b.difficulty] == null ? 9 : DIFFICULTY_ORDER[b.difficulty];
    if (da !== db) return da - db;
    var na = parseInt(String(a.id).replace(/^.*_q/, ''), 10) || 0;
    var nb = parseInt(String(b.id).replace(/^.*_q/, ''), 10) || 0;
    return na - nb;
  };
  Object.keys(questionsByTopic).forEach(function (tid) {
    questionsByTopic[tid].sort(cmpQuestion);
    questionsByTopic[tid].forEach(function (q) { q._order = q._order || 0; });
  });

  // ---------- 课标 ----------
  var standardMap = {};
  var items = Array.isArray(rawStandards.items) ? rawStandards.items : [];
  items.forEach(function (it) {
    var prefix = String(it.id).split(':')[0];
    standardMap[it.id] = {
      id: it.id,
      domain: it.domain || '',
      section: it.section || '',
      clause: it.clause || '',
      text: it.text || '',
      verbatim: it.verbatim === true,
      pageOrRef: it.page_or_ref || '',
      sourceTitle: STD_SOURCE_TITLES[prefix] || '课程标准（公开转述）'
    };
  });

  // ---------- 按学科组织：册次 → 章 → 知识点 ----------
  var bySubject = {};
  SUBJECT_META.forEach(function (s) { bySubject[s.code] = []; });
  topics.forEach(function (t) { bySubject[t.subject].push(t); });

  var subjectData = {};
  SUBJECT_META.forEach(function (meta) {
    var list = bySubject[meta.code].slice().sort(function (a, b) {
      if (a.groupOrder !== b.groupOrder) return a.groupOrder - b.groupOrder;
      return a._idx - b._idx;
    });
    var groups = [];
    var groupMap = {};
    list.forEach(function (t) {
      var g = groupMap[t.groupLabel];
      if (!g) {
        g = { label: t.groupLabel, order: t.groupOrder, minGrade: t.grade, chapters: [], chapterMap: {}, count: 0 };
        groupMap[t.groupLabel] = g;
        groups.push(g);
      }
      if (t.grade < g.minGrade) g.minGrade = t.grade;
      g.count++;
      var ch = g.chapterMap[t.chapterTitle];
      if (!ch) {
        ch = { title: t.chapterTitle, topics: [] };
        g.chapterMap[t.chapterTitle] = ch;
        g.chapters.push(ch);
      }
      ch.topics.push(t.id);
    });
    var masteryCount = list.length;
    var qCount = questionCountBySubject[meta.code] || 0;
    subjectData[meta.code] = {
      meta: meta,
      count: list.length,
      questionCount: qCount,
      groups: groups.map(function (g) {
        return {
          label: g.label,
          minGrade: g.minGrade,
          count: g.count,
          chapters: g.chapters.map(function (c) { return { title: c.title, topics: c.topics.slice() }; })
        };
      }),
      topicIds: list.map(function (t) { return t.id; })
    };
  });

  // 学段描述：根据实际年级
  SUBJECT_META.forEach(function (meta) {
    var grades = {};
    bySubject[meta.code].forEach(function (t) { grades[t.grade] = true; });
    var hasPrimary = false, hasJunior = false, hasSenior = false;
    Object.keys(grades).forEach(function (g) {
      g = Number(g);
      if (g <= 6) hasPrimary = true;
      else if (g <= 9) hasJunior = true;
      else hasSenior = true;
    });
    var parts = [];
    if (hasPrimary) parts.push('小学');
    if (hasJunior) parts.push('初中');
    if (hasSenior) parts.push('高中');
    meta.stage = parts.join(' · ');
  });

  // ---------- 搜索索引 ----------
  var searchIndex = topics.map(function (t) {
    return {
      id: t.id,
      subject: t.subject,
      name: t.name.toLowerCase(),
      chapter: (t.chapterTitle + ' ' + t.chapter).toLowerCase(),
      desc: (t.description || '').toLowerCase()
    };
  });

  return {
    DATA_DIR: DATA_DIR,
    DATA_SOURCE: DATA_SOURCE,
    SUBJECT_META: SUBJECT_META,
    SUBJECT_BY_CODE: SUBJECT_BY_CODE,
    SUBJECT_ORDER: SUBJECT_ORDER,
    CN_GRADE: CN_GRADE,
    topics: topics,
    topicMap: topicMap,
    bySubject: bySubject,
    subjectData: subjectData,
    prereqsOf: prereqsOf,
    dependentsOf: dependentsOf,
    depStats: depStats,
    questionsById: questionsById,
    questionsByTopic: questionsByTopic,
    questionCountBySubject: questionCountBySubject,
    standardMap: standardMap,
    standardsCount: items.length,
    searchIndex: searchIndex
  };
}

var store = loadAll();

module.exports = store;
