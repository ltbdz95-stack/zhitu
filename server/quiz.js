'use strict';

/**
 * 知图 · 判题与题目视图
 * 选择题、数值题自动判分；短答题先做归一化精确比对，不一致时交给作答者对照参考答案自评；
 * 开放题（self）始终对照参考答案自评。
 */

function normalize(str) {
  var s = String(str == null ? '' : str);
  s = s.replace(/[\uFF01-\uFF5E]/g, function (ch) {
    return String.fromCharCode(ch.charCodeAt(0) - 0xFEE0);
  }).replace(/\u3000/g, ' ');
  s = s.replace(/[\u2212\u2013\u2014\uFF0D]/g, '-');
  s = s.replace(/[\u00D7\u2715\u2716]/g, '*');
  s = s.replace(/\u00F7/g, '/');
  return s.trim();
}

function parseNumericToken(tok) {
  var t = String(tok).replace(/\s+/g, '');
  if (!t) return null;
  if (/^[+-]?\d+(\.\d+)?$/.test(t)) return Number(t);
  var m = /^([+-]?\d+(?:\.\d+)?)\/([+-]?\d+(?:\.\d+)?)$/.exec(t);
  if (m) {
    var a = Number(m[1]);
    var b = Number(m[2]);
    if (b !== 0) return a / b;
    return null;
  }
  return null;
}

function parseNumericInput(input) {
  var s = normalize(input).replace(/\s+/g, ' ');
  if (!s) return [];
  return s.split(/[,\uFF0C\u3001;\uFF1B\s]+/).filter(function (x) { return x !== ''; });
}

function closeEnough(a, b) {
  if (!isFinite(a) || !isFinite(b)) return false;
  return Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b));
}

function judgeChoice(q, given) {
  var ans = String(q.answer == null ? '' : q.answer).trim().toUpperCase();
  var val = String(given == null ? '' : given).trim().toUpperCase();
  return { correct: val !== '' && val === ans, verdict: val === ans ? 'correct' : 'wrong' };
}

function judgeNumeric(q, input) {
  var expTokens = String(q.answer).split(/[\uFF0C,]/).map(function (x) { return x.trim(); }).filter(Boolean);
  var exp = expTokens.map(parseNumericToken);
  var gotTokens = parseNumericInput(input);
  var got = gotTokens.map(parseNumericToken);

  var ok = false;
  var badFormat = false;
  if (exp.length > 0 && exp.indexOf(null) === -1) {
    if (got.length > 0 && got.indexOf(null) === -1 && got.length === exp.length) {
      if (q.unordered) {
        var e1 = exp.slice().sort(function (a, b) { return a - b; });
        var g1 = got.slice().sort(function (a, b) { return a - b; });
        ok = e1.every(function (v, i) { return closeEnough(g1[i], v); });
      } else {
        ok = exp.every(function (v, i) { return closeEnough(got[i], v); });
      }
    } else if (got.length > 0 && got.indexOf(null) !== -1) {
      badFormat = true;
    }
  } else {
    badFormat = true;
  }

  if (!ok && Array.isArray(q.accept)) {
    var normInput = normalize(input).replace(/\s+/g, '');
    ok = q.accept.some(function (a) { return normalize(a).replace(/\s+/g, '') === normInput; });
  }
  return { correct: ok, verdict: ok ? 'correct' : 'wrong', format: badFormat };
}

function normalizeShort(s) {
  var t = normalize(s).replace(/\s+/g, '').toLowerCase();
  t = t.replace(/\u00B2/g, '^2').replace(/\u00B3/g, '^3');
  t = t.replace(/[。.；;]+$/g, '');
  return t;
}

function judgeShort(q, input) {
  var got = normalizeShort(input);
  if (!got) return { correct: false, verdict: 'wrong', empty: true };
  var cands = [q.answer].concat(Array.isArray(q.accept) ? q.accept : []);
  var hit = cands.some(function (c) { return normalizeShort(c) === got; });
  if (hit) return { correct: true, verdict: 'correct' };
  // 与参考答案写法不同：交给作答者对照自评
  return { correct: null, verdict: 'selfcheck' };
}

/** 去掉答案、解析、核验表达式后的安全题目视图 */
function questionView(q) {
  var view = {
    id: q.id,
    topicId: q.topicId,
    type: q.type,
    difficulty: q.difficulty || 'basic',
    prompt: q.prompt,
    figure: q.figure || null
  };
  if (q.type === 'choice') {
    view.choices = (q.choices || []).map(function (c) {
      return { key: c.key, text: c.text || '', figure: c.figure || null };
    });
    view.hideChoiceText = q.hideChoiceText === true;
  }
  if (q.type === 'numeric') {
    view.maxItems = q.max_items || 1;
    view.unordered = q.unordered === true;
  }
  return view;
}

function answerText(q) {
  if (q.type === 'choice') {
    var hit = (q.choices || []).filter(function (c) { return c.key === q.answer; })[0];
    if (!hit) return String(q.answer);
    if (q.hideChoiceText) return String(q.answer);
    return String(q.answer) + '．' + String(hit.text || '').slice(0, 80);
  }
  return String(q.answer == null ? '' : q.answer);
}

module.exports = {
  normalize: normalize,
  judgeChoice: judgeChoice,
  judgeNumeric: judgeNumeric,
  judgeShort: judgeShort,
  parseNumericToken: parseNumericToken,
  parseNumericInput: parseNumericInput,
  questionView: questionView,
  answerText: answerText
};
