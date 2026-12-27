'use strict';

/**
 * 知图 · 本地服务（零依赖 Node.js）
 * 提供静态前端与 JSON API；数据来自 cn-math-taxonomy 数据集。
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');

const store = require('./store');
const quiz = require('./quiz');
const profiles = require('./profiles');
const session = require('./session');

const PORT = parseInt(process.env.PORT || '8080', 10);
const HOST = process.env.HOST || '0.0.0.0';
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const APP_VERSION = '1.0.0';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8'
};

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function sendError(res, status, code, message) {
  sendJson(res, status, { error: { code: code, message: message } });
}

function readBody(req) {
  return new Promise(function (resolve, reject) {
    let size = 0;
    const chunks = [];
    req.on('data', function (c) {
      size += c.length;
      if (size > 128 * 1024) {
        reject(Object.assign(new Error('请求体过大'), { status: 413, code: 'too_large' }));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', function () {
      if (!chunks.length) return resolve({});
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        resolve(parsed && typeof parsed === 'object' ? parsed : {});
      } catch (e) {
        reject(Object.assign(new Error('请求格式有误'), { status: 400, code: 'bad_json' }));
      }
    });
    req.on('error', reject);
  });
}

// ---------------- 序列化 ----------------

function topicLite(t) {
  if (!t) return null;
  return {
    id: t.id, name: t.name, subject: t.subject, subjectName: t.subjectName,
    grade: t.grade, semester: t.semester, groupLabel: t.groupLabel,
    chapterTitle: t.chapterTitle, domain: t.domain, type: t.type
  };
}

function sortPrereq(list) {
  return list.slice().sort(function (a, b) {
    if (a.strength !== b.strength) return a.strength === 'hard' ? -1 : 1;
    var ta = store.topicMap[a.id], tb = store.topicMap[b.id];
    if (ta.grade !== tb.grade) return ta.grade - tb.grade;
    return a.id < b.id ? -1 : 1;
  });
}

function topicView(id) {
  var t = store.topicMap[id];
  if (!t) return null;
  var prereqs = sortPrereq(store.prereqsOf[id] || []).map(function (p) {
    var pt = store.topicMap[p.id];
    return {
      id: pt.id, name: pt.name, strength: p.strength, reason: p.reason,
      subject: pt.subject, subjectName: pt.subjectName, grade: pt.grade, groupLabel: pt.groupLabel
    };
  });
  var dependents = sortPrereq(store.dependentsOf[id] || []).map(function (p) {
    var dt = store.topicMap[p.id];
    return {
      id: dt.id, name: dt.name, strength: p.strength, reason: p.reason,
      subject: dt.subject, subjectName: dt.subjectName, grade: dt.grade, groupLabel: dt.groupLabel
    };
  });
  var standards = t.standards.map(function (s) {
    var item = store.standardMap[s.id];
    return {
      id: s.id,
      confidence: s.confidence || null,
      note: s.note || null,
      exists: !!item,
      text: item ? item.text : null,
      section: item ? (item.domain + (item.section ? ' · ' + item.section : '')) : '',
      verbatim: item ? item.verbatim : false,
      sourceTitle: item ? item.sourceTitle : ''
    };
  });
  var mathLinks = (t.mathLinks || []).map(function (l) {
    var lt = store.topicMap[l.id];
    if (!lt) return null;
    return { id: lt.id, name: lt.name, reason: l.reason || '', subject: lt.subject, subjectName: lt.subjectName, grade: lt.grade };
  }).filter(Boolean);
  var qs = store.questionsByTopic[id] || [];
  var qTypes = { choice: 0, numeric: 0, short: 0, self: 0 };
  qs.forEach(function (q) { if (qTypes[q.type] != null) qTypes[q.type]++; });

  return {
    id: t.id, name: t.name, subject: t.subject, subjectName: t.subjectName,
    subjectColor: store.SUBJECT_BY_CODE[t.subject].color,
    grade: t.grade, semester: t.semester, groupLabel: t.groupLabel,
    chapter: t.chapter, chapterTitle: t.chapterTitle, domain: t.domain, type: t.type,
    description: t.description, mastery_criteria: t.mastery_criteria,
    lesson: t.lesson || null, frames: t.frames || null, root_reason: t.root_reason || null,
    prereqs: prereqs, dependents: dependents, standards: standards, mathLinks: mathLinks,
    questionCount: qs.length, questionTypes: qTypes
  };
}

function metaView() {
  var meta = profiles.load();
  return {
    app: { name: '知图', version: APP_VERSION },
    counts: {
      subjects: store.SUBJECT_META.length,
      topics: store.topics.length,
      dependencies: Object.keys(store.prereqsOf).reduce(function (n, k) { return n + store.prereqsOf[k].length; }, 0),
      hard: store.depStats.hard,
      soft: store.depStats.soft,
      questions: Object.keys(store.questionsById).length,
      standards: store.standardsCount
    },
    subjects: store.SUBJECT_META.map(function (s) {
      var sd = store.subjectData[s.code];
      return {
        code: s.code, name: s.name, short: s.short, color: s.color, tint: s.tint,
        stage: s.stage, count: sd.count, questionCount: sd.questionCount,
        groups: sd.groups.map(function (g) { return { label: g.label, count: g.count }; })
      };
    }),
    dataSource: store.DATA_SOURCE,
    hasProfiles: meta.profiles.map(function (p) { return { id: p.id, name: p.name, color: p.color }; })
  };
}

function subjectView(code) {
  var sd = store.subjectData[code];
  if (!sd) return null;
  return {
    meta: {
      code: sd.meta.code, name: sd.meta.name, short: sd.meta.short, color: sd.meta.color,
      tint: sd.meta.tint, stage: sd.meta.stage, count: sd.count, questionCount: sd.questionCount
    },
    groups: sd.groups.map(function (g) {
      return {
        label: g.label, count: g.count, minGrade: g.minGrade,
        chapters: g.chapters.map(function (c) {
          return {
            title: c.title,
            topics: c.topics.map(function (id) {
              var t = store.topicMap[id];
              var qs = store.questionsByTopic[id] || [];
              var qTypes = { choice: 0, numeric: 0, short: 0, self: 0 };
              qs.forEach(function (q) { if (qTypes[q.type] != null) qTypes[q.type]++; });
              return {
                id: t.id, name: t.name, domain: t.domain, type: t.type,
                hasMathLinks: t.mathLinks.length > 0,
                prereqCount: (store.prereqsOf[id] || []).length,
                questionCount: qs.length,
                questionTypes: qTypes
              };
            })
          };
        })
      };
    })
  };
}

function searchTopics(q, subject) {
  var query = String(q || '').trim().toLowerCase();
  if (!query) return [];
  var terms = query.split(/\s+/).filter(Boolean);
  var out = [];
  for (var i = 0; i < store.searchIndex.length; i++) {
    var it = store.searchIndex[i];
    if (subject && it.subject !== subject) continue;
    var score = 0;
    for (var k = 0; k < terms.length; k++) {
      var term = terms[k];
      var s = 0;
      if (it.name === term) s = 100;
      else if (it.name.indexOf(term) === 0) s = 80;
      else if (it.name.indexOf(term) !== -1) s = 60;
      else if (it.chapter.indexOf(term) !== -1) s = 30;
      else if (it.desc.indexOf(term) !== -1) s = 18;
      if (s === 0) { score = 0; break; }
      score += s;
    }
    if (score > 0) out.push({ id: it.id, score: score });
  }
  out.sort(function (a, b) { return b.score - a.score; });
  return out.slice(0, 40).map(function (x) {
    var t = store.topicMap[x.id];
    var d = topicLite(t);
    d.description = t.description;
    return d;
  });
}

// ---------------- 路由 ----------------

async function handleApi(req, res, url) {
  var parts = url.pathname.split('/').filter(Boolean); // ['api', ...]
  var method = req.method;

  if (method === 'GET' && parts[1] === 'health') {
    return sendJson(res, 200, { ok: true, app: 'zhitu', version: APP_VERSION, uptime: Math.round(process.uptime()) });
  }

  if (method === 'GET' && parts[1] === 'meta' && parts.length === 2) {
    return sendJson(res, 200, metaView());
  }

  if (method === 'GET' && parts[1] === 'subjects' && parts.length === 3) {
    var sv = subjectView(decodeURIComponent(parts[2]));
    if (!sv) return sendError(res, 404, 'subject_not_found', '没有这个学科');
    return sendJson(res, 200, sv);
  }

  if (method === 'GET' && parts[1] === 'topics' && parts.length === 3) {
    var tv = topicView(decodeURIComponent(parts[2]));
    if (!tv) return sendError(res, 404, 'topic_not_found', '没有找到这个知识点');
    return sendJson(res, 200, tv);
  }

  if (method === 'GET' && parts[1] === 'search' && parts.length === 2) {
    var q = url.searchParams.get('q') || '';
    var subject = url.searchParams.get('subject') || '';
    return sendJson(res, 200, { q: q, results: searchTopics(q, subject) });
  }

  if (parts[1] === 'profiles') {
    // /api/profiles
    if (parts.length === 2 && method === 'GET') {
      return sendJson(res, 200, { profiles: profiles.listProfiles(), colors: profiles.PROFILE_COLORS });
    }
    if (parts.length === 2 && method === 'POST') {
      var bodyP = await readBody(req);
      var np = profiles.createProfile(bodyP.name, bodyP.color);
      return sendJson(res, 201, { profile: { id: np.id, name: np.name, color: np.color, createdAt: np.createdAt } });
    }
    var pid = decodeURIComponent(parts[2] || '');
    if (parts.length === 3 && method === 'PATCH') {
      var b1 = await readBody(req);
      var up = profiles.updateProfile(pid, b1);
      if (!up) return sendError(res, 404, 'profile_not_found', '没有这个学习档案');
      return sendJson(res, 200, { profile: { id: up.id, name: up.name, color: up.color, createdAt: up.createdAt } });
    }
    if (parts.length === 3 && method === 'DELETE') {
      var r = profiles.deleteProfile(pid);
      if (!r.ok) return sendError(res, 400, 'cannot_delete', r.error);
      return sendJson(res, 200, { ok: true });
    }
    if (parts.length === 4 && parts[3] === 'summary' && method === 'GET') {
      return sendJson(res, 200, profiles.summary(pid));
    }
    if (parts.length === 4 && parts[3] === 'progress' && method === 'GET') {
      var sub = url.searchParams.get('subject') || 'math';
      return sendJson(res, 200, { subject: sub, statuses: profiles.progressOfSubject(pid, sub) });
    }
    if (parts.length === 4 && parts[3] === 'wrongbook' && method === 'GET') {
      var sub2 = url.searchParams.get('subject') || null;
      var list = profiles.wrongList(pid, sub2);
      return sendJson(res, 200, {
        items: list,
        active: list.filter(function (w) { return !w.corrected; }).length,
        corrected: list.filter(function (w) { return w.corrected; }).length
      });
    }
    if (parts.length === 5 && parts[3] === 'wrongbook' && method === 'DELETE') {
      var p = profiles.ensureProfile(pid);
      var ok = profiles.wrongRemove(p, decodeURIComponent(parts[4]));
      profiles.saveNow();
      return sendJson(res, 200, { ok: ok });
    }
  }

  if (parts[1] === 'sessions') {
    if (parts.length === 2 && method === 'POST') {
      var b2 = await readBody(req);
      var created = session.createSession(b2);
      return sendJson(res, 201, created);
    }
    if (parts.length === 3 && method === 'GET') {
      return sendJson(res, 200, session.getSessionView(parts[2]));
    }
    if (parts.length === 4 && parts[3] === 'answer' && method === 'POST') {
      var b3 = await readBody(req);
      var out = session.submitAnswer(parts[2], b3);
      return sendJson(res, 200, out);
    }
    if (parts.length === 4 && parts[3] === 'paper' && method === 'GET') {
      return sendJson(res, 200, session.getPaperView(parts[2]));
    }
  }

  return sendError(res, 404, 'not_found', '接口不存在');
}

// ---------------- 静态文件 ----------------

function serveStatic(req, res, url) {
  var pathname = decodeURIComponent(url.pathname);
  if (pathname === '/') pathname = '/index.html';
  var filePath = path.normalize(path.join(PUBLIC_DIR, pathname));
  if (filePath.indexOf(PUBLIC_DIR) !== 0) return sendError(res, 403, 'forbidden', '禁止访问');
  fs.stat(filePath, function (err, stat) {
    if (err || !stat.isFile()) {
      // 单页应用回退
      var idx = path.join(PUBLIC_DIR, 'index.html');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
      return fs.createReadStream(idx).pipe(res);
    }
    var ext = path.extname(filePath).toLowerCase();
    var type = MIME[ext] || 'application/octet-stream';
    var isHtml = ext === '.html';
    res.writeHead(200, {
      'Content-Type': type,
      'Content-Length': stat.size,
      'Cache-Control': isHtml ? 'no-cache' : 'no-cache'
    });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(filePath).pipe(res);
  });
}

const server = http.createServer(function (req, res) {
  var start = Date.now();
  var url;
  try {
    url = new URL(req.url, 'http://' + (req.headers.host || 'localhost'));
  } catch (e) {
    return sendError(res, 400, 'bad_url', '地址有误');
  }
  res.on('finish', function () {
    if (process.env.ZHITU_QUIET) return;
    var ms = Date.now() - start;
    console.log('[zhitu] ' + req.method + ' ' + url.pathname + ' ' + res.statusCode + ' ' + ms + 'ms');
  });

  if (url.pathname.indexOf('/api/') === 0) {
    handleApi(req, res, url).catch(function (e) {
      var status = e.status || 500;
      var code = e.code || 'server_error';
      if (status >= 500) console.error('[zhitu] 500', e);
      if (!res.headersSent) sendError(res, status, code, e.message || '服务器开小差了，请稍后再试');
      else res.end();
    });
    return;
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return sendError(res, 405, 'method_not_allowed', '不支持的请求方式');
  }
  serveStatic(req, res, url);
});

server.on('error', function (e) {
  if (e.code === 'EADDRINUSE') {
    console.error('[zhitu] 端口 ' + PORT + ' 已被占用，请换一个端口：PORT=8090 npm start');
  } else {
    console.error('[zhitu] 服务启动失败：', e.message);
  }
  process.exit(1);
});

server.listen(PORT, HOST, function () {
  profiles.load();
  console.log('');
  console.log('  知图 · 中小学知识图谱学习台  v' + APP_VERSION);
  console.log('  已加载 ' + store.topics.length + ' 个知识点 · ' + store.SUBJECT_META.length + ' 个学科 · ' +
    Object.keys(store.questionsById).length + ' 道题 · ' + store.standardsCount + ' 条课标');
  console.log('  本机访问：http://localhost:' + PORT);
  var nets = os.networkInterfaces();
  Object.keys(nets).forEach(function (name) {
    (nets[name] || []).forEach(function (n) {
      if (n.family === 'IPv4' && !n.internal) {
        console.log('  局域网（电视/手机）：http://' + n.address + ':' + PORT + '?tv=1');
      }
    });
  });
  console.log('');
});
