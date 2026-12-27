'use strict';

/**
 * 知图 · 端到端冒烟测试（需要先启动服务）
 * 用法：BASE=http://localhost:8080 node scripts/smoke-test.js
 * 会新建一个临时档案做诊断、练习、错题复习，并核对结果。
 */

const fs = require('fs');
const path = require('path');

const BASE = process.env.BASE || 'http://localhost:8080';
const questions = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'questions.json'), 'utf8'));
const qMap = {};
questions.forEach(function (q) { qMap[q.id] = q; });

let passed = 0;
let failed = 0;
function ok(cond, name, extra) {
  if (cond) { passed++; console.log('  ✓ ' + name); }
  else { failed++; console.log('  ✗ ' + name + (extra ? '  → ' + JSON.stringify(extra).slice(0, 300) : '')); }
}

async function api(method, p, body) {
  const res = await fetch(BASE + p, {
    method: method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await res.json();
  return { status: res.status, data: data };
}

function correctAnswerBody(q) {
  if (q.type === 'choice') return { choice: q.answer };
  if (q.type === 'numeric') return { input: String(q.answer).replace(/，/g, ',') };
  if (q.type === 'short') return { input: (q.accept && q.accept[0]) || q.answer };
  return null; // self
}

function wrongAnswerBody(q) {
  if (q.type === 'choice') {
    const wrongKey = (q.choices || []).map(function (c) { return c.key; }).filter(function (k) { return k !== q.answer; })[0] || 'Z';
    return { choice: wrongKey };
  }
  if (q.type === 'numeric') return { input: '99999999' };
  return { input: '我不会' };
}

/** 自动答题：correctFn(q) 返回 true 答对 / false 答错 */
async function answerLoop(sessionId, first, correctFn) {
  let res = first;
  let guard = 0;
  while (res.status === 'ask' || res.status === 'selfcheck') {
    if (++guard > 100) throw new Error('答题循环超过 100 次');
    const q = qMap[res.question.id];
    let r;
    if (res.status === 'selfcheck') {
      const wantCorrect = correctFn(q, res);
      r = await api('POST', '/api/sessions/' + sessionId + '/answer', { selfJudged: !!wantCorrect });
    } else if (q.type === 'self') {
      r = await api('POST', '/api/sessions/' + sessionId + '/answer', { giveUp: true });
      const wantCorrect = correctFn(q, res);
      if (r.data.status === 'selfcheck') {
        r = await api('POST', '/api/sessions/' + sessionId + '/answer', { selfJudged: !!wantCorrect });
      }
    } else {
      const wantCorrect = correctFn(q, res);
      r = await api('POST', '/api/sessions/' + sessionId + '/answer', wantCorrect ? correctAnswerBody(q) : wrongAnswerBody(q));
    }
    if (r.status >= 400) throw new Error('答题失败 ' + JSON.stringify(r.data));
    if (r.data.status === 'selfcheck') { res = { status: 'selfcheck', question: res.question, questionId: res.question.id }; continue; }
    if (r.data.status === 'next') { res = { status: 'ask', question: r.data.next, questionId: r.data.next.id }; continue; }
    return r.data;
  }
  return res;
}

(async function main() {
  console.log('目标服务：' + BASE);

  console.log('\n[1] 元数据与基础接口');
  const meta = await api('GET', '/api/meta');
  ok(meta.status === 200 && meta.data.counts.topics === 4422, 'meta 返回 4422 个知识点', meta.data.counts);
  ok(meta.data.counts.subjects === 13, '13 个学科');
  ok(meta.data.counts.questions === 17856, '17856 道题', meta.data.counts.questions);
  ok(meta.data.counts.standards === 1158, '1158 条课标', meta.data.counts.standards);
  const subj = await api('GET', '/api/subjects/math');
  ok(subj.status === 200 && subj.data.groups.length === 23, '数学有 23 个册次分组', subj.data.groups && subj.data.groups.length);
  const totalMath = subj.data.groups.reduce(function (s, g) { return s + g.count; }, 0);
  ok(totalMath === 883, '数学各册合计 883 个知识点', totalMath);
  const topic = await api('GET', '/api/topics/cnm_221');
  ok(topic.status === 200 && topic.data.name === '配方法', '知识点详情：配方法');
  ok(topic.data.prereqs.length === 2, '配方法有 2 个直接先修', topic.data.prereqs && topic.data.prereqs.length);
  ok(topic.data.standards.every(function (s) { return s.exists && s.text; }), '课标条目都能对应到原文', topic.data.standards);
  ok(topic.data.questionCount === 4, '配方法有 4 道题', topic.data.questionCount);
  const badTopic = await api('GET', '/api/topics/nope');
  ok(badTopic.status === 404, '不存在的知识点返回 404');
  const search = await api('GET', '/api/search?q=' + encodeURIComponent('配方法'));
  ok(search.data.results.length > 0 && search.data.results[0].id === 'cnm_221', '搜索「配方法」命中');

  console.log('\n[2] 新建档案');
  const prof = await api('POST', '/api/profiles', { name: '冒烟测试', color: '#2f6bff' });
  ok(prof.status === 201 && prof.data.profile.id, '新建档案成功', prof.data);
  const pid = prof.data.profile.id;

  console.log('\n[3] 前置诊断：先答错目标，再补先修，最后复测通过（remediated）');
  const s1 = await api('POST', '/api/sessions', { profileId: pid, mode: 'diagnose', targetId: 'cnm_221' });
  ok(s1.status === 201 && s1.data.status === 'ask', '诊断会话创建成功', s1.data);
  ok(s1.data.question.topicId === 'cnm_221', '第一题就是目标知识点「配方法」');
  ok(s1.data.question.prompt && s1.data.question.answer === undefined && s1.data.question.explanation === undefined, '题目视图不泄露答案与解析');
  let firstQ = true;
  const rep1 = await answerLoop(s1.data.sessionId, s1.data, function (q, res) {
    if (firstQ) { firstQ = false; return false; } // 只让目标的第一题答错
    return true;
  });
  ok(rep1.status === 'done' && rep1.report, '诊断结束并返回报告');
  const r1 = rep1.report;
  ok(r1.targetStatus === 'mastered' && r1.targetHow === 'remediated', '目标经先修补习后通过（remediated）', { ts: r1.targetStatus, how: r1.targetHow });
  ok(r1.asked >= 4 && r1.asked <= 20, '题量在 4–20 之间', r1.asked);
  ok(r1.mastered.length >= 2, '至少确认 2 个知识点', r1.mastered.map(function (m) { return m.name; }));
  ok(r1.adviceTitle.indexOf('配方法') !== -1, '建议标题提到目标知识点', r1.adviceTitle);
  ok(r1.adviceLines.length > 0, '有建议文字');

  console.log('\n[4] 前置诊断：先修补习后目标仍答错 → 目标本身待巩固（weak）');
  const s2 = await api('POST', '/api/sessions', { profileId: pid, mode: 'diagnose', targetId: 'cnm_221' });
  ok(s2.status === 201, '第二个诊断会话创建成功', s2.data && s2.data.error);
  const rep2 = await answerLoop(s2.data.sessionId, s2.data, function (q) { return q.topicId !== 'cnm_221'; });
  const r2 = rep2.report;
  ok(r2 && r2.targetStatus === 'weak', '目标判定为待巩固', r2 && r2.targetStatus);
  ok(r2.weak.length === 1 && r2.weak[0].id === 'cnm_221', '薄弱点就是目标本身', r2.weak && r2.weak.map(function (w) { return w.name; }));
  ok(r2.adviceTitle.indexOf('还需要再学') !== -1, '建议指出问题出在知识点本身', r2.adviceTitle);
  ok(r2.asked === 4, '共 4 题：目标 + 2 个先修 + 目标复测', r2.asked);

  console.log('\n[4b] 前置诊断：深链路一路答错，20 题上限内收束并给出薄弱点');
  const s2b = await api('POST', '/api/sessions', { profileId: pid, mode: 'diagnose', targetId: 'cnm_234' });
  ok(s2b.status === 201, '深链路诊断会话创建成功', s2b.data && s2b.data.error);
  const rep2b = await answerLoop(s2b.data.sessionId, s2b.data, function () { return false; });
  const r2b = rep2b.report;
  ok(r2b && (r2b.targetStatus === 'weak' || r2b.targetStatus === 'unresolved'), '深链路诊断有结论', r2b && r2b.targetStatus);
  ok(r2b.asked <= 20 && r2b.asked >= 8, '题量受 20 题上限约束', r2b.asked);
  ok((r2b.weak.length + r2b.unresolved.length) >= 1, '给出薄弱点或待确认点', r2b.weak.length + r2b.unresolved.length);
  ok(r2b.weak.length === 0 || r2b.weak[0].grade <= r2b.weak[r2b.weak.length - 1].grade, '薄弱点按年级升序', r2b.weak.map(function (w) { return w.grade; }));

  console.log('\n[5] 练习：知识点练习全对');
  const s3 = await api('POST', '/api/sessions', { profileId: pid, mode: 'practice', targetId: 'cnm_221' });
  ok(s3.status === 201 && s3.data.question.total === 4, '知识点练习 4 题', s3.data.question && s3.data.question.total);
  const rep3 = await answerLoop(s3.data.sessionId, s3.data, function () { return true; });
  ok(rep3.report && rep3.report.correct === 4 && rep3.report.total === 4, '4 题全对', rep3.report && { c: rep3.report.correct, t: rep3.report.total });
  ok(rep3.report.accuracy === 100, '正确率 100%');

  console.log('\n[6] 练习：整册随机，故意错一题进错题本');
  const s4 = await api('POST', '/api/sessions', { profileId: pid, mode: 'practice', subject: 'math', grade: '七年级上册', count: 6 });
  ok(s4.status === 201 && s4.data.question.total === 6, '整册练习 6 题', s4.data.error || s4.data.question.total);
  let n = 0;
  const rep4 = await answerLoop(s4.data.sessionId, s4.data, function () { n++; return n !== 2; });
  ok(rep4.report && rep4.report.total === 6 && rep4.report.correct === 5, '答对 5 / 6', rep4.report && { c: rep4.report.correct, t: rep4.report.total });
  ok(rep4.report.wrongTopics.length === 1, '1 个错题知识点', rep4.report.wrongTopics);

  const wb1 = await api('GET', '/api/profiles/' + pid + '/wrongbook');
  ok(wb1.data.active === 1, '错题本新增 1 道待订正', wb1.data.active);
  const wbItem = wb1.data.items[0];

  console.log('\n[7] 错题复习：答对后标记已订正');
  const s5 = await api('POST', '/api/sessions', { profileId: pid, mode: 'review' });
  ok(s5.status === 201 && s5.data.question.total === 1, '复习会话 1 题', s5.data.error || s5.data.question.total);
  const rep5 = await answerLoop(s5.data.sessionId, s5.data, function () { return true; });
  ok(rep5.report && rep5.report.correct === 1, '复习答对', rep5.report && rep5.report.correct);
  const wb2 = await api('GET', '/api/profiles/' + pid + '/wrongbook');
  ok(wb2.data.active === 0 && wb2.data.corrected === 1, '错题变为已订正', { a: wb2.data.active, c: wb2.data.corrected });
  const s6 = await api('POST', '/api/sessions', { profileId: pid, mode: 'review' });
  ok(s6.status === 400 && s6.data.error.code === 'no_wrong', '没有待订正错题时复习返回 no_wrong', s6.data);

  console.log('\n[8] 判题边界');
  const qChoice = questions.filter(function (q) { return q.type === 'choice'; })[0];
  const qNum = questions.filter(function (q) { return q.type === 'numeric' && String(q.answer).indexOf('，') !== -1; })[0];
  const sNum = await api('POST', '/api/sessions', { profileId: pid, mode: 'practice', targetId: qNum.topicId });
  // 直接构造数值题会话较难命中同一题，改为对任意数值题测试判题接口行为（通过会话第一题）
  ok(sNum.status === 201, '数值题知识点练习可创建', sNum.data.error);
  if (sNum.status === 201) {
    let cur = sNum.data;
    let guard = 0;
    while (cur.status === 'ask' && guard++ < 20) {
      const q = qMap[cur.question.id];
      if (q.type === 'numeric') {
        const exp = String(q.answer).replace(/，/g, ',');
        const r = await api('POST', '/api/sessions/' + sNum.data.sessionId + '/answer', { input: exp });
        ok(r.data.feedback && r.data.feedback.correct === true, '数值题按标准答案提交判对', { q: q.id, ans: q.answer });
        cur = r.data.status === 'next' ? { status: 'ask', question: r.data.next } : r.data;
        break;
      } else {
        const body = correctAnswerBody(q);
        if (body) { const r = await api('POST', '/api/sessions/' + sNum.data.sessionId + '/answer', body); cur = r.data.status === 'next' ? { status: 'ask', question: r.data.next } : r.data; }
        else { const r = await api('POST', '/api/sessions/' + sNum.data.sessionId + '/answer', { giveUp: true }); cur = r.data.status === 'selfcheck' ? r.data : r.data; const r2 = await api('POST', '/api/sessions/' + sNum.data.sessionId + '/answer', { selfJudged: true }); cur = r2.data.status === 'next' ? { status: 'ask', question: r2.data.next } : r2.data; }
      }
    }
  }

  console.log('\n[9] 档案汇总与进度');
  const sum = await api('GET', '/api/profiles/' + pid + '/summary');
  ok(sum.status === 200 && sum.data.stats.answered > 10, '统计已答题数', sum.data.stats);
  ok(sum.data.stats.mastered >= 1, '有已掌握知识点', sum.data.stats.mastered);
  ok(sum.data.recent.length >= 4, '有最近学习记录', sum.data.recent.length);
  const prog = await api('GET', '/api/profiles/' + pid + '/progress?subject=math');
  ok(Object.keys(prog.data.statuses).length >= 2, '数学学科有进度状态', Object.keys(prog.data.statuses).length);
  const sumWrong = await api('GET', '/api/profiles/' + pid + '/summary');
  ok(sumWrong.data.stats.activeWrong === 0, '没有待订正错题', sumWrong.data.stats.activeWrong);

  console.log('\n[10] 非法输入');
  const bad = await api('POST', '/api/sessions', { profileId: pid, mode: 'nope' });
  ok(bad.status === 400, '未知模式返回 400');
  const bad2 = await api('POST', '/api/sessions', { profileId: pid, mode: 'diagnose', targetId: 'zzz' });
  ok(bad2.status === 404, '不存在的目标返回 404');
  const empty = await api('POST', '/api/sessions/' + s1.data.sessionId + '/answer', {});
  ok(empty.status === 409, '已结束的会话返回 409', empty.status);

  console.log('\n[11] 自主组卷');
  const svTopic = subj.data.groups[0].chapters[0].topics[0];
  ok(typeof svTopic.questionCount === 'number' && svTopic.questionTypes && typeof svTopic.questionTypes.choice === 'number', '学科接口返回每个知识点的题量与题型分布', svTopic);

  const typeCount = {};
  questions.forEach(function (q) {
    const m = typeCount[q.topicId] = typeCount[q.topicId] || { total: 0, types: {} };
    m.total++; m.types[q.type] = (m.types[q.type] || 0) + 1;
  });
  const topicsRaw = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'topics.json'), 'utf8'));
  const subjectOf = {};
  topicsRaw.forEach(function (t) { const s = t.subject || 'math'; subjectOf[t.id] = s; });
  const mathIds = Object.keys(typeCount).filter(function (id) { return subjectOf[id] === 'math'; });
  const tA = mathIds.find(function (id) { return (typeCount[id].types.choice || 0) >= 2; });
  const tB = mathIds.find(function (id) {
    if (id === tA || typeCount[id].total < 3) return false;
    return ((typeCount[id].types.numeric || 0) + (typeCount[id].types.short || 0) + (typeCount[id].types.self || 0)) >= 2;
  }) || mathIds.find(function (id) { return id !== tA && typeCount[id].total >= 2; });
  const tC = mathIds.find(function (id) { return (typeCount[id].types.choice || 0) >= 1; });
  const tD = mathIds.find(function (id) { return (typeCount[id].types.choice || 0) === 1; }) ||
    mathIds.find(function (id) { return (typeCount[id].types.numeric || 0) === 1; });
  const dType = (typeCount[tD].types.choice === 1) ? 'choice' : 'numeric';
  const cntB = Math.min(3, typeCount[tB].total);
  const totalAB = 2 + cntB;

  const p1 = await api('POST', '/api/sessions', { profileId: pid, mode: 'paper', items: [
    { topicId: tA, count: 2, types: ['choice'] },
    { topicId: tB, count: 3 }
  ] });
  ok(p1.status === 201 && p1.data.mode === 'paper' && p1.data.status === 'ask', '组卷会话创建成功', p1.data.error || p1.data);
  ok(p1.data.title === '自主组卷' && p1.data.question.total === totalAB, '组卷共 ' + totalAB + ' 题', p1.data.question && p1.data.question.total);
  ok(p1.data.question.answer === undefined && p1.data.question.explanation === undefined, '组卷题目视图不泄露答案与解析');
  ok(p1.data.question.type === 'choice' && p1.data.question.topicId === tA, '第一题来自第一个知识点，且题型为所选的选择题', { t: p1.data.question.type, tid: p1.data.question.topicId });
  ok(p1.data.config.items.length === 2 && p1.data.config.items[0].count === 2 && p1.data.config.items[0].types.join(',') === 'choice', 'config 记录每个知识点的题量与题型', p1.data.config.items);
  const seenP = [];
  const repP1 = await answerLoop(p1.data.sessionId, p1.data, function (q) { seenP.push({ topicId: q.topicId, type: q.type }); return true; });
  const aPart = seenP.filter(function (x) { return x.topicId === tA; });
  const bPart = seenP.filter(function (x) { return x.topicId === tB; });
  ok(aPart.length === 2 && aPart.every(function (x) { return x.type === 'choice'; }), '知识点 A 只抽 2 道选择题', aPart);
  ok(bPart.length === cntB, '知识点 B 抽到 ' + cntB + ' 题', bPart.length);
  ok(repP1.report && repP1.report.mode === 'paper' && repP1.report.correct === totalAB && repP1.report.total === totalAB, '组卷报告 mode=paper 且全部答对', repP1.report && { m: repP1.report.mode, c: repP1.report.correct, t: repP1.report.total });
  ok(repP1.report.accuracy === 100 && repP1.report.title.indexOf('全部答对') !== -1, '组卷报告正确率 100%', repP1.report.title);
  ok(repP1.report.subject === 'math' && repP1.report.subjectName === '数学', '同一学科组卷时报告带学科信息', { s: repP1.report.subject, n: repP1.report.subjectName });

  const wbBefore = await api('GET', '/api/profiles/' + pid + '/wrongbook');
  const p2 = await api('POST', '/api/sessions', { profileId: pid, mode: 'paper', items: [{ topicId: tC, count: 1, types: ['choice'] }] });
  ok(p2.status === 201 && p2.data.question.total === 1, '只选选择题的组卷 1 题', p2.data.error || (p2.data.question && p2.data.question.total));
  const repP2 = await answerLoop(p2.data.sessionId, p2.data, function () { return false; });
  ok(repP2.report && repP2.report.correct === 0 && repP2.report.wrongTopics.length === 1, '组卷答错写入报告', repP2.report && { c: repP2.report.correct, w: repP2.report.wrongTopics.length });
  const wbAfter = await api('GET', '/api/profiles/' + pid + '/wrongbook');
  ok(wbAfter.data.active === wbBefore.data.active + 1, '组卷答错的题进入错题本', { before: wbBefore.data.active, after: wbAfter.data.active });

  const p3 = await api('POST', '/api/sessions', { profileId: pid, mode: 'paper', items: [{ topicId: tD, count: 3, types: [dType] }] });
  ok(p3.status === 201 && p3.data.question.total === 1 && p3.data.config.items[0].requested === 3 && p3.data.subtitle.indexOf('题量不足') !== -1, '题量不足时按实际可用题数抽取并提示', p3.data.error || { t: p3.data.question && p3.data.question.total, sub: p3.data.subtitle });

  const pEmpty = await api('POST', '/api/sessions', { profileId: pid, mode: 'paper', items: [] });
  ok(pEmpty.status === 400 && pEmpty.data.error.code === 'empty_paper', '未选知识点返回 empty_paper', pEmpty.data);
  const pNoTopic = await api('POST', '/api/sessions', { profileId: pid, mode: 'paper', items: [{ topicId: 'zzz', count: 1 }] });
  ok(pNoTopic.status === 404 && pNoTopic.data.error.code === 'topic_not_found', '组卷里不存在的知识点返回 404', pNoTopic.data);
  const pBadCount = await api('POST', '/api/sessions', { profileId: pid, mode: 'paper', items: [{ topicId: tA, count: 0 }] });
  ok(pBadCount.status === 400 && pBadCount.data.error.code === 'bad_count', '题量 0 返回 bad_count', pBadCount.data);
  const pBadCount2 = await api('POST', '/api/sessions', { profileId: pid, mode: 'paper', items: [{ topicId: tA, count: 21 }] });
  ok(pBadCount2.status === 400 && pBadCount2.data.error.code === 'bad_count', '单个知识点题量超过 20 返回 bad_count', pBadCount2.data);
  const pDup = await api('POST', '/api/sessions', { profileId: pid, mode: 'paper', items: [{ topicId: tA, count: 1 }, { topicId: tA, count: 1 }] });
  ok(pDup.status === 400 && pDup.data.error.code === 'duplicate_topic', '重复知识点返回 duplicate_topic', pDup.data);
  const pTooTotal = await api('POST', '/api/sessions', { profileId: pid, mode: 'paper', items: mathIds.slice(0, 4).map(function (id) { return { topicId: id, count: 20 }; }) });
  ok(pTooTotal.status === 400 && pTooTotal.data.error.code === 'too_many_total', '总题数超过 60 返回 too_many_total', pTooTotal.data);
  const pTooMany = await api('POST', '/api/sessions', { profileId: pid, mode: 'paper', items: new Array(41).fill({ topicId: tA, count: 1 }) });
  ok(pTooMany.status === 400 && pTooMany.data.error.code === 'too_many_items', '知识点超过 40 个返回 too_many_items', pTooMany.data);

  const sumP = await api('GET', '/api/profiles/' + pid + '/summary');
  ok(sumP.data.recent[0] && sumP.data.recent[0].mode === 'paper' && sumP.data.recent[0].label.indexOf('自主组卷') !== -1, '最近学习记录里有组卷', sumP.data.recent[0]);
  ok(sumP.data.lastStudy && sumP.data.lastStudy.mode === 'paper' && Array.isArray(sumP.data.lastStudy.paperItems) && sumP.data.lastStudy.paperItems.length >= 1, '上次学习记录保存组卷设置，可一键重来', sumP.data.lastStudy);

  console.log('\n[12] 试卷导出（A4 / PDF 数据）');
  const pExp = await api('POST', '/api/sessions', { profileId: pid, mode: 'paper', items: [
    { topicId: tA, count: 2, types: ['choice'] },
    { topicId: tB, count: 2 }
  ] });
  ok(pExp.status === 201, '导出用组卷会话创建成功', pExp.data.error);
  const exp = await api('GET', '/api/sessions/' + pExp.data.sessionId + '/paper');
  ok(exp.status === 200 && exp.data.mode === 'paper' && exp.data.total === pExp.data.question.total, '导出接口返回整张试卷', exp.data.error || exp.data.total);
  ok(exp.data.questions.length === exp.data.total && exp.data.questions.every(function (q, i) { return q.number === i + 1; }), '题目连续编号 1..N');
  ok(exp.data.questions.every(function (q) { return q.prompt && q.answer && q.topicName && q.type; }), '每题都有题干、答案与知识点名');
  const expChoice = exp.data.questions.filter(function (q) { return q.type === 'choice'; });
  ok(expChoice.length >= 2 && expChoice.every(function (q) { return Array.isArray(q.choices) && q.choices.length >= 2 && q.choices.some(function (c) { return c.key === String(q.answer).charAt(0); }); }), '选择题带选项，答案与选项对应', expChoice.map(function (q) { return q.answer; }));
  ok(exp.data.questions.slice(0, 2).every(function (q) { return q.topicId === tA && q.type === 'choice'; }), '导出题目顺序与组卷设置一致');
  ok(exp.data.items.length === 2 && exp.data.items[0].topicName && exp.data.items[0].count === 2, '导出带命题范围（知识点与题量）', exp.data.items);
  ok(typeof exp.data.createdAt === 'number' && exp.data.title === '自主组卷', '导出带创建时间与标题');
  const expAgain = await api('GET', '/api/sessions/' + pExp.data.sessionId + '/paper');
  ok(expAgain.status === 200 && expAgain.data.questions.map(function (q) { return q.id; }).join() === exp.data.questions.map(function (q) { return q.id; }).join(), '重复导出题目一致（导出不改变试卷）');
  const expNonPaper = await api('GET', '/api/sessions/' + s3.data.sessionId + '/paper');
  ok(expNonPaper.status === 400 && expNonPaper.data.error.code === 'not_paper', '非组卷会话导出返回 not_paper', expNonPaper.data);
  const expMissing = await api('GET', '/api/sessions/nope/paper');
  ok(expMissing.status === 404 && expMissing.data.error.code === 'session_not_found', '不存在的会话导出返回 404', expMissing.data);
  const repExp = await answerLoop(pExp.data.sessionId, pExp.data, function () { return true; });
  const expDone = await api('GET', '/api/sessions/' + pExp.data.sessionId + '/paper');
  ok(repExp.status === 'done' && expDone.status === 200 && expDone.data.total === exp.data.total, '交卷后仍可导出试卷', expDone.data.error || expDone.data.total);

  console.log('\n结果：' + passed + ' 项通过，' + failed + ' 项失败');
  process.exit(failed ? 1 : 0);
})().catch(function (e) {
  console.error('冒烟测试异常：', e);
  process.exit(1);
});
