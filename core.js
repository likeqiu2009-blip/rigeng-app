// 日更：所有计算都在这里，不碰网页，浏览器和 Node 测试共用。
(function (root, factory) { const C = factory(); if (typeof module === 'object' && module.exports) module.exports = C; else root.Core = C; })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  // ---------- 日期：一律用本地日期字符串 YYYY-MM-DD ----------
  const pad = n => String(n).padStart(2, '0');
  const ds = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const pd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); }; // 中午，避开夏令时
  const addDays = (s, n) => { const d = pd(s); d.setDate(d.getDate() + n); return ds(d); };
  const diffDays = (a, b) => Math.round((pd(a) - pd(b)) / 864e5);
  const dow = s => (pd(s).getDay() + 6) % 7; // 0 = 周一
  const weekStart = s => addDays(s, -dow(s));
  const isDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && ds(pd(s)) === s;
  const isTime = s => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
  let seq = 0;
  const uid = () => Date.now().toString(36) + (seq++ % 1296).toString(36) + Math.random().toString(36).slice(2, 6);
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  // ---------- 语言：中文 / English。给人看的字都写成 tx(中文, 英文)；数据里存的东西不跟着语言变 ----------
  let LANG = 'zh';
  const setLang = l => { LANG = l === 'en' ? 'en' : 'zh'; }, lang = () => LANG, tx = (zh, en) => LANG === 'en' ? en : zh;
  const P = (n, one, many) => `${n} ${n === 1 ? one : many || one + 's'}`; // 英文的单复数：1 workout / 2 workouts
  // 数据里几个固定的中文词（默认的饮食目标、三餐、训练部位…）：英文界面上显示成英文，存的还是原来的词
  const TR = { 吃早餐: 'Eat breakfast', 蛋白质够: 'Get enough protein', 喝够水: 'Drink enough water', 不喝含糖饮料: 'Skip sugary drinks', 早餐: 'Breakfast', 午餐: 'Lunch', 晚餐: 'Dinner', 加餐: 'Snack', 训练: 'Workout', 力量: 'Lifting', 跑步: 'Running', 打球: 'Sports', 拉伸: 'Stretching', 胸: 'Chest', 背: 'Back', 腿: 'Legs', 肩: 'Shoulders', 手臂: 'Arms', 核心: 'Core', 全身: 'Full body', 游泳: 'Swimming' };
  const tr1 = x => has(TR, x.trim()) ? TR[x.trim()] : x;
  const tr = s => LANG !== 'en' || typeof s !== 'string' ? s : has(TR, s) ? TR[s] : s.includes('+') ? s.split('+').map(tr1).join('+') : s;
  // 反过来：英文界面上点出来的那几个词，还存成原来的中文词（换语言、旧的勾都对得上）。只在 keys 这一类词里找：
  // 饮食目标只认那四个默认目标，训练只认部位和训练类型。你自己写的词（哪怕正好叫 Snack）原样存，不替你改
  const PARTW = ['胸', '背', '腿', '肩', '手臂', '核心', '全身', '跑步', '打球', '游泳'], TYPEW = PARTW.concat(['训练', '力量', '拉伸']);
  const untr1 = (x, keys) => { const k = String(x).trim().toLowerCase(), z = arr(keys).find(z => has(TR, z) && TR[z].toLowerCase() === k); return z || x; };
  const untr = (s, keys) => LANG !== 'en' || typeof s !== 'string' ? s : s.includes('+') ? s.split('+').map(x => untr1(x, keys)).join('+') : untr1(s, keys);
  // 学校那边写错、已经知道正确写法的课名。读学校文件时照这张表改：文件里还是旧写法也改，记录里还是旧写法也改，别的课名一概不动
  const NAME_FIX = { 'AC Microeconomics': 'AP Microeconomics' }, fixName = n => has(NAME_FIX, n) ? NAME_FIX[n] : n;
  // 钟点：中文 15:00，英文 3:00 PM
  const art = l => /^[aefhilmnorsx8]/i.test(String(l)) ? 'an' : 'a'; /* an A、a B、an F */
  const tm = t => { if (LANG !== 'en' || typeof t !== 'string' || !/^\d\d:\d\d$/.test(t)) return t; const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}:${pad(m)} ${h < 12 ? 'AM' : 'PM'}`; };

  // ---------- 默认数据 ----------
  const DEFAULT_GOALS = ['吃早餐', '蛋白质够', '喝够水', '不喝含糖饮料'];
  const SCALES = {
    std: [[93, 'A', 4], [90, 'A-', 3.7], [87, 'B+', 3.3], [83, 'B', 3], [80, 'B-', 2.7], [77, 'C+', 2.3], [73, 'C', 2], [70, 'C-', 1.7], [67, 'D+', 1.3], [63, 'D', 1], [60, 'D-', 0.7], [0, 'F', 0]],
    simple: [[90, 'A', 4], [80, 'B', 3], [70, 'C', 2], [60, 'D', 1], [0, 'F', 0]],
  };
  const LEVELS = { n: ['普通', 0], h: ['荣誉', 0.5], a: ['AP / IB', 1] };
  const SYNC_RV = 3; // 读学校文件的本事升级一次就加 1（2：认等级和课的类型；3：照更正表改写错的课名）。旧程序已经读过的同一份文件，新程序会再读一遍，把新认得的补上
  const isLevel = k => typeof k === 'string' && has(LEVELS, k), levelName = k => tx(LEVELS[k][0], { n: 'Regular', h: 'Honors', a: 'AP/IB' }[k]);
  // 从课名猜类型：AP / IB 开头的算 AP/IB，带 Honors 的算荣誉。猜不出就是普通
  const guessLevel = name => /^\s*(AP|IB)(?![a-z])/i.test(name) ? 'a' : /\bhonors\b|荣誉/i.test(name) ? 'h' : 'n';
  // 上限：加的时候和读的时候用同一套，免得“存进去了、读出来少了”
  const MAX = { rvs: 40, liftsDay: 40, shelf: 1000, moves: 12, hist: 400, courses: 60, items: 400, homework: 5000, workouts: 5000, wins: 2000, foods: 40, days: 3000, bands: 20, pts: 10, gpa: 12 };
  // goalOn：用户自己定过“每周练几次”。只是记训练，不算定了目标
  const MEALS = ['早餐', '午餐', '晚餐', '加餐'];
  // 一天的动作：名字不能空、不能重（点哪个算哪个，重名分不清）
  const cleanMoves = list => { const seen = new Set(); return arr(list).filter(isObj).map(m => ({ name: str(m.name, 20), sets: str(m.sets, 20) })).filter(m => m.name && !seen.has(m.name) && seen.add(m.name)); };
  // since：只算这一天以后到期的作业（从学校系统读进来时用）。routine：每周七天各练哪些动作。menu：每一餐常吃的。
  // moves：哪天做完了哪些动作。sync：上一次从学校系统读进来是什么时候
  const blank = now => ({
    v: 1, created: ds(now),
    settings: { scale: 'std', bands: null, weighted: false, lvAuto: false, target: null, plan: ['', '', '', '', '', '', ''], workoutGoal: 3, goalOn: false, goals: DEFAULT_GOALS.slice(), lastBackup: null, hideStart: false, since: ds(now), endAt: '22:30', weekSeen: '', routine: [[], [], [], [], [], [], []], menu: { 早餐: [], 午餐: [], 晚餐: [], 加餐: [] } },
    courses: [], homework: [], workouts: [], weights: [], diet: {}, gpaLog: [], gpaSig: '', targets: [], wins: [], moves: {}, sync: { at: '', n: 0, since: '', rv: SYNC_RV }, shelf: [], lifts: {},
  });

  // ---------- 清洗：导入的备份、读出来的旧数据都过一遍。不合格的整条丢掉，不替它编 ----------
  const str = (x, max = 80) => typeof x === 'string' ? x.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max) : '';
  const num = (x, lo, hi, def = null) => { if (typeof x === 'string' && x.trim() !== '') x = Number(x.trim().replace(',', '.')); return typeof x === 'number' && isFinite(x) && x >= lo && x <= hi ? x : def; };
  const arr = x => Array.isArray(x) ? x : [];
  const obj = x => x && typeof x === 'object' && !Array.isArray(x) ? x : {};
  const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
  function cleanBands(b) {
    const rows = arr(b).map(r => [num(arr(r)[0], 0, 100), str(arr(r)[1], 4), num(arr(r)[2], 0, MAX.pts)]).filter(r => r[0] != null && r[1] && r[2] != null);
    rows.sort((a, b) => b[0] - a[0]);
    let out = rows.filter((r, i) => !i || r[0] !== rows[i - 1][0]);
    if (out.length < 2) return null;
    if (out[out.length - 1][0] > 0) out.push([0, 'F', 0]);
    if (out.length > MAX.bands) out = out.slice(0, MAX.bands - 1).concat([out[out.length - 1]]); // 只在读旧数据时会走到；自己填的时候 parseBands 先拦住
    return out;
  }
  // 每行“最低分 等级 绩点”，例如“93 A 4.0”。返回分档，或者一句说哪里不对的话
  function parseBands(text) {
    const rows = String(text || '').split('\n').map(l => l.trim()).filter(Boolean).map(l => l.split(/[\s,，、]+/));
    if (rows.length < 2) return tx('至少写两行', 'Enter at least two lines');
    const bad = rows.findIndex(r => r.length !== 3 || num(r[0], 0, 100) == null || num(r[2], 0, MAX.pts) == null);
    if (bad >= 0) return tx(`第 ${bad + 1} 行不对。每行三样：最低分（0–100） 等级 绩点（0–${MAX.pts}）`, `Line ${bad + 1} doesn’t look right. Each line needs a minimum score (0–100), a letter grade, and grade points (0–${MAX.pts})`);
    const all = rows.map(r => num(r[0], 0, 100)), dup = all.findIndex((m, i) => all.indexOf(m) !== i), mins = [...new Set(all)];
    if (dup >= 0) return tx(`第 ${dup + 1} 行的最低分和前面重复了`, `Line ${dup + 1} repeats a minimum score from an earlier line`);
    const nm = rows.map(r => str(r[1], 4).toUpperCase()), dn = nm.findIndex((m, i) => nm.indexOf(m) !== i); if (dn >= 0) return tx(`第 ${dn + 1} 行的等级名和前面重复了`, `Line ${dn + 1} repeats a letter from an earlier line`);
    if (mins.length + (Math.min(...mins) > 0 ? 1 : 0) > MAX.bands) return tx(`最多 ${MAX.bands} 行（没写 0 分那一档的话，会自动补一行，也算在里面）`, `${MAX.bands} lines max (if you leave out the 0 line, one is added for you and counts toward the limit)`);
    const out = cleanBands(rows); if (out && out.filter(r => String(r[1]).toUpperCase() === 'F').length > 1) return tx('没写 0 分那一档时，会自动补一行“0 F 0”。你已经有一档叫 F 了：请自己把 0 分那一档写上', 'Without a 0 line, “0 F 0” is added automatically. You already have a line called F, so add the 0 line yourself'); // 补完以后也不能有两个同名的档
    return out;
  }
  // 这东西长得像不像日更的数据。不像就不该拿去恢复，也不该悄悄洗成空白
  function looksValid(r) {
    if (!isObj(r) || r.v !== 1) return false;
    for (const k of ['courses', 'homework', 'workouts', 'weights', 'gpaLog', 'wins', 'targets', 'shelf']) if (has(r, k) && !Array.isArray(r[k])) return false;
    for (const k of ['settings', 'diet', 'moves', 'sync', 'lifts']) if (has(r, k) && !isObj(r[k])) return false;
    if (isObj(r.settings) && ((has(r.settings, 'routine') && !Array.isArray(r.settings.routine)) || (has(r.settings, 'menu') && !isObj(r.settings.menu)))) return false; // 没有这几项是旧版本存的，可以；有但样子不对，就是坏的
    if (!['courses', 'homework', 'workouts'].every(k => Array.isArray(r[k]))) return false;
    return r.courses.every(c => !isObj(c) || !has(c, 'items') || Array.isArray(c.items)) && Object.keys(obj(r.diet)).every(d => isObj(r.diet[d]));
  }
  const count = st => st.courses.length + st.courses.reduce((a, c) => a + c.items.length, 0) + st.homework.length + st.workouts.length + st.weights.length + st.wins.length + Object.keys(st.diet).length + Object.keys(st.moves || {}).length + (st.shelf || []).length + Object.keys(st.lifts || {}).length;
  const countAll = st => count(st) + st.gpaLog.length + st.targets.length; // 清洗时数丢了几条用：trim 可能清掉的每一类都在里面
  // rep.lost：洗掉了几条（课、分数、作业、训练、体重、饮食、成果、GPA 和目标的历史，都算），好告诉用户
  function sanitize(raw, now, rep) {
    const st = blank(now), r = obj(raw), s = obj(r.settings), today = ds(now), ids = new Set(); rep = rep || {}; rep.lost = 0;
    const keep = (list, good) => { const a = arr(list), k = a.filter(good); rep.lost += a.length - k.length; return k; };
    const id = x => { let v = typeof x === 'string' && /^[a-z0-9]{1,24}$/i.test(x) ? x : uid(); while (ids.has(v)) v = uid(); ids.add(v); return v; };
    const date = (x, def = today) => isDate(x) ? x : def;
    if (isDate(r.created) && r.created <= today) st.created = r.created;
    const S = st.settings;
    S.scale = ['std', 'simple', 'custom'].includes(s.scale) ? s.scale : 'std';
    S.bands = cleanBands(s.bands); if (S.scale === 'custom' && !S.bands) S.scale = 'std';
    S.weighted = s.weighted === true; S.lvAuto = s.lvAuto === true; S.target = num(s.target, 0, MAX.gpa); S.weekSeen = isDate(s.weekSeen) ? s.weekSeen : '';
    S.plan = st.settings.plan.map((_, i) => str(arr(s.plan)[i], 24));
    S.workoutGoal = Math.round(num(s.workoutGoal, 1, 14, 3)); S.goalOn = s.goalOn === true;
    if (Array.isArray(s.goals)) S.goals = [...new Set(s.goals.map(g => str(g, 16)).filter(Boolean))].slice(0, 8);
    S.lastBackup = isDate(s.lastBackup) ? s.lastBackup : null; S.hideStart = s.hideStart === true;
    S.since = isDate(s.since) ? s.since : ds(now); S.endAt = isTime(s.endAt) ? s.endAt : '22:30';
    if (has(s, 'routine') && !Array.isArray(s.routine)) rep.lost++; if (has(s, 'menu') && !isObj(s.menu)) rep.lost++; if (has(r, 'moves') && !isObj(r.moves)) rep.lost++; if (has(r, 'shelf') && !Array.isArray(r.shelf)) rep.lost++; if (has(r, 'sync') && !isObj(r.sync)) rep.lost++; // 整个容器样子不对：也算丢了
    S.routine = S.routine.map((_, i) => { const raw = arr(s.routine)[i], l = cleanMoves(raw).slice(0, MAX.moves); rep.lost += raw !== undefined && !Array.isArray(raw) ? 1 : arr(raw).length - l.length; return l; });
    MEALS.forEach(k => { const raw = obj(s.menu)[k], l = [...new Set(arr(raw).map(x => str(x, 20)).filter(Boolean))].slice(0, MAX.moves); rep.lost += raw !== undefined && !Array.isArray(raw) ? 1 : arr(raw).length - l.length; S.menu[k] = l; });
    const cs = keep(r.courses, isObj); cs.slice(MAX.courses).forEach(c => { rep.lost += 1 + arr(c.items).length; }); // 超出的课，连同它里面的分数一起算丢了
    st.courses = cs.slice(0, MAX.courses).map(c => {
      const its = keep(c.items, i => isObj(i) && num(i.score, 0, 10000) != null && num(i.full, 0.01, 10000) != null); rep.lost += Math.max(0, its.length - MAX.items);
      const hm = new Map(); arr(c.hist).filter(h => isObj(h) && isDate(h.date) && num(h.p, 0, 1e6) != null).forEach(h => hm.set(h.date, num(h.p, 0, 1e6)));
      rep.lost += c.hist !== undefined && !Array.isArray(c.hist) ? 1 : arr(c.hist).length - Math.min(hm.size, MAX.hist);
      return { id: id(c.id), name: str(c.name, 40) || tx('没名字的课', 'Untitled class'), credits: num(c.credits, 0.1, 30, 1), level: isLevel(c.level) ? c.level : 'n', grade: num(c.grade, 0, 150), sg: num(c.sg, 0, 150), sl: cleanLetter(c.sl), ext: str(c.ext, 60), hist: [...hm].map(([date, p]) => ({ date, p })).sort((a, b) => a.date < b.date ? -1 : 1).slice(-MAX.hist), items: its.slice(0, MAX.items).map(i => ({ id: id(i.id), name: str(i.name, 40) || tx('分数', 'Score'), score: num(i.score, 0, 10000), full: num(i.full, 0.01, 10000), date: date(i.date), hwId: str(i.hwId, 24) })) };
    });
    const cids = new Set(st.courses.map(c => c.id));
    const hwOf = h => {
      const done = num(h.done, 1, 1e14), exam = h.kind === 'exam';
      if (exam && h.rvs !== undefined) rep.lost += Array.isArray(h.rvs) ? h.rvs.length - Math.min(new Set(h.rvs.filter(isDate)).size, MAX.rvs) : 1;
      return { id: id(h.id), ext: str(h.ext, 60), title: str(h.title, 60), courseId: cids.has(h.courseId) ? h.courseId : '', due: h.due, time: isTime(h.time) ? h.time : '', kind: exam ? 'exam' : 'hw', note: str(h.note, 200), mins: cleanMins(h.mins), prep: exam ? cleanPrep(h.prep) : 0, rv: exam && done == null && isDate(h.rv) ? h.rv : '', rvs: exam ? cleanRvs(h.rvs, done == null ? h.rv : '') : [], created: date(h.created), done, doneDay: done == null ? '' : isDate(h.doneDay) ? h.doneDay : ds(new Date(done)), late: done != null && h.late === true && !exam, sy: done != null && h.sy === true, q: done != null && h.q === true, gap: done != null && h.gap === true, ack: done != null && h.ack === true, at: done == null ? null : num(h.at, 1, 1e14, done) };
    }, okHw = h => isObj(h) && str(h.title) && isDate(h.due);
    st.homework = keep(r.homework, okHw).map(hwOf);
    // shelf：学校读进来、还没交、但早于“从哪天起算”的。先放一边，不进清单和统计；日期改回去就回来
    const sh = keep(r.shelf, h => okHw(h) && str(h.ext, 60) && num(h.done, 1, 1e14) == null); rep.lost += Math.max(0, sh.length - MAX.shelf); st.shelf = sh.slice(-MAX.shelf).map(hwOf);
    // 分数挂着的作业要是不在同一门课里（旧备份、手改的数据），就把挂钩松开，分数留着
    st.courses.forEach(c => c.items.forEach(i => { if (!i.hwId) return; const h = st.homework.concat(st.shelf).find(x => x.id === i.hwId); if (!h || h.courseId !== c.id) i.hwId = ''; })); // 放在一边的作业也算在：分数的挂钩不松
    const seenHw = new Set(); st.courses.forEach(c => c.items.forEach(i => { if (i.hwId) { if (seenHw.has(i.hwId)) i.hwId = ''; else seenHw.add(i.hwId); } }));
    st.workouts = keep(r.workouts, w => isObj(w) && isDate(w.date)).map(w => ({ id: id(w.id), date: w.date, type: str(w.type, 24) || '训练', minutes: num(w.minutes, 1, 1440), note: str(w.note, 200), auto: w.auto === true }));
    const wd = new Map(); keep(r.weights, w => isObj(w) && isDate(w.date) && num(w.kg, 20, 400) != null).forEach(w => wd.set(w.date, num(w.kg, 20, 400)));
    st.weights = [...wd].map(([date, kg]) => ({ date, kg })).sort((a, b) => a.date < b.date ? -1 : 1);
    const dr = obj(r.diet);
    // 先看容器对不对（foods 得是一列、checks 得是一组），不对就整天算读不出来，不能当成“这天没记”
    keep(Object.keys(dr), d => isDate(d) && isObj(dr[d]) && (!has(dr[d], 'foods') || Array.isArray(dr[d].foods)) && (!has(dr[d], 'checks') || isObj(dr[d].checks))).forEach(d => {
      const x = dr[d], checks = {}, ck = Object.keys(obj(x.checks)); rep.lost += Math.max(0, ck.length - 30); ck.slice(0, 30).forEach(k => { const n = str(k, 16); if (n && x.checks[k] === true) checks[n] = true; else rep.lost++; });
      const fs = keep(x.foods, f => isObj(f) && str(f.text)); rep.lost += Math.max(0, fs.length - MAX.foods);
      const foods = fs.slice(0, MAX.foods).map(f => ({ id: id(f.id), t: isTime(f.t) ? f.t : '', meal: str(f.meal, 6), text: str(f.text, 80) }));
      if (Object.keys(checks).length || foods.length) st.diet[d] = { checks, foods, full: x.full === true && Object.keys(checks).length > 0 };
    });
    const gl = new Map(); keep(r.gpaLog, e => isObj(e) && isDate(e.date) && (e.g === null || num(e.g, 0, MAX.gpa) != null)).forEach(e => { const g = e.g === null ? null : num(e.g, 0, MAX.gpa); gl.set(e.date, e.r === true || g === null ? { date: e.date, g, r: true } : { date: e.date, g }); }); // 存的是验过的数字，不是原来那个可能是文字的东西
    st.gpaLog = [...gl.values()].sort((a, b) => a.date < b.date ? -1 : 1);
    st.gpaSig = str(r.gpaSig, 4000);
    const tg = new Map(); keep(r.targets, t => isObj(t) && isDate(t.from) && num(t.n, 0, 14) != null).forEach(t => tg.set(t.from, Math.round(num(t.n, 0, 14))));
    st.targets = [...tg].map(([from, n]) => ({ from, n })).sort((a, b) => a.from < b.from ? -1 : 1); rep.lost += Math.max(0, st.targets.length - 400); st.targets = st.targets.slice(-400);
    st.wins = keep(r.wins, w => isObj(w) && str(w.text) && isDate(w.date)).map(w => ({ id: id(w.id), date: w.date, text: str(w.text, 80) }));
    // lifts：哪天、哪个动作，实际做了多少（自己写的一小段字，比如“60kg 8 8 6”）
    if (has(r, 'lifts') && !isObj(r.lifts)) rep.lost++; const lf = obj(r.lifts), lk = Object.keys(lf), ld = lk.filter(k => isDate(k) && isObj(lf[k])).sort().slice(-MAX.hist); rep.lost += lk.length - ld.length; st.lifts = {}; ld.forEach(d => { const o = {}, ks = Object.keys(lf[d]); ks.slice(0, MAX.liftsDay).forEach(k => { const n = str(k, 20), v = str(lf[d][k], 20); if (n && n === k && v) o[n] = v; }); rep.lost += ks.length - Object.keys(o).length; if (Object.keys(o).length) st.lifts[d] = o; else rep.lost++; });
    const mv = obj(r.moves), mk = Object.keys(mv), md = mk.filter(isDate).sort().slice(-MAX.hist); rep.lost += mk.length - md.length; md.forEach(d => { const raw = arr(mv[d]), l = [...new Set(raw.map(x => str(x, 20)).filter(Boolean))].slice(0, MAX.moves); rep.lost += l.length ? raw.length - l.length : Math.max(1, raw.length); if (l.length) st.moves[d] = l; });
    st.sync = { at: str(obj(r.sync).at, 30), n: Math.round(num(obj(r.sync).n, 0, 1e6, 0)), since: isDate(obj(r.sync).since) ? obj(r.sync).since : '', rv: Math.round(num(obj(r.sync).rv, 1, 99, 1)) };
    const n0 = countAll(st); trim(st); rep.lost += n0 - countAll(st); // 超过上限被清掉的也算进去
    return st;
  }
  // 太多时只清最早的“已经结束”的记录；没交的作业永远不自动清
  function trim(st) {
    if (st.homework.length > MAX.homework) { const extra = st.homework.length - MAX.homework, drop = new Set(st.homework.filter(h => h.done).sort((a, b) => a.done - b.done).slice(0, extra).map(h => h.id)); st.homework = st.homework.filter(h => !drop.has(h.id)); st.courses.forEach(c => c.items.forEach(i => { if (drop.has(i.hwId)) i.hwId = ''; })); }
    for (const k of ['workouts', 'wins']) if (st[k].length > MAX[k]) st[k] = st[k].slice().sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0).slice(-MAX[k]);
    if (st.weights.length > MAX.days) st.weights = st.weights.slice(-MAX.days);
    if (st.gpaLog.length > MAX.days) st.gpaLog = st.gpaLog.slice(-MAX.days);
    const days = Object.keys(st.diet); if (days.length > MAX.days) days.sort().slice(0, days.length - MAX.days).forEach(d => delete st.diet[d]);
    return st;
  }
  // 作业、训练、成果快满了（九成），提前告诉用户。（体重、饮食、GPA 记录满 3000 天也会自动清最早的，那是八年多以后的事，不提醒。）课、分数、每天饮食满了是当场说“没记上”
  function nearFull(st) { const F = [[tx('作业', 'Homework'), st.homework.length, MAX.homework], [tx('训练', 'Workouts'), st.workouts.length, MAX.workouts], [tx('成果', 'Wins'), st.wins.length, MAX.wins]].filter(x => x[1] >= x[2] * 0.9); return F.length ? F.map(x => `${x[0]} ${x[1]}/${x[2]}`).join(tx('、', ', ')) : ''; }

  // ---------- GPA ----------
  const bands = st => st.settings.scale === 'custom' && st.settings.bands ? st.settings.bands : SCALES[st.settings.scale] || SCALES.std;
  function coursePct(c, auto) {
    if (!auto && c.grade != null) return c.grade; // 自己手填的总评最优先
    if (!auto && c.sg != null) return c.sg; // 其次是学校系统里读到的总评
    let s = 0, f = 0; for (const i of c.items) { s += i.score; f += i.full; }
    return f > 0 ? s / f * 100 : null;
  }
  // 学校只给等级、不给百分数的课：sl 记着那个等级（比如 "B+"）。算 GPA 时当它在这一档的最低线上；离上一档差几分是不知道的
  const cleanLetter = x => { const v = typeof x === 'string' ? x.trim().toUpperCase() : ''; return /^[A-F][+-]?$/.test(v) ? v : ''; };
  const letterMin = (st, c) => { if (!c.sl) return null; const r = bands(st).find(r => String(r[1]).toUpperCase() === c.sl); return r ? r[0] : null; };
  // 这门课拿哪个数算：自己手填的 → 学校给的百分数 → 学校给的等级 → 自己记的分数
  const pctOf = (st, c) => c.grade != null ? c.grade : c.sg != null ? c.sg : letterMin(st, c) != null ? letterMin(st, c) : coursePct(c);
  const letterMiss = (st, c) => !!c.sl && c.grade == null && c.sg == null && letterMin(st, c) == null; // 学校给了等级，但现在的算法里没有这一档
  const onlyLetter = (st, c) => c.grade == null && c.sg == null && letterMin(st, c) != null;
  function band(st, pct) { const b = bands(st); let i = b.findIndex(r => pct + 1e-9 >= r[0]); if (i < 0) i = b.length - 1; return { i, min: b[i][0], letter: b[i][1], pts: b[i][2] }; }
  // 加权时：AP/IB +1，荣誉 +0.5，不及格（绩点 0）不加
  const coursePts = (st, c, pts, weighted) => pts + (weighted && pts > 0 ? LEVELS[c.level][1] : 0);
  function gpa(st, weighted = st.settings.weighted, patch) {
    let p = 0, cr = 0;
    for (const c of st.courses) { const pct = patch && patch.id === c.id ? patch.pct : pctOf(st, c); if (pct == null) continue; p += coursePts(st, c, band(st, pct).pts, weighted) * c.credits; cr += c.credits; }
    return cr > 0 ? p / cr : null;
  }
  // 这门课到上一档还差几分，到了 GPA 涨多少
  function nextStep(st, c) {
    const pct = pctOf(st, c); if (pct == null) return null;
    const b = bands(st), cur = band(st, pct); let j = cur.i - 1; while (j >= 0 && b[j][2] <= cur.pts) j--;
    if (j < 0) return null;
    const g0 = gpa(st), g1 = gpa(st, undefined, { id: c.id, pct: b[j][0] });
    return { letter: b[j][1], need: b[j][0] - pct, gain: g1 - g0, only: onlyLetter(st, c) }; // only：学校只给了等级，need 是“最多差这么多”，不拿出来说
  }
  // 离升档最近的一门；差得一样多时，挑 GPA 涨得多的。知道百分数的课优先（差几分是真的）；全是只有等级的课时，不比“差几分”（那是估的），只挑升一档 GPA 涨得最多的
  function bestStep(st) { let best = null; for (const c of st.courses) { const n = nextStep(st, c); if (n && n.gain > 1e-9 && (!best || (best.only && !n.only) || (best.only === n.only) && (n.only ? n.gain > best.gain + 1e-9 : n.need < best.need - 1e-9 || (Math.abs(n.need - best.need) < 1e-9 && n.gain > best.gain)))) best = Object.assign({ course: c }, n); } return best; }
  // 显示用：分数只舍不入（89.96 不能显示成 90），差多少只入不舍（照着补一定够）
  const showPct = p => (Math.floor(p * 10 + 1e-6) / 10).toString();
  const showNeed = n => (Math.max(Math.ceil(n * 10 - 1e-6), 1) / 10).toString();
  const showGain = g => g < 0.005 ? tx('不到 0.01', 'up slightly') : '+' + g.toFixed(2);
  // “拿什么算 GPA”的指纹：哪些课有分数、学分、类型、算法。指纹变了，GPA 的变化就不算进步或退步
  function gpaSig(st) { return [st.settings.scale, st.settings.weighted ? 'w' : 'u', st.settings.scale === 'custom' ? JSON.stringify(st.settings.bands) : '', ...st.courses.filter(c => pctOf(st, c) != null).map(c => `${c.id}:${c.credits}:${c.level}${onlyLetter(st, c) ? ':L' : ''}`)].join('|').slice(0, 4000); }
  // 每次保存时记一下 GPA。一天最多一条：同一天里先换算法再涨分，合成一条“重新起算”
  function snapGpa(st, today) {
    const g = gpa(st), L = st.gpaLog, sig = gpaSig(st); let keepR = sig !== st.gpaSig, date = today; st.gpaSig = sig;
    if (L.length && L[L.length - 1].date >= today) { const old = L.pop(); date = old.date; keepR = keepR || old.r === true; } // 同一天；或者手机日期往回调了，就接着改最后那条，日期不倒着走
    const v = g == null ? null : Math.round(g * 1000) / 1000, last = L[L.length - 1];
    if (!last && v == null) return;
    if (last && last.g === v && (!keepR || v == null)) return;
    L.push(keepR || v == null ? { date, g: v, r: true } : { date, g: v });
  }
  const gpaAt = (st, date) => { let g = null; for (const e of st.gpaLog) { if (e.date > date) break; g = e.g; } return g; };
  function addCourse(st, d) { if (st.courses.length >= MAX.courses) return null; const c = { id: uid(), name: str(d.name, 40) || tx('没名字的课', 'Untitled class'), credits: num(d.credits, 0.1, 30, 1), level: isLevel(d.level) ? d.level : 'n', grade: num(d.grade, 0, 150), sg: null, sl: '', ext: str(d.ext, 60), hist: [], items: [] }; st.courses.push(c); return c; }
  function editCourse(st, id, d) { const c = st.courses.find(x => x.id === id); if (!c) return null; c.name = str(d.name, 40) || c.name; c.credits = num(d.credits, 0.1, 30, c.credits); c.level = isLevel(d.level) ? d.level : c.level; c.grade = num(d.grade, 0, 150); return c; }
  function delCourse(st, id) { if (!st.courses.some(c => c.id === id)) return null; st.courses = st.courses.filter(c => c.id !== id); st.homework.concat(st.shelf).forEach(h => { if (h.courseId === id) h.courseId = ''; }); return true; }
  // 挂在作业上的分数：作业得在、得是这门课的、而且还没记过分数
  function addItem(st, cid, d, today) {
    const c = st.courses.find(x => x.id === cid), score = num(d.score, 0, 10000), full = num(d.full, 0.01, 10000, 100), hwId = str(d.hwId, 24); if (!c || score == null || c.items.length >= MAX.items) return null;
    if (hwId) { const h = st.homework.find(x => x.id === hwId); if (!h || itemOfHw(st, hwId) || (h.courseId && h.courseId !== cid)) return null; h.courseId = cid; }
    const i = { id: uid(), name: str(d.name, 40) || tx('分数', 'Score'), score, full, date: isDate(d.date) ? d.date : today, hwId }; c.items.push(i); return i;
  }
  function delItem(st, cid, iid) { const c = st.courses.find(x => x.id === cid); if (!c || !c.items.some(i => i.id === iid)) return null; c.items = c.items.filter(i => i.id !== iid); return true; }
  const itemOfHw = (st, hwId) => { for (const c of st.courses) { const i = c.items.find(i => i.hwId === hwId); if (i) return i; } return null; };

  // ---------- 作业和考试 ----------
  // 截止的那一刻（毫秒）。写了 15:00 就是 15:00 这一分钟过完才算过；没写时间就是当天过完。跟着手机当前的时区走
  function dueTs(h) { const [y, m, d] = h.due.split('-').map(Number); if (!h.time) return new Date(y, m - 1, d + 1, 0, 0, 0).getTime() - 1; const [hh, mm] = h.time.split(':').map(Number); return new Date(y, m - 1, d, hh, mm + 1, 0).getTime() - 1; }
  function hwState(h, now) { if (h.done) return 'done'; if (dueTs(h) < now.getTime()) return 'over'; const n = diffDays(h.due, ds(now)); return n <= 0 ? 'today' : n === 1 ? 'tom' : n <= 6 ? 'week' : 'later'; }
  // mins：大概要做多久（考试是每天复习多久），没填就是 null。prep：考试提前几天开始复习，0 是不用提醒
  const cleanMins = x => { const v = num(x, 1, 600); return v == null ? null : Math.round(v); };
  const cleanPrep = x => Math.round(num(x, 0, 14, 3));
  // rvs：这场考试哪几天复习过（考完以后也留着，算进每周小结和连续天数）。rv 是“最后一次点的那天”，老数据只有它
  const cleanRvs = (list, rv) => [...new Set(arr(list).filter(isDate).concat(isDate(rv) ? [rv] : []))].sort().slice(-MAX.rvs);
  function hwFields(d) { const ex = d.kind === 'exam'; return { title: str(d.title, 60), courseId: str(d.courseId, 24), due: d.due, time: isTime(d.time) ? d.time : '', kind: ex ? 'exam' : 'hw', note: str(d.note, 200), mins: cleanMins(d.mins), prep: ex ? cleanPrep(d.prep) : 0 }; }
  function addHw(st, d, now) { const f = hwFields(d); if (!f.title || !isDate(f.due)) return null; if (f.courseId && !st.courses.some(c => c.id === f.courseId)) f.courseId = ''; const h = Object.assign({ id: uid(), ext: str(d.ext, 60) }, f, { rv: '', rvs: [], created: ds(now), done: null, doneDay: '', late: false, sy: false, q: false, gap: false, ack: false, at: null }); st.homework.push(h); return h; }
  function editHw(st, id, d) {
    const h = st.homework.find(x => x.id === id), f = hwFields(d); if (!h || !f.title || !isDate(f.due)) return null;
    if (f.courseId && !st.courses.some(c => c.id === f.courseId)) f.courseId = '';
    // 已经记了分数的作业：分数跟着作业换课；不许换成“不选”，免得分数和作业对不上
    const from = st.courses.find(c => c.items.some(i => i.hwId === id));
    if (from) { if (!f.courseId) f.courseId = from.id; else if (f.courseId !== from.id) { const to = st.courses.find(c => c.id === f.courseId); if (to.items.length >= MAX.items) return null; const it = from.items.filter(i => i.hwId === id); from.items = from.items.filter(i => i.hwId !== id); to.items.push(...it); } }
    const moved = h.due !== f.due || h.time !== f.time || h.kind !== f.kind; Object.assign(h, f);
    if (h.done && moved) h.late = h.kind !== 'exam' && h.done > dueTs(h); // 交了以后才发现截止时间记错了：按改对的重新看迟没迟
    if (h.kind === 'exam') h.late = false; else { h.rv = ''; h.rvs = []; } return h;
  }
  function delHw(st, id) { if (!st.homework.some(h => h.id === id)) return null; st.homework = st.homework.filter(h => h.id !== id); st.courses.forEach(c => c.items.forEach(i => { if (i.hwId === id) i.hwId = ''; })); return true; }
  // late 不传：按现在有没有过截止时间算。late=false 且已经过了截止：是“早交了、现在才点”，日子记在截止那天
  function completeHw(st, id, now, late) {
    const h = st.homework.find(x => x.id === id); if (!h || h.done) return null;
    const t = now.getTime(), due = dueTs(h), past = t > due;
    h.late = h.kind === 'exam' ? false : late == null ? past : !!late;
    h.done = past && !h.late ? due : t; h.doneDay = past && !h.late ? h.due : ds(now); h.at = t; h.rv = ''; return h; // at：真正点下去的时刻（done 在“过后补记按时交”时记的是截止时间）
  }
  function reopenHw(st, id) { const h = st.homework.find(x => x.id === id); if (!h) return null; h.done = null; h.doneDay = ''; h.late = false; h.sy = false; h.q = false; h.gap = false; h.ack = false; h.at = null; return h; }
  const pending = st => st.homework.filter(h => !h.done).sort((a, b) => dueTs(a) - dueTs(b) || (a.created < b.created ? -1 : 1));
  const doneList = st => st.homework.filter(h => h.done).sort((a, b) => b.done - a.done);
  // 已经过了截止时间的作业里：按时、迟交、还欠着各几份。提前交了但还没到期的，等到期了才算进来
  function dueStats(st, now, from) {
    const t = now.getTime(), r = { n: 0, onTime: 0, late: 0, owed: 0 };
    for (const h of st.homework) { if (h.kind === 'exam' || h.q || (from && h.due < from) || dueTs(h) >= t) continue; if (!h.done) r.owed++; else if (h.late) r.late++; else r.onTime++; r.n++; }
    return r;
  }
  // 还剩多久：给首页“下一份”用。六小时以内说到分钟
  function leftText(ms) { if (ms < 0) return tx('已过', 'past due'); const m = Math.floor(ms / 60000), h = Math.floor(m / 60); if (m < 60) return tx(`还剩 ${Math.max(m, 1)} 分钟`, `${Math.max(m, 1)} min left`); if (h < 6) return tx(`还剩 ${h} 小时` + (m % 60 ? ` ${m % 60} 分` : ''), `${h} hr${m % 60 ? ` ${m % 60} min` : ''} left`); if (h < 48) return tx(`还剩 ${h} 小时`, `${h} hr left`); return tx(`还剩 ${Math.floor(h / 24)} 天`, `${Math.floor(h / 24)} days left`); }

  // ---------- 健身、体重、饮食 ----------
  function addWorkout(st, d, today) { const w = { id: uid(), date: isDate(d.date) ? d.date : today, type: str(d.type, 24) || '训练', minutes: num(d.minutes, 1, 1440), note: str(d.note, 200), auto: d.auto === true }; if (w.minutes != null) w.minutes = Math.round(w.minutes);
    if (st.workouts.length >= MAX.workouts && st.workouts.every(x => x.date > w.date)) return null; // 已经记满了，这条又比哪条都早：记进去马上就会被清掉，不如明说没记上
    st.workouts.push(w); return w; }
  function editWorkout(st, id, d) { const w = st.workouts.find(x => x.id === id); if (!w) return null; w.date = isDate(d.date) ? d.date : w.date; w.type = str(d.type, 24) || w.type; w.minutes = num(d.minutes, 1, 1440); if (w.minutes != null) w.minutes = Math.round(w.minutes); w.note = str(d.note, 200); w.auto = false; return w; }
  function delWorkout(st, id) { const w = st.workouts.find(x => x.id === id); if (!w) return null; st.workouts = st.workouts.filter(x => x.id !== id); if (w.auto) delete st.moves[w.date]; return true; } // 删掉的是“动作全点完自动记的”那次：动作上的勾也一起去掉，不然两边对不上
  // 每周目标：排了具体哪几天就是那几天；没排但自己定了次数就是那个次数；都没有就是没有目标（0）
  const planOf = (st, i) => st.settings.plan[i] || (st.settings.routine[i].length ? '训练' : '');
  const workoutTarget = st => [0, 1, 2, 3, 4, 5, 6].filter(i => planOf(st, i)).length || (st.settings.goalOn ? st.settings.workoutGoal : 0);
  const usesWorkout = st => st.workouts.length > 0 || [0, 1, 2, 3, 4, 5, 6].some(i => planOf(st, i)) || st.settings.goalOn;
  // 目标的变化记下来（从哪天起是多少），以前的周就用以前的目标，不会被今天的计划改写
  function syncTarget(st, today) { const n = workoutTarget(st), T = st.targets; let from = today; if (T.length && T[T.length - 1].from >= today) from = T.pop().from; const prev = T[T.length - 1]; if ((prev ? prev.n : 0) !== n) T.push({ from, n }); if (T.length > 400) T.splice(0, T.length - 400); }
  const targetAt = (st, date) => { let n = 0; for (const t of st.targets) { if (t.from > date) break; n = t.n; } return n; };
  function weekDots(st, today) { const w = weekStart(today); return [0, 1, 2, 3, 4, 5, 6].map(i => { const date = addDays(w, i); return { date, plan: planOf(st, i), done: st.workouts.some(x => x.date === date), today: date === today, past: date < today }; }); }
  function setWeight(st, date, kg) { kg = num(kg, 20, 400); if (!isDate(date) || kg == null) return null; kg = Math.round(kg * 10) / 10; if (st.weights.length >= MAX.days && !st.weights.some(w => w.date === date) && st.weights.every(w => w.date > date)) return null; st.weights = st.weights.filter(w => w.date !== date); st.weights.push({ date, kg }); st.weights.sort((a, b) => a.date < b.date ? -1 : 1); return true; }
  function delWeight(st, date) { if (!st.weights.some(w => w.date === date)) return null; st.weights = st.weights.filter(w => w.date !== date); return true; }
  const day = (st, d) => st.diet[d] || (st.diet[d] = { checks: {}, foods: [], full: false });
  const tidyDay = (st, d) => { const x = st.diet[d]; if (x && !Object.keys(x.checks).length && !x.foods.length) delete st.diet[d]; };
  const isOn = (x, name) => has(x.checks, name) && x.checks[name] === true; // 目标要是叫 constructor 这种名字，也不会被当成“已经勾了”
  const isFull = (st, x) => st.settings.goals.length > 0 && st.settings.goals.every(g => isOn(x, g));
  function toggleGoal(st, date, name) { if (!st.settings.goals.includes(name)) return null; const x = day(st, date); if (isOn(x, name)) delete x.checks[name]; else x.checks[name] = true; x.full = isFull(st, x); tidyDay(st, date); return true; }
  function addFood(st, date, d, now) { const text = str(d.text, 80); if (!text || (st.diet[date] && st.diet[date].foods.length >= MAX.foods)) return null; const f = { id: uid(), t: `${pad(now.getHours())}:${pad(now.getMinutes())}`, meal: str(d.meal, 6), text }; day(st, date).foods.push(f); return f; }
  function delFood(st, date, id) { const x = st.diet[date]; if (!x || !x.foods.some(f => f.id === id)) return null; x.foods = x.foods.filter(f => f.id !== id); tidyDay(st, date); return true; }
  function setGoals(st, list, today) { st.settings.goals = [...new Set(arr(list).map(g => str(g, 16)).filter(Boolean))].slice(0, 8); const x = st.diet[today]; if (x) x.full = isFull(st, x); return true; }
  // goal：空着 = 不定次数；写了数字 = 每周这么多次（排了具体哪几天时，以排的为准）
  function setPlan(st, list, goal) { st.settings.plan = st.settings.plan.map((_, i) => str(arr(list)[i], 24)); const g = num(goal, 1, 14); if (g != null) { st.settings.workoutGoal = Math.round(g); st.settings.goalOn = true; } else if (goal == null || String(goal).trim() === '') st.settings.goalOn = false; return true; }
  function addWin(st, text, date) { text = str(text, 80); if (!text) return null; const w = { id: uid(), date, text }; st.wins.push(w); return w; }
  function delWin(st, id) { if (!st.wins.some(w => w.id === id)) return null; st.wins = st.wins.filter(w => w.id !== id); return true; }

  // ---------- 连续天数、里程碑 ----------
  // “有记录的一天”：这天记了作业、交了作业、练了、记了饮食、体重、分数或成果，任何一样都算。改课的总评、改设置不算
  function activeDays(st) {
    const s = new Set();
    st.homework.forEach(h => { if (!h.ext) s.add(h.created); if (h.done && !h.sy) s.add(h.doneDay); }); // 学校自动读进来的、自动标交了的，不算“自己记了一天”
    st.workouts.forEach(w => s.add(w.date)); st.weights.forEach(w => s.add(w.date)); st.wins.forEach(w => s.add(w.date));
    Object.keys(st.diet).forEach(d => s.add(d));
    st.courses.forEach(c => c.items.forEach(i => s.add(i.date)));
    st.homework.forEach(h => h.rvs.forEach(d => s.add(d))); // 复习了一天也算
    return s;
  }
  function streak(st, today) { const s = activeDays(st); let d = s.has(today) ? today : addDays(today, -1), n = 0; while (s.has(d)) { n++; d = addDays(d, -1); } return n; }
  function milestones(st, today) {
    const out = [], TH = [1, 5, 10, 25, 50, 100, 200, 500];
    const tally = (dates, key, one, many) => { dates.sort(); TH.forEach(n => { if (dates[n - 1]) out.push({ date: dates[n - 1], key: key + n, text: n === 1 ? one : many(n) }); }); };
    tally(st.homework.filter(h => h.kind !== 'exam' && h.done && !h.late && !h.q).map(h => h.doneDay), 'ot', tx('第一次按时交作业', 'First assignment turned in on time'), n => tx(`累计按时交 ${n} 份作业`, `${n} assignments turned in on time`));
    tally(st.workouts.map(w => w.date), 'wo', tx('第一次训练', 'First workout'), n => tx(`累计训练 ${n} 次`, `${n} workouts logged`));
    tally(Object.keys(st.diet).filter(d => st.diet[d].full), 'df', tx('第一天饮食全达标', 'First day meeting every food goal'), n => tx(`饮食全达标累计 ${n} 天`, `${n} days meeting every food goal`));
    let run = 0, prev = null; const hit = new Set();
    [...activeDays(st)].filter(d => d <= today).sort().forEach(d => { run = prev && diffDays(d, prev) === 1 ? run + 1 : 1; prev = d; [3, 7, 14, 30, 60, 100, 200, 365].forEach(n => { if (run === n && !hit.has(n)) { hit.add(n); out.push({ date: d, key: 'st' + n, text: tx(`连续记录 ${n} 天`, `${n}-day streak`) }); } }); });
    // GPA 新高只在“拿同一批课、同一种算法算”的时候才算。课或算法变了（r），从那里重新起算
    let max = null; st.gpaLog.forEach(e => { if (e.r || e.g == null) { max = e.g; return; } if (max != null && e.g > max + 0.004) out.push({ date: e.date, key: 'gpa', text: tx(`GPA 新高 ${e.g.toFixed(2)}`, `New GPA high: ${e.g.toFixed(2)}`) }); if (max == null || e.g > max) max = e.g; });
    return out;
  }

  // ---------- 每周一版的“更新记录” ----------
  // 作业按“哪一周到期”归到那一周，所以一周过完以后，那一周的作业账不会因为后面的事跑到别的周去
  function weekStats(st, w, now) {
    const end = addDays(w, 6), today = ds(now), inW = d => d >= w && d <= end, t = now.getTime(), cur = today >= w && today <= end;
    const due = st.homework.filter(h => h.kind !== 'exam' && !h.q && inW(h.due)); // q：学校说交了但不知道迟没迟，确认前不算按时也不算欠
    const onTime = due.filter(h => h.done && !h.late), lateList = due.filter(h => h.done && h.late), owed = due.filter(h => !h.done && dueTs(h) < t), open = due.filter(h => !h.done && dueTs(h) >= t);
    const ahead = st.homework.filter(h => h.kind !== 'exam' && h.done && !h.late && !h.q && inW(h.doneDay) && h.due > end).length;
    const exams = st.homework.filter(h => h.kind === 'exam' && h.done && inW(h.due)).length;
    const wos = st.workouts.filter(x => inW(x.date));
    const dietFull = Object.keys(st.diet).filter(d => inW(d) && st.diet[d].full).length;
    const ww = st.weights.filter(x => inW(x.date)), before = st.weights.filter(x => x.date < w).pop();
    const w1 = ww.length ? ww[ww.length - 1].kg : null, w0 = before ? before.kg : ww.length > 1 ? ww[0].kg : null;
    const reviews = st.homework.reduce((a, h) => a + h.rvs.filter(inW).length, 0);
    let scores = 0; st.courses.forEach(c => c.items.forEach(i => { if (inW(i.date)) scores++; }));
    // GPA：和上周末比。这周里“重新起算”过，就从最后一次起算的地方比。以前从没有过 GPA，就从这周第一次有的那个数比
    const logs = st.gpaLog.filter(e => inW(e.date)), prior = st.gpaLog.some(e => e.date < w); let g0 = gpaAt(st, addDays(w, -1)), reset = false, first = null;
    logs.forEach((e, i) => { if (!prior && i === 0) { first = e.g; g0 = e.g; } else if (e.r) { reset = true; g0 = e.g; } });
    // 训练目标：这一周最后定的是多少就是多少（本周就是现在的设置；周日看和周一回头看是同一个数）。
    // fresh：这周一那天还没有目标，是周中才第一次定的，这不满一周的不追究少练。周一当天就定了的，照常算一整周
    const target = cur ? workoutTarget(st) : targetAt(st, end), fresh = target > 0 && targetAt(st, w) === 0;
    return { start: w, end, cur, due: due.length, onTime: onTime.length, lateList, owed, open: open.length, ahead, exams, workouts: wos.length, minutes: wos.reduce((a, x) => a + (x.minutes || 0), 0), target, fresh, dietFull, g0, g1: gpaAt(st, end), first, reset, w0, w1, scores, reviews, wins: st.wins.filter(x => inW(x.date)) };
  }
  const names = (list, n = 3) => list.slice(0, n).map(h => h.title).join(tx('、', ', ')) + (list.length > n ? tx(' 等', ' & more') : '');
  const f2 = x => (r100(x) / 100).toFixed(2), sign = x => (x > 0 ? '+' : '−') + Math.abs(x).toFixed(2);
  // 第一版从记录开始的那一周算起。以后补记更早的事，版本号不会跟着重排（更早的只算进总数，不单独成版）
  const firstWeek = (st, today) => { const last = weekStart(today); let w = weekStart(st.created); if (w > last) w = last; if (diffDays(last, w) > 7 * 520) w = addDays(last, -7 * 520); return w; };
  const curVer = (st, today) => `v1.${diffDays(weekStart(today), firstWeek(st, today)) / 7 + 1}`;
  function releases(st, now) {
    const today = ds(now), last = weekStart(today), ms = milestones(st, today), out = [];
    let allOk = 0, hitBefore = false;
    for (let n = 1, w = firstWeek(st, today); w <= last; w = addDays(w, 7), n++) {
      const s = weekStats(st, w, now), L = [], add = (kind, text) => L.push({ kind, text });
      const stars = ms.filter(m => m.date >= s.start && m.date <= s.end).filter((m, i, a) => m.key !== 'gpa' || a.map(x => x.key).lastIndexOf('gpa') === i); stars.forEach(m => add('star', m.text));
      s.wins.forEach(x => add('win', x.text));
      const closed = s.due - s.open; // 这周到期的里面，已经有结果的
      if (s.due) add(s.onTime ? 'add' : 'note', tx((s.cur ? `这周要交 ${s.due} 份作业` : `这周到期 ${s.due} 份作业`) + (s.onTime === s.due ? '，全部按时交了' : s.onTime ? `，按时交了 ${s.onTime} 份` : '') + (s.open ? `，${s.open} 份还没到点` : ''), `${P(s.due, 'assignment')} ${s.cur ? 'due this week' : 'due'}` + (s.onTime === s.due ? (s.due === 1 ? ', turned in on time' : ', all on time') : s.onTime ? `, ${s.onTime} on time` : '') + (s.open ? `, ${s.open} not due yet` : '')));
      if (s.ahead) add('add', tx(`提前交了 ${s.ahead} 份以后才到期的`, `${P(s.ahead, 'upcoming assignment')} turned in early`));
      if (s.exams) add('add', tx(`考完 ${s.exams} 场考试`, `${P(s.exams, 'exam')} completed`));
      const hit = s.target > 0 && s.workouts >= s.target;
      if (s.workouts) add('add', tx(`练了 ${s.workouts} 次` + (s.minutes ? `，共 ${s.minutes} 分钟` : '') + (hit ? '，达到目标' : s.cur && s.target ? `（目标 ${s.target} 次）` : ''), P(s.workouts, 'workout') + (s.minutes ? `, ${s.minutes} min total` : '') + (hit ? ', goal met' : s.cur && s.target ? ` (goal: ${s.target})` : '')));
      if (s.reviews) add('add', tx(`考试复习了 ${s.reviews} 次`, P(s.reviews, 'exam prep session')));
      if (s.dietFull) add('add', tx(`饮食全达标 ${s.dietFull} 天`, `${P(s.dietFull, 'day')} with every food goal met`));
      if (s.scores) add('add', tx(`记了 ${s.scores} 个分数`, `${P(s.scores, 'score')} logged`));
      let gUp = 0;
      if (s.first != null) add('add', tx(`GPA 起点 ${f2(s.first)}`, `Starting GPA: ${f2(s.first)}`));
      if (s.reset) add('note', s.g0 == null ? tx('课或算法变了，GPA 暂时算不出', 'Classes or grading scale changed, so GPA can’t be calculated for now') : tx(`课或算法变了，GPA 从 ${f2(s.g0)} 重新算起`, `Classes or grading scale changed. New GPA baseline: ${f2(s.g0)}`));
      if (s.g1 != null && s.g0 != null && Math.abs(s.g1 - s.g0) >= 0.005) { gUp = s.g1 - s.g0; add(gUp > 0 ? 'up' : 'fix', tx(`GPA ${f2(s.g0)} → ${f2(s.g1)}（${sign(gUp)}）`, `GPA ${f2(s.g0)} → ${f2(s.g1)} (${sign(gUp)})`)); }
      if (s.w1 != null && s.w0 != null && s.w1 !== s.w0) add('note', tx(`体重 ${s.w0} → ${s.w1} kg`, `Weight ${s.w0} → ${s.w1} kg`)); else if (s.w1 != null && s.w0 == null) add('note', tx(`体重 ${s.w1} kg`, `Weight ${s.w1} kg`));
      if (s.lateList.length) add('fix', tx(`迟交 ${s.lateList.length} 份：${names(s.lateList)}`, `${s.lateList.length} late: ${names(s.lateList)}`));
      if (s.owed.length) add('fix', tx(`还没交 ${s.owed.length} 份：${names(s.owed)}`, `${s.owed.length} still missing: ${names(s.owed)}`));
      if (!s.cur && s.target > 0 && !s.fresh && s.workouts < s.target) add('fix', tx(`比目标少练 ${s.target - s.workouts} 次`, `${P(s.target - s.workouts, 'workout')} short of your goal`));
      const good = L.some(l => l.kind !== 'fix' && l.kind !== 'note'), bad = L.some(l => l.kind === 'fix');
      // 这一版的标题：挑这周最值得说的一件事。“连续几周全按时”要求一周接一周都有作业、都按时，中间空一周就重新数
      const weekOk = !s.cur && closed > 0 && s.onTime === closed; if (!s.cur) allOk = weekOk ? allOk + 1 : 0;
      let title = '';
      if (gUp >= 0.005) title = tx(`GPA 涨了 ${f2(gUp)}`, `GPA up ${f2(gUp)}`);
      else if (s.wins.length) title = s.wins[s.wins.length - 1].text;
      else if (hit && !hitBefore) title = tx(`第一次一周练满 ${s.target} 次`, 'First time meeting your weekly workout goal');
      else if (weekOk && allOk >= 2) title = tx(`连续 ${allOk} 周作业全按时`, `${allOk} weeks in a row with everything on time`);
      else if (weekOk) title = tx('这周作业全按时', 'Everything turned in on time');
      else if (hit) title = tx(`练满了 ${s.target} 次`, 'Weekly workout goal reached');
      else if (stars.length) title = stars[stars.length - 1].text;
      else if (s.dietFull >= 3) title = tx(`饮食达标 ${s.dietFull} 天`, `${P(s.dietFull, 'day')} with every food goal met`);
      else if (s.ahead) title = tx(`提前交了 ${s.ahead} 份`, `${s.ahead} turned in early`);
      else if (s.workouts) title = tx(`练了 ${s.workouts} 次`, P(s.workouts, 'workout'));
      else if (s.exams) title = tx(`考完 ${s.exams} 场考试`, `${P(s.exams, 'exam')} completed`);
      else if (s.scores) title = tx(`记了 ${s.scores} 个分数`, `${P(s.scores, 'score')} logged`);
      if (hit) hitBefore = true;
      out.push({ ver: `v1.${n}`, n, start: s.start, end: s.end, cur: s.cur, title, lines: L, clean: !s.cur && good && !bad, stats: s });
    }
    return out.reverse();
  }
  function totals(st, now) { const today = ds(now), r = dueStats(st, now); return { due: r.n, onTime: r.onTime, workouts: st.workouts.length, days: [...activeDays(st)].filter(d => d <= today).length, streak: streak(st, today) }; }

  // ---------- “今天”这一页要的东西 ----------
  function todayView(st, now) {
    const today = ds(now), t = now.getTime(), p = pending(st), x = st.diet[today] || { checks: {}, foods: [] };
    const over = p.filter(h => dueTs(h) < t), soon = p.filter(h => dueTs(h) >= t && diffDays(h.due, today) <= 3), far = p.filter(h => dueTs(h) >= t && diffDays(h.due, today) > 3);
    const lastW = st.weights[st.weights.length - 1], since = st.settings.lastBackup || st.created;
    return {
      today, next: soon[0] || null, left: soon[0] ? leftText(dueTs(soon[0]) - t) : '', over, soon, later: far.length, far: far[0] || null,
      dueToday: soon.filter(h => h.kind !== 'exam' && h.due === today).length, examToday: soon.filter(h => h.kind === 'exam' && h.due === today).length,
      plan: planOf(st, dow(today)), workouts: st.workouts.filter(w => w.date === today), routine: st.settings.routine[dow(today)].map(m => ({ name: m.name, sets: m.sets, on: (st.moves[today] || []).includes(m.name) })),
      goals: st.settings.goals.map(name => ({ name, on: isOn(x, name) })), foods: x.foods,
      streak: streak(st, today), week: weekStats(st, weekStart(today), now), gpa: gpa(st), ver: curVer(st, today),
      backupDue: count(st) > 0 && diffDays(today, since) >= (st.settings.lastBackup ? 14 : 7), weightDue: st.weights.length > 0 && diffDays(today, lastW.date) >= 7, nearFull: nearFull(st),
    };
  }
  // 画面要不要重画：日期变了、有作业刚过了截止时间、或者“下一份还剩多久”那句话该变了
  function tick(st, now) { const t = now.getTime(), p = st.homework.filter(h => !h.done), next = p.filter(h => dueTs(h) >= t).sort((a, b) => dueTs(a) - dueTs(b))[0]; return ds(now) + '/' + st.homework.filter(h => dueTs(h) < t).length + '/' + p.filter(h => dueTs(h) < t).length + '/' + (next ? leftText(dueTs(next) - t) : '') + '/' + (tonight(st, now).late ? 1 : 0); } // 第二个数：已经到期的一共几份（交了的也算，按时率要跟着变）
  // 某一天做到了几项饮食目标。今天按现在的目标数；以前的天按那天自己留下的勾数，改了目标也不会把以前做到的抹掉
  const dietCount = (st, d, today) => { const x = st.diet[d]; return !x ? 0 : d === today ? st.settings.goals.filter(g => isOn(x, g)).length : Object.keys(x.checks).filter(k => x.checks[k] === true).length; };
  // ---------- 每门课的分数走势、今日动作、每餐常吃的 ----------
  // 每次保存时记一下各门课的分数。一天一条，分数没变不记。GPA 页的曲线用它。日期倒退了（改过手机时间）就接着改最后那一条
  function snapCourses(st, today) { st.courses.forEach(c => { const p = coursePct(c); if (p == null || onlyLetter(st, c)) return; const v = Math.round(p * 10) / 10, H = c.hist; let date = today; if (H.length && H[H.length - 1].date >= today) date = H.pop().date; if (!H.length || H[H.length - 1].p !== v) H.push({ date, p: v }); if (H.length > MAX.hist) H.splice(0, H.length - MAX.hist); }); } // 同一天、或者手机日期往回调了：接着改最后那条，前面的历史不动
  function setRoutine(st, i, list) { if (!(i >= 0 && i < 7)) return null; const l = cleanMoves(list); if (l.length > MAX.moves) return null; st.settings.routine[i] = l; return true; }
  function setMenu(st, meal, list) { if (!MEALS.includes(meal)) return null; const l = [...new Set(arr(list).map(x => str(x, 20)).filter(Boolean))]; if (l.length > MAX.moves) return null; st.settings.menu[meal] = l; return true; }
  // 点一下动作：做完 / 取消。今天排的动作全点完，自动记一次训练（带 auto 记号）；又取消了一个，就把这次自动记的收回。自己手记的训练不动
  function toggleMove(st, date, name) {
    const plan = st.settings.routine[dow(date)].map(m => m.name); if (!plan.includes(name)) return null;
    const l = (st.moves[date] || []).filter(x => plan.includes(x)), on = l.includes(name), next = on ? l.filter(x => x !== name) : l.concat(name), all = plan.every(n => next.includes(n));
    if (next.length) st.moves[date] = next; else delete st.moves[date];
    if (all && !st.workouts.some(w => w.date === date)) addWorkout(st, { type: planOf(st, dow(date)), date, auto: true }, date);
    if (!all) st.workouts = st.workouts.filter(w => !(w.date === date && w.auto));
    const days = Object.keys(st.moves); if (days.length > MAX.hist) days.sort().slice(0, days.length - MAX.hist).forEach(d => delete st.moves[d]);
    return true;
  }
  // ---------- 从学校系统读进来的作业 ----------
  // data：{ v:1, at:'读的时间（ISO）', courses:[{ext,name,grade?}], work:[{ext,title,course,due,time?,state:'assigned'|'done'|'missing',late?}] }
  // 规矩：
  // · at 必须是真的时间，而且比上一次用过的那份晚；旧的、一样的都不用，什么也不改
  // · 只收 since 这天起（含当天）到期的；没有截止日期的不收。同一份（ext 相同）只更新，不重复加。这次没读到的不删
  // · 课：ext 对得上的就是它；对不上、但正好有一门名字一样又没连过学校的，就连上它（不另建一门）；否则新建
  // · 学校的总评放在 sg，不动自己手填的 grade
  // · 那边交了，这边自动算交了。过了截止时间才看到“交了”又没说是不是迟交的：不再催，但记成“待确认”（q），确认前不算按时也不算欠
  // · 自己点了交了的，不会被改回去；自动标的，那边后来说了迟不迟，跟着改
  const syncTime = at => { const t = typeof at === 'string' && at.length <= 40 ? Date.parse(at) : NaN; return /^\d{4}-\d\d-\d\dT/.test(at) && isFinite(t) ? t : null; };
  function applySync(st, data, now) {
    const d = obj(data), t = syncTime(d.at); if (d.v !== 1 || t == null || t > now.getTime() + 864e5 || !Array.isArray(d.work) || !Array.isArray(d.courses)) return null;
    const r = { added: 0, done: 0, changed: 0, courses: 0, unsure: 0, gap: 0, old: false }, byExt = new Map(), last = syncTime(st.sync.at);
    // 比上次旧的一律不用。和上次是同一份（sameT）只做两种“补”，别的一概不碰，免得把你后来改的、删的又弄回去：
    //   redo：旧程序读过、新程序来补课的新字段（等级、类型），只补还在的课；back：把“从哪天起算”往前改了，只补新进范围的作业
    const sameT = last != null && t === last, back = sameT && !!st.sync.since && st.settings.since < st.sync.since, redo = sameT && (st.sync.rv || 1) < SYNC_RV;
    if (last != null && (t < last || (sameT && !back && !redo))) { r.old = true; return r; }
    for (const c of d.courses.filter(isObj)) {
      const ext = str(c.ext, 60), name = fixName(str(c.name, 40)); if (!ext || !name) continue;
      let x = st.courses.find(y => y.ext === ext);
      if (!x && sameT) continue; /* 同一份文件：你删掉的课不再加回来，也不重新去认同名的课 */
      if (!x) { const same = st.courses.filter(y => !y.ext && y.name.toLowerCase() === name.toLowerCase()); if (same.length === 1) { x = same[0]; x.ext = ext; r.changed++; } }
      const lv = isLevel(c.level) ? c.level : guessLevel(name);
      if (x && fixName(x.name) !== x.name) { x.name = fixName(x.name); r.changed++; } /* 只改更正表里的那几个旧写法；你自己改的课名、别的课名都不动 */
      if (!x) { x = addCourse(st, { name, ext, level: lv }); if (!x) continue; r.courses++; }
      else if (!st.settings.lvAuto && x.level === 'n' && lv !== 'n') { x.level = lv; r.changed++; r.lv = (r.lv || 0) + 1; } /* 只补这一回：以后你自己改的类型不会被读进来的盖掉 */
      byExt.set(ext, x); const g = num(c.grade, 0, 150); if (g != null && x.sg !== g) { x.sg = g; r.changed++; }
      const L = cleanLetter(c.letter); if (L && x.sl !== L) { x.sl = L; r.changed++; } // 这次没带等级（比如只读了 Classroom）：上次读到的留着
    }
    if (!st.settings.lvAuto) { st.settings.lvAuto = true; if (!st.settings.weighted && st.settings.target == null && [...byExt.values()].some(x => x.level !== 'n')) { st.settings.weighted = true; r.wOn = true; } } // 有 AP / IB / 荣誉课：主数先按加权（两个数页面上都有）。已经定了目标的不动，免得目标对不上
    if (sameT && !back) { st.sync.rv = SYNC_RV; return r; }
    for (const w of d.work.filter(isObj)) {
      const ext = str(w.ext, 60), title = str(w.title, 60), due = w.due; if (!ext || !title || !isDate(due) || due < st.settings.since) continue;
      if (back && (due >= st.sync.since || st.homework.some(y => y.ext === ext))) continue; /* 往前改起算日：只收新进范围、这里还没有的；已经在的不动 */
      const c = byExt.get(str(w.course, 60)), time = isTime(w.time) ? w.time : '', si = st.shelf.findIndex(y => y.ext === ext); if (si >= 0) st.homework.push(st.shelf.splice(si, 1)[0]); // 放在一边的那份现在在范围里了：拿回来，写过的备注都在
      let h = st.homework.find(y => y.ext === ext);
      const open = w.state === 'assigned' || w.state === 'missing', known = typeof w.late === 'boolean'; // 只认明确写着的状态；缺了、不认识的，一律不动“交没交”
      if (!h) { h = addHw(st, { title, due, time, courseId: c ? c.id : '', ext }, now); if (!h) continue; r.added++; }
      // 是照学校的说法自动标的，学校现在又明确说没交（被退回、撤回）：先跟着改回没交，下面才好跟着改日期
      if (open && h.done && h.sy && h.kind !== 'exam') { reopenHw(st, h.id); r.changed++; }
      if (!h.done && (h.title !== title || h.due !== due || h.time !== time)) { h.title = title; h.due = due; h.time = time; r.changed++; }
      if (w.state === 'done' && !h.done) { const q = !known && now.getTime() > dueTs(h) && h.kind !== 'exam'; completeHw(st, h.id, now, known ? w.late : false); h.sy = true; h.q = q; if (q) r.unsure++; else r.done++; }
      else if (w.state === 'done' && h.sy && known && h.kind !== 'exam' && (h.q || h.late !== w.late)) { h.late = w.late; h.q = false; r.changed++; }
      if (w.state === 'done' && h.gap) { h.gap = false; r.changed++; } // 学校那边也显示交了：不用再提醒
      else if (open && h.done && !h.sy && h.kind !== 'exam' && !h.gap && !h.ack && t > (h.at || h.done)) { h.gap = true; r.gap++; } // 自己点了交了，之后读到学校还明确显示没交：不改你的记录，但要提醒（可能传了文件没点提交）
    }
    st.sync = { at: d.at, n: st.homework.filter(h => h.ext).length, since: st.settings.since, rv: SYNC_RV }; return r;
  }
  // 改“从哪天起算”：学校读进来、还没交、又早于这一天的，先放到一边（shelf），不进清单和统计——不删，写过的备注都在；日期改回去就回来。交了的、自己手记的不动
  function setSince(st, day) {
    if (!isDate(day)) return null; const out = st.homework.filter(h => h.ext && !h.done && h.due < day), back = st.shelf.filter(h => h.due >= day);
    if (st.shelf.length - back.length + out.length > MAX.shelf) return null;
    st.settings.since = day; st.homework = st.homework.filter(h => !out.includes(h)).concat(back); st.shelf = st.shelf.filter(h => !back.includes(h)).concat(out); st.sync.n = st.homework.filter(h => h.ext).length; return { out: out.length, back: back.length };
  }
  // “你点了交了、学校还显示没交”的那份：人说“确实交了”（比如交的是纸质的），以后不再为它提醒
  function ackHw(st, id) { const h = st.homework.find(x => x.id === id); if (!h || !h.gap) return null; h.gap = false; h.ack = true; return h; }
  // 自动记的训练要和动作上的勾对得上：今天的动作改过以后没全点完，就把自动记的那次收回
  function fixAuto(st, date, add) {
    const plan = st.settings.routine[dow(date)].map(m => m.name), on = st.moves[date] || [], keep = on.filter(n => plan.includes(n)), all = plan.length > 0 && plan.every(n => keep.includes(n));
    if (on.length !== keep.length) { if (keep.length) st.moves[date] = keep; else delete st.moves[date]; }
    if (!all) st.workouts = st.workouts.filter(w => !(w.date === date && w.auto));
    else if (add && !st.workouts.some(w => w.date === date)) addWorkout(st, { type: planOf(st, dow(date)), date, auto: true }, date); // 只在刚改完计划时补记（add）：计划改少以后剩下的正好都做完了，也算练了。平常保存时不补，免得删掉的训练自己又回来
  }
  // 今天这个动作实际做了多少：写一小段字。空着就是去掉
  function setLift(st, date, name, text) { if (!isDate(date) || !st.settings.routine[dow(date)].some(m => m.name === name)) return null; const v = str(text, 20), o = st.lifts[date] || {}; if (v && !has(o, name) && Object.keys(o).length >= MAX.liftsDay) return null; if (v) o[name] = v; else delete o[name]; /* 一天里换过动作，旧动作的记录留着；所以一天的上限比“一天最多几个动作”宽 */ if (Object.keys(o).length) st.lifts[date] = o; else delete st.lifts[date]; const ds_ = Object.keys(st.lifts); if (ds_.length > MAX.hist) ds_.sort().slice(0, ds_.length - MAX.hist).forEach(d => delete st.lifts[d]); return true; }
  // 这个动作上一次（这一天以前）做了多少
  function lastLift(st, name, before) { const d = Object.keys(st.lifts).filter(k => k < before && st.lifts[k][name]).sort().pop(); return d ? { date: d, text: st.lifts[d][name] } : null; }
  // 升一档还差多少：只对“用自己记的分数自动算”的课算得出来（学校怎么加权我们不知道）。下一次满分 full，至少要考几分
  function upNeed(st, c, full) {
    if (c.grade != null || c.sg != null || onlyLetter(st, c) || !(full > 0)) return null; let S0 = 0, F0 = 0; for (const i of c.items) { S0 += i.score; F0 += i.full; } if (!(F0 > 0)) return null;
    const b = bands(st), cur = band(st, S0 / F0 * 100); let j = cur.i - 1; while (j >= 0 && b[j][2] <= cur.pts) j--; if (j < 0) return null;
    const need = Math.ceil((b[j][0] * (F0 + full) / 100 - S0) * 10 - 1e-9) / 10; return { letter: b[j][1], need: Math.max(0, need), can: need <= full };
  }
  // ---------- GPA 目标倒推 ----------
  // 想到目标 GPA，哪几门课各涨到哪一档，加起来要涨的分最少。只看已经有分数的课；每门课可以选“不动”或升到上面任意一档
  // 算法：每门课选一档的分组背包，按“要涨的分（0.1 分一格）”排，找最少的那一格。课太多算不动时退回“每次挑最划算的一步”
  // 达到没达到：按显示出来的两位小数比。页面上写 3.70、目标 3.70，就是达到了，不会再出“还差 0.01”
  const r100 = x => Math.round(x * 100 + 1e-7);
  const gpaHit = (g, target) => g != null && target != null && r100(g) >= r100(target); // 页面上的“达到了”、倒推、小结都问它，不各算各的
  function gpaPlan(st, target = st.settings.target) {
    const g = gpa(st); if (target == null || g == null) return null;
    const w = st.settings.weighted, b = bands(st), cs = st.courses.filter(c => pctOf(st, c) != null), CR = cs.reduce((a, c) => a + c.credits, 0);
    const skipped = st.courses.length - cs.length, out = { target, g, reached: gpaHit(g, target), can: true, steps: [], g1: g, cost: 0, max: g, skipped, exact: true, est: cs.some(c => onlyLetter(st, c)) }; // est：有的课只知道等级，差几分是估的，不能说“最省”
    if (out.reached) return out;
    const opts = cs.map(c => { const pct = pctOf(st, c), cur = band(st, pct), p0 = coursePts(st, c, cur.pts, w), L = []; let top = cur.pts;
      for (let j = cur.i - 1; j >= 0; j--) if (b[j][2] > top) { top = b[j][2]; L.push({ c, pct, from: cur.letter, letter: b[j][1], min: b[j][0], cost: Math.max(Math.ceil((b[j][0] - pct) * 10 - 1e-6), 1), gain: (coursePts(st, c, b[j][2], w) - p0) * c.credits }); }
      return L; });
    const R = (r100(target) / 100 - 0.005 - 5e-10) * CR - cs.reduce((a, c) => a + coursePts(st, c, band(st, pctOf(st, c)).pts, w) * c.credits, 0); // 要补的绩点×学分。线比 gpaHit 的严 5e-10，照着涨完一定显示成达到
    const maxGain = opts.reduce((a, L) => a + (L.length ? L[L.length - 1].gain : 0), 0); out.max = g + maxGain / CR;
    if (R <= 0) { out.reached = true; return out; } // 按学分加起来算已经够了（和上面只差在小数点后十几位）：算到了，不给一张空的单子
    if (maxGain < R) { out.can = false; return out; }
    // 先用贪心找一个做得到的走法，它要涨的分就是上限
    const lvl = opts.map(() => -1); let got = 0, U = 0;
    while (got < R) { let bi = -1, br = -1; opts.forEach((L, i) => { const k = lvl[i] + 1; if (k >= L.length) return; const pc = lvl[i] < 0 ? 0 : L[lvl[i]].cost, pg = lvl[i] < 0 ? 0 : L[lvl[i]].gain, r = (L[k].gain - pg) / (L[k].cost - pc); if (r > br) { br = r; bi = i; } }); if (bi < 0) break; const L = opts[bi], k = ++lvl[bi]; got += L[k].gain - (k ? L[k - 1].gain : 0); U += L[k].cost - (k ? L[k - 1].cost : 0); }
    let pick = lvl.slice();
    if ((U + 1) * opts.length <= 2e6) {
      let dp = new Float64Array(U + 1); const ch = opts.map(() => new Int8Array(U + 1).fill(-1));
      opts.forEach((L, i) => { const nx = dp.slice(); L.forEach((o, k) => { for (let c = o.cost; c <= U; c++) { const v = dp[c - o.cost] + o.gain; if (v > nx[c] + 1e-12) { nx[c] = v; ch[i][c] = k; } } }); dp = nx; });
      let c = 0; while (c < U && dp[c] < R) c++;
      for (let i = opts.length - 1; i >= 0; i--) { const k = ch[i][c]; pick[i] = k; if (k >= 0) c -= opts[i][k].cost; } // 每门课那一步只看它之前的课，所以倒着取正好对得上
    } else out.exact = false;
    out.steps = pick.map((k, i) => k < 0 ? null : opts[i][k]).filter(Boolean).map(o => ({ course: o.c, pct: o.pct, from: o.from, letter: o.letter, min: o.min, need: o.cost / 10, gain: o.gain / CR, only: onlyLetter(st, o.c) })).sort((x, y) => x.need - y.need || y.gain - x.gain);
    out.cost = out.steps.reduce((a, x) => a + Math.round(x.need * 10), 0) / 10; out.g1 = g + out.steps.reduce((a, x) => a + x.gain, 0);
    return out;
  }

  // ---------- 每周小结 ----------
  // 说的是刚过完的那一周（周一到周日），和再前一周比。周一到周三在首页露面，点了“知道了”就收起
  function weekReview(st, now) {
    const today = ds(now), w1 = weekStart(today), w = addDays(w1, -7), end = addDays(w, 6); if (st.created > end) return null; // 上周还没开始用
    const a = weekStats(st, w, now), b = weekStats(st, addDays(w, -7), now), hasB = st.created <= addDays(w, -1), L = [];
    const arrow = (x, y) => !hasB ? '' : x > y ? 'up' : x < y ? 'down' : 'same';
    if (a.due) { const closed = a.due - a.open, bad = []; if (a.lateList.length) bad.push(tx(`迟交 ${a.lateList.length} 份`, `${a.lateList.length} late`)); if (a.owed.length) bad.push(tx(`还欠 ${a.owed.length} 份`, `${a.owed.length} missing`));
      L.push({ k: 'hw', name: tx('作业', 'Homework'), text: tx(`${a.onTime}/${closed} 按时`, `${a.onTime}/${closed} on time`) + (bad.length ? tx('，', ', ') + bad.join(tx('，', ', ')) : ''), dir: b.due - b.open > 0 && closed > 0 ? arrow(a.onTime / closed, b.onTime / (b.due - b.open)) : '', bad: bad.length > 0 }); }
    if (a.exams) L.push({ k: 'exam', name: tx('考试', 'Exams'), text: tx(`考完 ${a.exams} 场`, `${a.exams} done`), dir: '' });
    if (a.reviews) L.push({ k: 'rev', name: tx('复习', 'Studying'), text: tx(`${a.reviews} 次`, P(a.reviews, 'session')), dir: arrow(a.reviews, b.reviews) });
    if (a.workouts || a.target) L.push({ k: 'wo', name: tx('训练', 'Workouts'), text: tx(`${a.workouts} 次` + (a.target ? `（目标 ${a.target}）` : '') + (a.minutes ? `，${a.minutes} 分钟` : ''), `${a.workouts}` + (a.target ? ` (goal ${a.target})` : '') + (a.minutes ? `, ${a.minutes} min` : '')), dir: arrow(a.workouts, b.workouts), bad: a.target > 0 && !a.fresh && a.workouts < a.target });
    if (a.dietFull) L.push({ k: 'diet', name: tx('饮食', 'Food'), text: tx(`全达标 ${a.dietFull} 天`, `all goals met on ${P(a.dietFull, 'day')}`), dir: arrow(a.dietFull, b.dietFull) });
    if (a.g1 != null && a.g0 != null && Math.abs(a.g1 - a.g0) >= 0.005) L.push({ k: 'gpa', name: 'GPA', text: `${f2(a.g0)} → ${f2(a.g1)}`, dir: a.g1 > a.g0 ? 'up' : 'down' });
    if (!L.length) return null; // 上周什么都没记，就不出小结
    // 这周：还要交几份、考几场
    const t = now.getTime(), e1 = addDays(w1, 6), inThis = h => h.due >= w1 && h.due <= e1, overdue = st.homework.filter(h => !h.done && h.kind !== 'exam' && dueTs(h) < t);
    const due = st.homework.filter(h => h.kind !== 'exam' && !h.done && inThis(h) && dueTs(h) >= t).length, exs = st.homework.filter(h => h.kind === 'exam' && !h.done && inThis(h) && dueTs(h) >= t).sort((x, y) => dueTs(x) - dueTs(y)), ex = exs.length;
    const canRev = exs.filter(h => h.prep > 0 && h.due > today).length, nowT = workoutTarget(st), e0 = exs[0], WDN = tx(['周一', '周二', '周三', '周四', '周五', '周六', '周日'], ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']);
    // 这周先盯一件：欠的 → 迟交 → 少练 → 考试 → GPA 目标 → 照旧
    const plan = gpaPlan(st); let focus;
    if (overdue.length) focus = { text: tx(`先把过期的 ${overdue.length} 份补上`, overdue.length === 1 ? 'Catch up on the overdue assignment first' : `Catch up on the ${overdue.length} overdue assignments first`), tab: 'hw' };
    else if (a.lateList.length) focus = { text: tx(`上周迟交 ${a.lateList.length} 份。这周每份早一天动手`, `${P(a.lateList.length, 'assignment')} ${a.lateList.length === 1 ? 'was' : 'were'} late last week. Try starting a day earlier this week`), tab: 'hw' };
    else if (a.target > 0 && !a.fresh && a.workouts < a.target && nowT > 0) focus = { text: tx(`上周少练 ${a.target - a.workouts} 次。这周练满 ${nowT} 次`, `${P(a.target - a.workouts, 'workout')} short last week. Aim for ${P(nowT, 'workout')} this week`), tab: 'body' }; // 这周已经不设训练目标了，就不拿旧次数来催
    else if (canRev) focus = { text: tx(`这周考 ${ex} 场。到了复习那几天，每天点一次“今天复习了”`, `${P(ex, 'exam')} this week. On study days, tap “Mark as studied” once a day`), tab: 'hw' };
    else if (ex) focus = { text: tx((e0.due === today ? '今天' : WDN[dow(e0.due)]) + '有考试 · ', `Exam ${e0.due === today ? 'today' : 'on ' + WDN[dow(e0.due)]} · `) + (e0.title.length > 18 ? e0.title.slice(0, 18) + '…' : e0.title) + (ex > 1 ? tx(`，这周一共 ${ex} 场`, `, ${ex} this week`) : ''), tab: 'hw' }; // 今天就考、或者设了不用提醒复习：没有“今天复习了”可点，只说哪天考
    else if (plan && !plan.reached && plan.can) focus = { text: plan.steps[0].only ? tx(`${plan.steps[0].course.name} 从 ${plan.steps[0].from} 升到 ${plan.steps[0].letter}`, `${plan.steps[0].course.name}: ${plan.steps[0].from} → ${plan.steps[0].letter}`) : tx(`${plan.steps[0].course.name} 再涨 ${showNeed(plan.steps[0].need)} 分到 ${plan.steps[0].letter}`, `${plan.steps[0].course.name}: ${showNeed(plan.steps[0].need)} more ${showNeed(plan.steps[0].need) === '1' ? 'point' : 'points'} for ${art(plan.steps[0].letter)} ${plan.steps[0].letter}`), tab: 'gpa' };
    else focus = { text: tx('上周没有要补的，照这样来', 'You’re on track.'), tab: '' };
    return { start: w, end, ver: `v1.${diffDays(w, firstWeek(st, today)) / 7 + 1}`, lines: L, due, exams: ex, focus, seen: st.settings.weekSeen === w, fresh: diffDays(today, w1) <= 2, a, b };
  }
  function setWeekSeen(st, w) { if (!isDate(w)) return null; st.settings.weekSeen = w; return true; }
  // “学校说交了、不知道迟没迟”的那份：人来定
  // ---------- 今晚做什么 ----------
  // 要做的：过期的、今天到期的、明天到期的作业，加上“该复习了”的考试。没填时长的按 30 分钟估。
  // 排法：谁的截止早谁先（今晚以后才到期的，都算“今晚做完”那个点）。最晚几点开始：保证每一份都赶在自己的截止前做完
  const GUESS = 30;
  // 这场考试今天是不是该复习：没考、设了提前几天、已经进了那几天、还没到考试当天
  const reviewed = (h, today) => h.rvs.includes(today); // 今天复习过没有：只看复习记录。rv 只是留给旧数据的
  const inReview = (h, today) => h.kind === 'exam' && !h.done && h.prep > 0 && h.due > today && diffDays(h.due, today) <= h.prep;
  function tonight(st, now) {
    const today = ds(now), t = now.getTime(), tom = addDays(today, 1), d0 = pd(today), [eh, em] = st.settings.endAt.split(':').map(Number);
    const end = new Date(d0.getFullYear(), d0.getMonth(), d0.getDate(), eh, em, 0).getTime(), items = [];
    for (const h of st.homework) {
      if (h.done) continue; const due = dueTs(h);
      if (h.kind !== 'exam') { if (h.due <= tom) items.push({ h, rev: false, over: due < t, due: due < t ? null : due, dl: due < t ? end : Math.min(end, due) }); }
      else if (inReview(h, today) && !reviewed(h, today)) items.push({ h, rev: true, over: false, dl: end });
    }
    items.sort((a, b) => a.dl - b.dl || (a.rev ? 1 : 0) - (b.rev ? 1 : 0) || dueTs(a.h) - dueTs(b.h) || (a.h.id < b.h.id ? -1 : 1));
    let total = 0, start = Infinity, guess = 0;
    items.forEach(x => { x.guess = x.h.mins == null; x.mins = x.guess ? GUESS : x.h.mins; if (x.guess) guess++; total += x.mins; start = Math.min(start, x.dl - total * 60000); });
    if (!items.length) return { items, total: 0, guess: 0, start: null, late: false, begin: null, finish: null, end, miss: [], overEnd: false };
    const late = start < t, begin = late ? t : start; let cum = 0;
    if (late) { // 来不及了：先保住还赶得上的真截止，过期的、复习、只是“今晚做完”的往后让。保得住的份数是所有排法里最多的
      const q = items.slice(), out = []; let cur = begin;
      while (q.length) {
        const keep = []; let c = cur; // 从现在起，最多能按时交哪几份：按截止先后一份份加，超了就去掉最费时间的那份
        q.filter(x => x.due != null).sort((a, b) => a.due - b.due).forEach(x => { keep.push(x); c += x.mins * 60000; if (c > x.due) { let k = 0; keep.forEach((y, i) => { if (y.mins > keep[k].mins) k = i; }); c -= keep[k].mins * 60000; keep.splice(k, 1); } });
        let pick = q[0]; c = cur + pick.mins * 60000; for (const x of keep) { if (x === pick) continue; c += x.mins * 60000; if (c > x.due) { pick = keep[0]; break; } } // 先做排在最前的那件会不会害得别的赶不上：会，就先做最急的那份
        out.push(pick); q.splice(q.indexOf(pick), 1); cur += pick.mins * 60000;
      }
      items.length = 0; out.forEach(x => items.push(x));
    }
    items.forEach(x => { x.at = begin + cum * 60000; cum += x.mins; x.miss = x.due != null && begin + cum * 60000 > x.due ? Math.ceil((begin + cum * 60000 - x.due) / 60000) : 0; }); // miss：照这样排，这一件会比它自己的截止晚几分钟
    const finish = begin + total * 60000;
    return { items, total, guess, start, late, begin, finish, end, miss: items.filter(x => x.miss), overEnd: finish > end }; // late 有两种：某一件赶不上自己的截止（miss），或者总量超过了“几点前做完”（overEnd）
  }
  function setEndAt(st, v) { if (!isTime(v)) return null; st.settings.endAt = v; return true; }
  // 今天复习过了：再点一下取消
  function markReview(st, id, today) { const h = st.homework.find(x => x.id === id); if (!h || h.kind !== 'exam' || h.done || !isDate(today)) return null; const on = !reviewed(h, today); h.rv = on ? today : ''; h.rvs = cleanRvs(h.rvs.filter(d => d !== today), on ? today : ''); return h; }
  // 还没考的考试，最近的在前
  function exams(st, now) { const t = now.getTime(), today = ds(now); return st.homework.filter(h => h.kind === 'exam' && !h.done && dueTs(h) >= t).sort((a, b) => dueTs(a) - dueTs(b)).map(h => ({ h, days: diffDays(h.due, today) })); }
  const durText = m => tx(m < 60 ? m + ' 分钟' : Math.floor(m / 60) + ' 小时' + (m % 60 ? ' ' + (m % 60) + ' 分' : ''), m < 60 ? m + ' min' : Math.floor(m / 60) + ' hr' + (m % 60 ? ' ' + (m % 60) + ' min' : ''));
  const clock = ms => { const d = new Date(ms); return tm(pad(d.getHours()) + ':' + pad(d.getMinutes())); };
  // 钟点前面带上是哪天：排到半夜以后的，不能只写一个看着正常的钟点
  const when = (ms, now, at) => { const k = diffDays(ds(new Date(ms)), ds(now)), A = at && LANG === 'en' ? 'at ' : ''; return (k <= 0 ? A : k === 1 ? tx('明天 ', 'tomorrow ' + A) : k === 2 ? tx('后天 ', A ? 'in 2 days ' + A : 'in 2 days, ') : tx(k + ' 天后 ', A ? `in ${k} days ${A}` : `in ${k} days, `)) + clock(ms); };

  // ---------- 加到手机日历：把没交的作业、没考的考试写成一个日历文件（.ics）----------
  // 全在本机生成，不经过任何服务器。每条带两次提醒：前一晚 8 点；有钟点的再加提前 2 小时，没钟点的加当天早上 7 点
  // 不写 METHOD：这是自己导入用的文件，不是发给别人的邀请
  const icsEsc = s => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  const icsFold = line => { let out = '', n = 0; for (const ch of line) { const c = ch.codePointAt(0), b = c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4; if (n + b > 73) { out += '\r\n '; n = 1; } out += ch; n += b; } return out; };
  function toIcs(st, now) {
    const t = now.getTime(), z = n => String(n).padStart(2, '0'), ymd = s => s.replace(/-/g, '');
    const stamp = now.getUTCFullYear() + z(now.getUTCMonth() + 1) + z(now.getUTCDate()) + 'T' + z(now.getUTCHours()) + z(now.getUTCMinutes()) + z(now.getUTCSeconds()) + 'Z';
    const list = st.homework.filter(h => !h.done && dueTs(h) >= t).sort((a, b) => dueTs(a) - dueTs(b)).slice(0, 300);
    const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//rigeng//rigeng 1.0//ZH', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:' + icsEsc(tx('日更作业', 'Homework'))];
    const alarm = (trig, text) => L.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + icsEsc(text), 'TRIGGER:' + trig, 'END:VALARM');
    for (const h of list) {
      const c = st.courses.find(x => x.id === h.courseId), ex = h.kind === 'exam', sum = (ex ? tx('考试：', 'Exam: ') : tx('交：', 'Due: ')) + h.title + (c ? tx('（' + c.name + '）', ' (' + c.name + ')') : '');
      L.push('BEGIN:VEVENT', 'UID:' + h.id + '@rigeng.local', 'DTSTAMP:' + stamp);
      if (h.time) { const [hh, mm] = h.time.split(':').map(Number); L.push('DTSTART:' + ymd(h.due) + 'T' + z(hh) + z(mm) + '00'); }
      else L.push('DTSTART;VALUE=DATE:' + ymd(h.due), 'DTEND;VALUE=DATE:' + ymd(addDays(h.due, 1)));
      L.push('SUMMARY:' + icsEsc(sum)); if (h.note) L.push('DESCRIPTION:' + icsEsc(h.note));
      L.push('TRANSP:TRANSPARENT');
      // 提醒写的是“比开始早多少分钟”。按真实的日期算，换夏令时那天也还是前一晚 8 点、早上 7 点
      const [y, mo, dd] = h.due.split('-').map(Number), eve = new Date(y, mo - 1, dd - 1, 20, 0, 0).getTime(), gap = (a, b) => Math.round((a - b) / 60000);
      if (h.time) { const [hh, mm] = h.time.split(':').map(Number); alarm('-PT' + gap(new Date(y, mo - 1, dd, hh, mm, 0).getTime(), eve) + 'M', sum); alarm('-PT2H', sum); }
      else { const day0 = new Date(y, mo - 1, dd, 0, 0, 0).getTime(); alarm('-PT' + gap(day0, eve) + 'M', sum); alarm('PT' + gap(new Date(y, mo - 1, dd, 7, 0, 0).getTime(), day0) + 'M', sum); }
      L.push('END:VEVENT');
    }
    L.push('END:VCALENDAR');
    return { n: list.length, text: L.map(icsFold).join('\r\n') + '\r\n' };
  }
  function confirmHw(st, id, late) { const h = st.homework.find(x => x.id === id); if (!h || !h.q) return null; h.late = !!late; h.q = false; h.sy = false; return h; }
  // ---------- 放到网上的那份学校作业是加密的 ----------
  // 密钥：32 个随机字节，写成 43 个字符（base64url）。只在自己的电脑和手机里，不进记录、不进备份
  // 文件：{ v:1, iv:12 字节, ct:密文+校验 }，AES-256-GCM。解不开（密钥不对、被人改过一个字）就整个不用
  const okKey = k => typeof k === 'string' && /^[A-Za-z0-9_-]{43}$/.test(k);
  const b64d = s => { const b = atob(String(s).replace(/-/g, '+').replace(/_/g, '/')), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
  const SEAL_AAD = 'rigeng-sync-v1';
  async function openSealed(box, key) {
    if (!isObj(box) || Object.keys(box).length !== 3 || box.v !== 1 || !okKey(key) || typeof box.iv !== 'string' || typeof box.ct !== 'string' || box.ct.length > 4e6 || !/^[A-Za-z0-9_-]{16}$/.test(box.iv) || !/^[A-Za-z0-9_-]{22,}$/.test(box.ct)) throw new Error('bad box');
    const k = await crypto.subtle.importKey('raw', b64d(key), 'AES-GCM', false, ['decrypt']);
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64d(box.iv), additionalData: new TextEncoder().encode(SEAL_AAD) }, k, b64d(box.ct));
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(pt));
  }
  // 这个地址是不是“自己电脑上 / 家里 Wi-Fi 里”：是的话读没加密的 sync.json；不是（放在网上的）只读加密的
  const isLocalHost = h => /^(localhost|127\.0\.0\.1|\[::1\]|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)$/.test(String(h));
  return { PARTW, TYPEW, fixName, tx, P, tr, untr, tm, art, setLang, lang, levelName, guessLevel, letterMiss, pctOf, onlyLetter, cleanLetter, f2, gpaHit, reviewed, gpaPlan, weekReview, setWeekSeen, inReview, when, tonight, setEndAt, markReview, exams, durText, clock, toIcs, GUESS, setLift, lastLift, upNeed, ackHw, fixAuto, okKey, openSealed, isLocalHost, SEAL_AAD, confirmHw, planOf, setSince, MEALS, snapCourses, setRoutine, setMenu, toggleMove, applySync, countAll, dietCount, isOn, MAX, ds, pd, addDays, diffDays, dow, weekStart, isDate, isTime, uid, DEFAULT_GOALS, SCALES, LEVELS, blank, sanitize, looksValid, count, trim, nearFull, parseBands, cleanBands, bands, coursePct, band, gpa, nextStep, bestStep, showPct, showNeed, showGain, gpaSig, snapGpa, gpaAt, addCourse, editCourse, delCourse, addItem, delItem, itemOfHw, dueTs, hwState, addHw, editHw, delHw, completeHw, reopenHw, pending, doneList, dueStats, leftText, addWorkout, editWorkout, delWorkout, workoutTarget, usesWorkout, syncTarget, targetAt, weekDots, setWeight, delWeight, toggleGoal, addFood, delFood, setGoals, setPlan, addWin, delWin, activeDays, streak, milestones, weekStats, curVer, releases, totals, todayView, tick, num, str };
});
