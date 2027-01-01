// 日更：界面。数据只存在这台设备的浏览器里（localStorage），不上传。
'use strict';
const C = Core, KEY = 'rigeng.v1', $ = s => document.querySelector(s);
const WD = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
const TABS = [['today', '今天', 'M4 11l8-7 8 7v9h-5v-6H9v6H4z'], ['hw', '作业', 'M6 3h12v18H6zM9 8h6M9 12h6M9 16h3'], ['gpa', 'GPA', 'M4 20V10M10 20V4M16 20v-7M22 20H2'], ['body', '身体', 'M3 12h3l2-6 4 12 3-9 2 3h4'], ['log', '进度', 'M12 3l2.6 5.6 6 .8-4.4 4.2 1.1 6-5.3-3-5.3 3 1.1-6L3.4 9.4l6-.8z']];
let hwQ = ''; // 作业页搜的词
let S, lastRaw = null, tab = 'today', hwTab = 'todo', sheet = null, pendingFn = null, toastT = 0, undoTok = null, saveOk = true, loadNote = '', lostN = 0, badRaw = '', badGen = 0, holdSave = false, lastTick = '', hiddenAt = 0, lastDone = 0, newVer = false, swReg = null, persisted = null;
const now = () => new Date(), today = () => C.ds(now());
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtD = s => { const d = C.pd(s); return `${d.getMonth() + 1}月${d.getDate()}日`; };
const f1 = x => (Math.round(x * 10) / 10).toString(), f2 = C.f2; // 两位小数：和“达到没达到”用同一种四舍五入
const course = id => S.courses.find(c => c.id === id);

// ---------- 存取：只有真的写进去了才算数 ----------
const readRaw = k => { try { return localStorage.getItem(k || KEY); } catch (e) { return null; } };
const stash = (k, v) => { try { localStorage.setItem(KEY + k, v); return true; } catch (e) { return false; } };
const drop = k => { try { localStorage.removeItem(KEY + k); } catch (e) { } };
const revive = raw => C.sanitize(JSON.parse(raw), now());
// 读不懂、或者读出来少了几条：原样另存一份。另存不成，就先不让新的盖上去，等人处理
function noteBad(raw, kind, n) { if (raw !== badRaw) badGen++; badRaw = raw; loadNote = kind; lostN = n || 0; holdSave = !stash('.bad', raw); } // badGen：现在提醒的是第几份读不出的记录。按钮上带着它，旧按钮管不了新的一份
function load() {
  const raw = readRaw(); lastRaw = raw; loadNote = ''; badRaw = ''; holdSave = false;
  if (raw == null) { S = C.blank(now()); return; }
  let o = null; try { o = JSON.parse(raw); } catch (e) { }
  if (!C.looksValid(o)) { S = C.blank(now()); return noteBad(raw, 'bad'); }
  const rep = {}; S = C.sanitize(o, now(), rep); if (rep.lost) noteBad(raw, 'part', rep.lost);
}
// 把 st 写进存储。成功了它才变成当前数据
function persist(st) {
  const raw = JSON.stringify(normal(st));
  try { localStorage.setItem(KEY, raw); } catch (e) { saveOk = false; return false; }
  saveOk = true; lastRaw = raw; S = st; return true;
}
// 别的标签页改过：先拿到最新的再动手，免得用旧的一份盖掉新的
function syncFromStorage() { const raw = readRaw(); if (raw == null || raw === lastRaw) return false; load(); clearUndo(); return true; }
function clearUndo() { if (!undoTok) return; undoTok = null; clearTimeout(toastT); $('#toast').className = ''; }
const held = () => { if (holdSave) toast('先处理页面顶上那条提醒（读不出的记录还没另存），再记东西'); return holdSave; };
// 改数据都走这里。fn 返回 null 表示没改成；存不上就退回原样。返回 false 表示这次没成
function mutate(fn, msg, opt = {}) {
  syncFromStorage(); clearUndo(); if (held()) { render(); return false; }
  const before = JSON.stringify(S), r = fn();
  if (r === null) { S = revive(before); render(); toast(opt.fail || '没记上，这条可能已经不在了'); return false; }
  const st = S; S = revive(before);
  if (!persist(st)) { render(); toast('没存上。可能是存储满了，或者开了无痕模式'); return false; }
  render(); if (msg) toast(msg, opt.undo === false ? null : before);
  return r === undefined ? true : r;
}
// 整份换掉（清空、从备份恢复、撤销）也走同一套
function replaceAll(st, msg, canUndo) {
  syncFromStorage(); clearUndo(); if (held()) { render(); return false; } // 同步完才知道有没有读不出来的，所以在这之后查
  const before = JSON.stringify(S);
  if (!persist(st)) { render(); toast('没存上，原来的记录没动'); return false; }
  loadNote = ''; render(); if (sheet) redraw(); toast(msg, canUndo ? before : null); return true;
}
// 清空、恢复：换之前留一份现在的。留底有两个位置（.prev、.prev2），每份前面带着留下它的时间。
// 一条总的规矩：留底，程序自己从不删、不盖。只有用户在备份页亲手删。
// 具体做法：① 已经留着一份和现在的记录一模一样的：就用它，不重写，它的时间也不动；
// ② 否则往空位置写（空的，或者里面是一份确确实实的空白）；③ 没有空位置返回 'full'、写不进去返回 'nokeep'、
// 留底读不出来返回 'unread'，都什么也不动，先问或者先停；④ 现在的记录本身是空白的，就不留（没什么可留）；
// ⑤ 要换成的和现在的一模一样，就什么都不做。
// 找回以后那份留底还留着：这样找回了又撤销，还能再找回
const SLOTS = ['.prev', '.prev2'], OLD_SLOTS = ['.tmp']; // .tmp：上一版留下的，只读不写
// 留着的每一份，新的在前。哪个位置读的时候出了错，结果上会带 failed：这时不能把“读不到”当成“没有”
function keeps() {
  let failed = false; const out = SLOTS.concat(OLD_SLOTS).map(k => { let s; try { s = localStorage.getItem(KEY + k); } catch (e) { failed = true; return null; } if (s == null) return null; const i = s.indexOf('|'), t = i > 0 && /^\d+$/.test(s.slice(0, i)) ? Number(s.slice(0, i)) : 0; return { k, t, raw: t ? s.slice(i + 1) : s, all: s }; }).filter(Boolean).sort((a, b) => b.t - a.t);
  out.failed = failed; return out;
}
const normal = st => { const t = today(); C.fixAuto(st, t); C.snapGpa(st, t); C.snapCourses(st, t); C.syncTarget(st, t); C.trim(st); return st; }; // 和存之前做的一样
const DEFAULTS = JSON.stringify(C.blank(new Date()).settings);
// 空白：什么记录都没有（GPA 和训练目标的历史也算记录），设置也没动过
const emptyState = st => C.countAll(st) === 0 && JSON.stringify(st.settings) === DEFAULTS;
// 这份留底是不是一份确确实实的空白（只有这种才允许被新的留底盖掉）：读得懂，读出来一条不少，
// 原文里的设置本来就是默认的（不是坏了以后被改回默认的），而且什么记录都没有
const blankKeep = raw => { try { const o = JSON.parse(raw), rep = {}; if (!C.looksValid(o) || JSON.stringify(o.settings) !== DEFAULTS) return false; const st = C.sanitize(o, now(), rep); return rep.lost === 0 && C.countAll(st) === 0; } catch (e) { return false; } };
function swapAll(st, msg, noKeep) {
  syncFromStorage(); if (held()) { render(); return false; } // 读不出的那份还没另存好，这时候清空或恢复会把它盖掉，先拦住
  const before = JSON.stringify(S);
  if (JSON.stringify(normal(revive(JSON.stringify(st)))) === before) { toast(emptyState(S) ? '已经没有记录了' : '现在已经是这份记录了'); return 'same'; }
  let neu = null;
  if (!noKeep && !emptyState(S)) {
    const ks = keeps(); if (ks.failed) return 'unread';
    if (!ks.some(x => x.raw === before)) { // 没有现成的一份，才需要写
      neu = SLOTS.find(k => { const x = ks.find(y => y.k === k); return !x || blankKeep(x.raw); });
      if (!neu) return 'full';
      if (!stash(neu, Date.now() + '|' + before)) return 'nokeep'; // 没写成，那个位置原来是什么还是什么
    }
  }
  if (!replaceAll(st, msg, true)) { if (neu) drop(neu); return false; } // 主数据没换成：这一次刚写的那份（内容就是现在的记录）收掉。不是这一次写的，一律不动
  return true;
}
function doSwap(st, msg, word) {
  // “不留，直接做”的确认框开着的时候，记录要是又变了（别的页面刚记了东西），就不做，让人重新确认
  const r = swapAll(st, msg), seen = lastRaw, go = () => { syncFromStorage(); if (lastRaw !== seen) { render(); return toast(`记录刚刚变了，请重新确认要不要${word}`); } if (swapAll(st, msg, true) === true) { tab = 'today'; render(); } };
  if (r === 'unread') return toast(`现在读不到以前留的记录，先不${word}。过一会儿再试`);
  if (r === 'nokeep') return confirmDo('空间不够，留不下现在这份', `还是要${word}吗？这样做了，现在的记录就找不回来了（除非你已经在别处备份）。`, `不留，直接${word}`, go);
  if (r === 'full') return confirmDo('已经留着两份旧记录了', `这台设备上留着两份以前的记录，放不下现在这份。可以先到“备份和恢复”最下面，把不要的那份删掉再来；或者这次不留，直接${word}（现在的记录就找不回来了）。`, `不留，直接${word}`, go);
  if (r === true) { tab = 'today'; render(); }
}
function toast(msg, undo) {
  undoTok = undo ? { before: undo, after: lastRaw } : null; const t = $('#toast');
  t.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button data-a="undo">撤销</button>' : ''}`; t.className = 'on';
  clearTimeout(toastT); toastT = setTimeout(() => { t.className = ''; undoTok = null; }, undo ? 6000 : 3200);
}

// ---------- 小零件 ----------
function dueLabel(h, n) {
  const st = C.hwState(h, n), k = C.diffDays(h.due, C.ds(n)), tm = h.time ? ' ' + h.time : '', ex = h.kind === 'exam';
  if (st === 'over') return k === 0 ? `今天${tm} 已过` : ex ? `${fmtD(h.due)} 已过` : `过期 ${-k} 天`;
  if (k <= 2) return ['今天', '明天', '后天'][k] + tm;
  return (k <= 6 ? `${WD[C.dow(h.due)]} ${fmtD(h.due)}` : `${fmtD(h.due)} ${WD[C.dow(h.due)]}`) + tm;
}
function hwRow(h, n) {
  const st = C.hwState(h, n), c = course(h.courseId), ex = h.kind === 'exam';
  return `<div class="row hw ${st}" data-k="${esc((h.title + ' ' + (c ? c.name : '')).toLowerCase())}"><button class="ck" data-a="done" data-id="${h.id}" aria-label="${ex ? '考完了' : '交了'}：${esc(h.title)}"></button><button class="rb" data-a="sheet" data-s="hw" data-id="${h.id}"><b>${ex ? '<i class="tag">考试</i>' : ''}${esc(h.title)}</b><span>${c ? esc(c.name) + ' · ' : ''}<em>${dueLabel(h, n)}</em>${h.mins && !ex ? ' · ' + C.durText(h.mins) : ''}</span></button></div>`;
}
// 进了复习期的考试：一个写着字的按钮，点了算今天复习过，再点取消。和“交了 / 考完了”的圆圈分开，不会点错
function revBtn(h) { if (!C.inReview(h, today())) return ''; const on = C.reviewed(h, today()); return `<button class="btn sm ghost rv${on ? ' on' : ''}" data-a="rev" data-id="${h.id}" data-want="${on ? 0 : 1}" aria-pressed="${on}">${on ? '已复习 ✓' : '今天复习了'}</button>`; }
function spark(vals, cls = '') {
  if (vals.length < 2) return '';
  const lo = Math.min(...vals), hi = Math.max(...vals), sp = hi - lo || 1, n = vals.length;
  const pt = vals.map((v, i) => `${(i / (n - 1) * 100).toFixed(1)},${(26 - (v - lo) / sp * 22).toFixed(1)}`);
  return `<svg class="spark ${cls}" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pt.join(' ')}"/></svg>`;
}
// 点阵数字：每个字 5×7 个点。大数字都用它画，不用从网上装字体
const DM = { 0: '01110100011001110101110011000101110', 1: '00100011000010000100001000010001110', 2: '01110100010000100010001000100011111', 3: '11110000010000101110000010000111110', 4: '00010001100101010010111110001000010', 5: '11111100001111000001000011000101110', 6: '00110010001000011110100011000101110', 7: '11111000010001000100010000100001000', 8: '01110100011000101110100011000101110', 9: '01110100011000101111000010001001100', '.': '00000000000000000000000000110001100', '-': '00000000000000011111000000000000000', '/': '00001000010001000100010001000010000', 'v': '00000000001000110001100010101000100', '—': '00000000000000011111000000000000000' };
function dm(text, cls = '') {
  const cs = [...String(text)].filter(c => DM[c]); let x = 0, r = '';
  cs.forEach(c => { const w = c === '.' ? 3 : 5, off = c === '.' ? 1 : 0; for (let i = 0; i < 35; i++) if (DM[c][i] === '1') { const cx = i % 5 - off; if (cx >= 0 && cx < w) r += `<rect x="${x + cx + .08}" y="${(i / 5 | 0) + .08}" width=".84" height=".84"/>`; } x += w + 1; });
  return `<span class="vh">${esc(text)}</span><svg class="dm ${cls}" viewBox="0 0 ${Math.max(1, x - 1)} 7" aria-hidden="true">${r}</svg>`;
}
const syncWhen = () => { const d = new Date(S.sync.at); if (!S.sync.at || isNaN(d)) return ''; const t = C.ds(d), k = C.diffDays(today(), t), hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; return (k === 0 ? '今天' : k === 1 ? '昨天' : fmtD(t)) + ' ' + hm; };
// 每页顶上一条：左边是上次从学校系统读进来的时间，右边是现在第几版（点它看更新记录）
function strip() {
  const n = now(), w = syncWhen(), old = w && C.diffDays(today(), C.ds(new Date(S.sync.at))) >= 2, st = C.streak(S, today());
  return `<div class="strip"><button class="st${w && !old ? '' : ' off'}" data-a="sheet" data-s="sync"><i></i><span>${w ? `学校作业 · ${w} 读过${old ? '（有点久了）' : ''}` : '学校作业还没读进来'}</span></button><button class="pill" data-a="tab" data-t="log">${C.curVer(S, today())}${st ? ` · 连续 ${st} 天` : ''}</button></div>`;
}
// GPA 走势：从上一次换算法之后算起，最近 30 次
const gpaTrend = () => { const k = S.gpaLog.map(e => !!e.r).lastIndexOf(true); return S.gpaLog.slice(k < 0 ? 0 : k).filter(e => e.g != null).slice(-30).map(e => e.g); };
const histOf = c => c.hist.slice(-30).map(x => x.p);
const chip = (name, value, label, on) => `<label class="chip"><input type="radio" name="${name}" value="${esc(value)}"${on ? ' checked' : ''}><span>${esc(label)}</span></label>`;
const empty = (text, btn = '') => `<div class="empty"><p>${text}</p>${btn}</div>`;
const cell = (v, l, a) => a ? `<button class="cell" ${a}><b>${v}</b><span>${l}</span></button>` : `<div class="cell"><b>${v}</b><span>${l}</span></div>`;
const todoOf = cid => S.homework.filter(x => !x.done && x.courseId === cid).sort((a, b) => C.dueTs(a) - C.dueTs(b));
function notices() {
  let h = '';
  if (newVer) h += `<button class="card line solo info" data-a="reload">日更有新版本，点一下换上<i>›</i></button>`;
  if (!saveOk) h += `<div class="card warn">现在记的东西存不上。请关掉无痕模式，或清一点手机空间。</div>`;
  if (loadNote) h += `<div class="card warn">${loadNote === 'bad' ? '上次的记录读不出来，现在是空白的。' : `上次的记录有 ${lostN} 条读不出来，别的都在。`}${holdSave ? '读不出的那份没能另存，所以现在先不能记新的。复制出来留着，或者点“不要了”。' : '读不出的那份另外留着。'}<div class="acts"><button class="btn sm" data-a="copy-bad" data-g="${badGen}">复制读不出的那份</button>${holdSave ? `<button class="btn sm ghost" data-a="drop-bad" data-g="${badGen}">不要了</button>` : '<button class="btn sm ghost" data-a="hide-note">知道了</button>'}</div></div>`;
  return h;
}

// 上周小结：周一到周三在首页露面，点“知道了”收起。说上周怎么样、这周有什么、先盯哪一件
const DIR = { up: '↑', down: '↓', same: '持平' };
function weekHtml(n) {
  const r = C.weekReview(S, n); if (!r || r.seen || !r.fresh) return '';
  const nx = []; if (r.due) nx.push(`要交 ${r.due} 份`); if (r.exams) nx.push(`考 ${r.exams} 场`);
  return `<section class="card wk"><div class="ch"><h2>上周小结<small>${r.ver} · ${fmtD(r.start)}–${fmtD(r.end)}</small></h2><button class="link" data-a="tab" data-t="log">每周记录 ›</button></div>${r.lines.map(l => `<div class="mini wkr"><span>${l.name}</span><b>${esc(l.text)}</b><i${l.dir ? ` aria-label="和前一周比：${DIR[l.dir]}"` : ''}>${l.dir ? DIR[l.dir] : ''}</i></div>`).join('')}<div class="mini wkr wkn"><span>这周</span><b>${nx.length ? nx.join('，') : '还没有记要交的'}</b></div>${r.focus.tab ? `<button class="line wkf" data-a="tab" data-t="${r.focus.tab}"${r.focus.tab === 'hw' ? ' data-h="todo"' : ''}><span><small>这周先盯一件</small>${esc(r.focus.text)}</span><i>›</i></button>` : `<div class="line wkf"><span><small>这周先盯一件</small>${esc(r.focus.text)}</span></div>`}<div class="acts"><button class="btn sm ghost" data-a="weekok" data-w="${r.start}">知道了</button></div>${r.lines.some(l => l.dir) ? '<p class="hint">上周小结里的 ↑ ↓ 是和再前一周比。</p>' : ''}</section>`;
}

// ---------- 今天 ----------
function vToday() {
  const n = now(), v = C.todayView(S, n), d = C.pd(v.today), w = v.week, bits = [];
  if (v.over.length) bits.push(`<b class="bad">${v.over.length} 项过期</b>`);
  if (v.dueToday) bits.push(`今天要交 ${v.dueToday} 份`); if (v.examToday) bits.push(`今天考 ${v.examToday} 场`);
  if (!v.over.length && !v.dueToday && !v.examToday) bits.push('今天没有要交的');
  if (v.plan) bits.push(v.workouts.length ? '已练' : v.plan === '训练' ? '有训练' : `练${esc(v.plan)}`);
  if (v.goals.length) bits.push(`饮食 ${v.goals.filter(g => g.on).length}/${v.goals.length}`);
  let h = strip() + `<header class="top"><div><h1>${d.getMonth() + 1}月${d.getDate()}日 <small>${WD[C.dow(v.today)]}</small></h1><p class="lead">${bits.map(b => `<span>${b}</span>`).join('')}</p></div></header>` + notices();
  const noData = !S.courses.some(c => !c.ext || c.grade != null || c.items.length) && !S.homework.some(x => !x.ext) && !C.usesWorkout(S); // 学校自动读进来的课和作业不算“已经会用了”
  const wkH = weekHtml(n), urgent = v.over.length > 0 || (v.next && C.dueTs(v.next) - n.getTime() <= 2 * 3600e3); // 有过期的、或两小时内要交：小结让到作业下面
  h += gapHtml() + (urgent ? '' : wkH);
  if (!S.settings.hideStart && noData) h += `<section class="card start"><h2>开始用</h2><p>不用一次设完，用到哪个点哪个。</p>
    <button class="line" data-a="sheet" data-s="hw">记第一份作业<i>›</i></button><button class="line" data-a="sheet" data-s="course">加一门课，算 GPA<i>›</i></button><button class="line" data-a="sheet" data-s="plan">排每周哪天训练<i>›</i></button><button class="line" data-a="sheet" data-s="goals">改每天的饮食目标<i>›</i></button>
    <button class="link" data-a="hide-start">知道了，不再提示</button></section>`;
  // 下一份：最快要到点的那一个
  if (v.next) { const x = v.next, c = course(x.courseId), ex = x.kind === 'exam'; h += `<section class="card next ${C.hwState(x, n)}${C.dueTs(x) - n.getTime() <= 2 * 3600e3 ? ' hot' : ''}"><div class="nl">${ex ? '下一场考试' : '下一份要交的'}<b>${v.left}</b></div><div class="row hw"><button class="rb" data-a="sheet" data-s="hw" data-id="${x.id}"><b>${esc(x.title)}</b><span>${c ? esc(c.name) + ' · ' : ''}${dueLabel(x, n)}</span></button><button class="btn big" data-a="done" data-id="${x.id}">${ex ? '考完了' : x.ext ? '记为交了' : '交了'}</button></div>${ex && C.inReview(x, v.today) ? `<div class="acts revline">${revBtn(x)}<span>${C.diffDays(x.due, v.today) === 1 ? '明天考' : `还有 ${C.diffDays(x.due, v.today)} 天考`}</span></div>` : ''}</section>`; }
  // 作业：过期的最多列三份（最近过期的），再列三天内的
  const tn = C.tonight(S, n), exs = C.exams(S, n).filter(x => !v.next || x.h.id !== v.next.id), t0 = n.getTime();
  const overShow = v.over.slice(-3), rest = v.soon.slice(1).filter(x => x.kind !== 'exam'), show = rest.slice(0, 2), more = C.pending(S).filter(x => x.kind !== 'exam' && C.dueTs(x) >= n.getTime()).length - (v.next && v.next.kind !== 'exam' ? 1 : 0) - show.length; // 三天内的最多再列两份，首页不拉太长
  h += `<section class="card"><div class="ch"><h2>作业</h2><button class="link" data-a="tab" data-t="hw" data-h="todo">全部${more ? `（后面还有 ${more} 份）` : ''} ›</button></div>`;
  if (v.over.length > 3) h += `<button class="line bad" data-a="tab" data-t="hw" data-h="todo">还有 ${v.over.length - 3} 份过期更久的<i>›</i></button>`;
  if (tn.items.length) h += `<button class="line plan${tn.miss.length ? ' late' : ''}" data-a="sheet" data-s="tonight"><span>今晚 ${tn.items.length} 件，约 ${C.durText(tn.total)}</span><b>${tn.late ? '现在就开始' : `最晚 ${C.clock(tn.start)} 开始`}</b><i>›</i></button>`;
  h += overShow.map(x => hwRow(x, n)).join('') + show.map(x => hwRow(x, n)).join('');
  // 这一块只说作业。考试在下面自己那一块，不混进来
  const hwNext = v.next && v.next.kind !== 'exam', farHw = !hwNext && !rest.length ? C.pending(S).find(x => x.kind !== 'exam' && C.dueTs(x) >= t0) : null;
  if (farHw) h += `<p class="hint keep far">三天内没有要交的。下一份：${esc(farHw.title)}（${dueLabel(farHw, n)}）</p>`;
  else if (!overShow.length && !rest.length) h += empty(hwNext ? '三天内就上面这一份。' : S.homework.length ? '没有要交的了。' : '还没记作业。老师一布置，点下面的 ＋ 记下来。');
  h += `</section>` + (urgent ? wkH : '');
  if (exs.length) h += `<section class="card"><div class="ch"><h2>考试</h2><button class="link" data-a="sheet" data-s="exam">＋ 记考试</button></div>${exs.slice(0, 3).map(x => { const c = course(x.h.courseId); return `<div class="row exam"><button class="rb" data-a="sheet" data-s="hw" data-id="${x.h.id}"><b>${esc(x.h.title)}</b><span>${c ? esc(c.name) + ' · ' : ''}${dueLabel(x.h, n)}${x.h.prep && !C.inReview(x.h, v.today) ? ` · 提前 ${x.h.prep} 天复习` : x.h.rvs.length ? ` · 复习过 ${x.h.rvs.length} 天` : ''}</span></button>${revBtn(x.h)}<span class="cd">${x.days <= 0 ? '今天' : x.days === 1 ? '明天' : `<b>${x.days}</b> 天`}</span></div>`; }).join('')}${exs.length > 3 ? `<button class="line" data-a="tab" data-t="hw" data-h="todo">还有 ${exs.length - 3} 场<i>›</i></button>` : ''}</section>`;
  // 两小块：GPA、这一周练了哪几天
  const best = C.bestStep(S), dots = C.weekDots(S, v.today), gl = gpaTrend(), gp = C.gpaPlan(S), gs = gp && !gp.reached && gp.can && gp.steps.length ? gp.steps[0] : null;
  h += `<div class="tiles"><button class="tile" data-a="tab" data-t="gpa"><span class="lab"><span>GPA</span><span>各科 ›</span></span>${spark(gl)}${v.gpa == null ? '<span class="say">还没有成绩</span>' : `<span class="dmw">${dm(f2(v.gpa))}</span>`}<span class="sub">${v.gpa == null ? '点进去给课填上分数' : gs ? gp.steps.length > 1 ? `到 ${f2(gp.target)} 还要涨 ${gp.steps.length} 门` : gs.only ? `到 ${f2(gp.target)}：${esc(gs.course.name)} 升到 ${esc(gs.letter)}` : `到 ${f2(gp.target)}：${esc(gs.course.name)} +${C.showNeed(gs.need)} 分` : gp && gp.reached ? `目标 ${f2(gp.target)} 达到了` : gp && !gp.can ? `目标 ${f2(gp.target)} · 最高 ${f2(gp.max)}` : `${S.settings.weighted ? '不加权' : '加权'} ${f2(C.gpa(S, !S.settings.weighted))}`}</span></button>
    <button class="tile" data-a="tab" data-t="body"><span class="lab"><span>训练</span><span>${w.workouts}${w.target ? '/' + w.target : ' 次'} ›</span></span><span class="dots">${dots.map((x, i) => `<span class="dot${x.done ? ' on' : ''}${x.today ? ' today' : ''}${x.plan && !x.done && x.past ? ' miss' : ''}"><i></i><span>${WD[i].slice(1)}</span></span>`).join('')}</span><span class="say">${v.workouts.length ? '今天练完了' : v.plan === '训练' ? '今天有训练' : v.plan ? `今天练${esc(v.plan)}` : '今天休息'}</span><span class="sub">饮食达标 ${w.dietFull} 天</span></button></div>`;
  // 健身
  h += `<section class="card"><div class="ch"><h2>健身</h2><button class="link" data-a="tab" data-t="body">本周 ${w.workouts}${w.target ? '/' + w.target : ' 次'} ›</button></div>`;
  if (v.workouts.length) h += v.workouts.map(x => `<div class="row"><span class="ck on"></span><button class="rb" data-a="sheet" data-s="workout" data-id="${x.id}"><b>练了${esc(x.type)}</b><span>${x.minutes ? x.minutes + ' 分钟' : '点一下补时长'}${x.note ? ' · ' + esc(x.note) : ''}</span></button></div>`).join('');
  else if (v.plan) h += `<div class="row"><button class="ck" data-a="workout-quick" aria-label="练完了"></button><button class="rb" data-a="workout-quick"><b>${v.plan === '训练' ? '今天有训练' : `今天练${esc(v.plan)}`}</b><span>${v.routine.length ? '下面的动作全点完，就算练完' : '练完点一下'}</span></button></div>`;
  else { const planned = WD.some((_, i) => C.planOf(S, i)), used = C.usesWorkout(S); h += `<div class="row rest"><div class="rb"><b>${planned ? '今天休息' : used ? '今天还没练' : '还没排训练日'}</b><span>${used ? '练了就记一次' : '排好以后，这里每天告诉你练什么'}</span></div>${used ? '<button class="btn sm" data-a="sheet" data-s="workout">记一次</button>' : '<button class="btn sm" data-a="sheet" data-s="plan">去排</button>'}</div>`; }
  if (v.routine.length) h += movesHtml(v.routine);
  h += `</section>`;
  // 饮食
  h += `<section class="card"><div class="ch"><h2>饮食</h2><button class="link" data-a="sheet" data-s="food">＋ 记一口</button></div>`;
  h += v.goals.length ? `<div class="goals">${v.goals.map(g => `<button class="goal${g.on ? ' on' : ''}" data-a="goal" data-n="${esc(g.name)}" aria-pressed="${g.on}">${esc(g.name)}</button>`).join('')}</div>` : empty('没有设饮食目标。', '<button class="btn sm" data-a="sheet" data-s="goals">去设</button>');
  h += mealsHtml(v.foods);
  if (v.foods.length) h += `<ul class="foods">${v.foods.map(f => `<li><span>${f.t}</span>${f.meal ? `<i class="tag">${esc(f.meal)}</i>` : ''}${esc(f.text)}<button data-a="del-food" data-id="${f.id}" aria-label="删掉：${esc(f.text)}">×</button></li>`).join('')}</ul>`;
  h += `</section>`;
  const qn = S.homework.filter(x => x.q).length; if (qn) h += `<button class="card line solo" data-a="tab" data-t="hw" data-h="done">${qn} 份学校说交了，按时还是迟交要你点一下<i>›</i></button>`;
  if (v.weightDue) h += `<button class="card line solo" data-a="sheet" data-s="weight">一周没称体重了，称一下<i>›</i></button>`;
  if (v.backupDue) h += `<button class="card line solo" data-a="sheet" data-s="backup">${S.settings.lastBackup ? '两周没备份了' : '还没备份过'}，花 10 秒存一份<i>›</i></button>`;
  if (v.nearFull) h += `<button class="card line solo" data-a="sheet" data-s="backup">记录快满了（${esc(v.nearFull)}）。满了以后最早的会被清掉，先备份<i>›</i></button>`;
  return h;
}

// 你点了交了、学校还显示没交的：单独提醒，两个按钮
function gapHtml() { return S.homework.filter(x => x.gap).map(x => { const c = course(x.courseId), u = gcUrl(x); return `<section class="card warn gap"><b>学校还显示没交</b><p>${esc(x.title)}${c ? ' · ' + esc(c.name) : ''}。你在这里点过“交了”，但 Classroom 里还没有。去确认一下，可能是传了文件没点提交。</p><div class="acts">${u ? `<a class="btn sm" href="${u}" target="_blank" rel="noopener noreferrer">打开 Classroom</a>` : ''}<button class="btn sm ghost" data-a="ack" data-id="${x.id}">确实交了</button><button class="btn sm ghost" data-a="unsubmit" data-id="${x.id}">改回没交</button></div></section>`; }).join(''); }
// 学校来的作业在 Classroom 里的地址（课和作业的编号都认得出才给）
function gcUrl(h) { const c = course(h.courseId), re = /^gc:([A-Za-z0-9_-]{6,40})$/, a = c && re.exec(c.ext), b = re.exec(h.ext || ''); return a && b ? `https://classroom.google.com/c/${a[1]}/a/${b[1]}/details` : ''; }
// 重量表单里每个输入框的名字：跟着动作的名字走（不按第几个），别的页面改了动作顺序也不会对错
const liftKey = n => 'l_' + encodeURIComponent(n).replace(/[^A-Za-z0-9_%-]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());
// 今日动作：点一下算做完。全点完，今天自动算练了一次
function movesHtml(list) { const t = today(), L = S.lifts[t] || {}; return `<div class="goals moves">${list.map(m => { const last = L[m.name] ? null : C.lastLift(S, m.name, t); return `<button class="goal${m.on ? ' on' : ''}" data-a="move" data-n="${esc(m.name)}" aria-pressed="${m.on}"><span>${esc(m.name)}${m.sets || L[m.name] || last ? `<small>${esc([m.sets, L[m.name] ? '今天 ' + L[m.name] : last ? '上次 ' + last.text : ''].filter(Boolean).join(' · '))}</small>` : ''}</span></button>`; }).join('')}</div>`; }
// 每一餐：今天吃了什么写在右边；下面是这一餐常吃的，点一下就记上
function mealsHtml(foods) {
  return C.MEALS.map(m => { const ate = foods.filter(f => f.meal === m).map(f => f.text), menu = S.settings.menu[m];
    return `<div class="meal"><h3>${m}<span>${ate.length ? esc(ate.join('、')) : '还没记'}</span></h3><div class="chipsrow">${menu.map(x => `<button class="${ate.includes(x) ? 'on' : ''}" data-a="eat" data-m="${m}" data-x="${esc(x)}" aria-pressed="${ate.includes(x)}">${esc(x)}</button>`).join('')}<button class="add" data-a="sheet" data-s="food" data-m="${m}">＋ 别的</button></div></div>`; }).join('');
}

// ---------- 作业 ----------
function vHw() {
  const n = now(), p = C.pending(S), done = C.doneList(S), r = C.dueStats(S, n, C.addDays(C.ds(n), -29));
  let h = strip() + `<header class="top"><div><h1>作业</h1><p class="lead">${r.n ? `近 30 天到期 ${r.n} 份：<span>按时 ${r.onTime}</span><span>迟交 ${r.late}</span><span${r.owed ? ' class="bad"' : ''}>还欠 ${r.owed}</span>` : '交一份，点一下圆圈'}</p></div><div class="topr"><button class="btn" data-a="sheet" data-s="hw">＋ 记作业</button></div></header>` + notices();
  if (S.homework.length > 5 || hwQ) h += `<input class="find" type="search" data-q autocomplete="off" enterkeyhint="search" aria-label="搜作业" placeholder="搜作业或课名" value="${esc(hwQ)}"><p class="hint keep c" id="nofind" hidden>没找到。换个词，或者到“${hwTab === 'todo' ? '交了' : '没交'}”那边看看。</p>`;
  h += `<div class="seg"><button class="${hwTab === 'todo' ? 'on' : ''}" data-a="hwtab" data-t="todo">没交 ${p.length}</button><button class="${hwTab === 'done' ? 'on' : ''}" data-a="hwtab" data-t="done">交了 ${done.length}</button></div>`;
  if (hwTab === 'todo') {
    if (!p.length) return h + `<section class="card">${empty('没有要交的作业。', '<button class="btn" data-a="sheet" data-s="hw">＋ 记作业</button>')}</section>`;
    const G = [['over', '过期了'], ['today', '今天'], ['tom', '明天'], ['week', '这几天'], ['later', '以后']];
    G.forEach(([k, name]) => { const list = p.filter(x => C.hwState(x, n) === k); if (list.length) h += `<section class="card"><div class="ch"><h2 class="${k === 'over' ? 'bad' : ''}">${name}</h2></div>${list.map(x => hwRow(x, n)).join('')}</section>`; });
    if (p.some(x => C.dueTs(x) >= n.getTime())) h += `<button class="card line solo" data-a="sheet" data-s="cal">到点让手机提醒：加到手机日历<i>›</i></button>`;
    return h;
  }
  if (!done.length) return h + `<section class="card">${empty('交了的作业会出现在这里。')}</section>`;
  const todoFirst = done.filter(x => x.q || x.gap), others = done.filter(x => !x.q && !x.gap);
  h += gapHtml() + `<section class="card">` + todoFirst.concat(others.slice(0, 400)).map((x, k) => {
    const c = course(x.courseId), it = C.itemOfHw(S, x.id), ex = x.kind === 'exam';
    return `<div class="row hw done${k >= todoFirst.length + 60 ? ' extra' : ''}" data-k="${esc((x.title + ' ' + (c ? c.name : '')).toLowerCase())}"><span class="ck on"></span><button class="rb" data-a="sheet" data-s="hw" data-id="${x.id}"><b>${ex ? '<i class="tag">考试</i>' : ''}${esc(x.title)}</b><span>${c ? esc(c.name) + ' · ' : ''}${x.q ? '学校说交了 · 迟没迟？' : fmtD(x.doneDay) + (ex ? '考完' : x.late ? ' <em class="bad">迟交</em>' : ' 按时交')}</span></button>${x.q ? `<button class="btn sm ghost" data-a="sure" data-id="${x.id}" data-l="0">按时</button><button class="btn sm ghost" data-a="sure" data-id="${x.id}" data-l="1">迟交</button>` : it ? `<span class="score">${f1(it.score)}/${f1(it.full)}</span>` : `<button class="btn sm" data-a="sheet" data-s="score" data-id="${x.id}">记分数</button>`}</div>`;
  }).join('') + `</section>`;
  if (others.length > 60) h += `<p class="hint c">平常只列最近 60 份。再往前的 340 份在上面搜得到；更早的在备份里。</p>`;
  return h;
}

// ---------- GPA ----------
const scaleName = T => T.scale === 'std' ? 'A、A-、B+ 带加减' : T.scale === 'simple' ? 'A、B、C 整档' : '自己定的算法';
function vGpa() {
  const g = C.gpa(S), T = S.settings, alt = C.gpa(S, !T.weighted), best = C.bestStep(S), log = gpaTrend(), lv = S.courses.some(c => c.level !== 'n'), gp = C.gpaPlan(S), road = gp && !gp.reached;
  let h = strip() + `<header class="top"><div><h1>GPA</h1></div><div class="topr"><button class="btn ghost" data-a="sheet" data-s="gpaset">怎么算</button><button class="btn" data-a="sheet" data-s="course">＋ 课</button></div></header>` + notices();
  if (!S.courses.length) return h + `<section class="card">${empty('加上你的课和现在的分数，就能看到 GPA，还能看到哪门课离升档最近。', '<button class="btn" data-a="sheet" data-s="course">＋ 加第一门课</button>')}</section>`;
  // 加权、不加权两个数并排；目标和走势跟着“怎么算”里选的那个（排前面、颜色深的）
  const one = (name, x, main) => `<div class="${main ? 'main' : 'alt'}"><span class="k">${name}</span><div class="num dmw">${dm(x == null ? '—' : f2(x), 'xl')}</div></div>`, duo = T.weighted ? one('加权', g, 1) + one('不加权', alt) : one('不加权', g, 1) + one('加权', alt);
  h += `<section class="card big"><div class="duo">${duo}</div>${g == null ? '<div class="sub">给课填上分数就能算</div>' : T.target != null ? `<div class="sub">${T.weighted ? '加权' : '不加权'}目标 ${f2(T.target)}，${gp.reached ? '达到了' : '还差 ' + f2(Math.max(T.target - g, 0.01))}</div>` : ''}${spark(log, 'tall')}${T.target == null && g != null ? '<button class="link" data-a="sheet" data-s="gpaset">定个目标，算算要涨哪几门 ›</button>' : ''}</section>`;
  // 定了目标还没到：列出要涨哪几门、各涨到哪条线。这时不再单独说“离升档最近”，免得两处说法打架
  if (road && gp.can) h += `<section class="card road"><div class="ch"><h2>到 ${f2(gp.target)} 要涨的</h2><button class="link" data-a="sheet" data-s="gpaset">改目标 ›</button></div>${gp.steps.map(x => { const todo = todoOf(x.course.id).length; return `<div class="row"><button class="rb" data-a="sheet" data-s="course" data-id="${x.course.id}"><b>${esc(x.course.name)}</b><span>${x.only ? `${esc(x.from)} → ${esc(x.letter)}` : `${C.showPct(x.pct)} → ${x.min}（${esc(x.from)} → ${esc(x.letter)}）`}${todo ? ` · ${todo} 项没完成` : ''}</span></button><span class="grade">${x.only ? `<b>${esc(x.letter)}</b><i>升到</i>` : `<b>+${C.showNeed(x.need)}</b><i>分</i>`}</span></div>`; }).join('')}<p class="hint">${gp.est ? `${gp.steps.length > 1 ? `这 ${gp.steps.length} 门都升到` : '这一门升到'}，GPA 预计到 ${f2(gp.g1)}。有的课学校只给等级，不知道离上一档差几分，这里是按两档分数线的差估的一种走法，不一定最省，也没考虑哪门更难涨。` : `${gp.steps.length > 1 ? `这 ${gp.steps.length} 门总评合计涨 ${gp.cost} 分` : '这一门涨到'}，GPA 预计到 ${f2(gp.g1)}。${gp.exact ? '这是合计涨分最少的走法' : '课太多，这是估的一种走法，不一定最省'}，没考虑哪门更难涨。`}${gp.skipped ? `还没分数的 ${gp.skipped} 门没算进去。` : ''}</p></section>`;
  else if (road) h += `<section class="card road"><div class="ch"><h2>到 ${f2(gp.target)} 够不着</h2><button class="link" data-a="sheet" data-s="gpaset">改目标 ›</button></div><div class="mini"><span>按现在的课和算法，最高能到</span><b>${f2(gp.max)}</b></div><p class="hint">${gp.skipped ? `还没分数的 ${gp.skipped} 门没算进去，填上以后再看。` : T.weighted ? '' : lv ? '你有荣誉或 AP 课：如果学校算加权，在“怎么算”里打开。' : ''}</p></section>`;
  if (best && !road) { const todo = todoOf(best.course.id); h += `<button class="card tip" data-a="sheet" data-s="course" data-id="${best.course.id}"><b>${best.only ? '升一档涨得最多' : '离升档最近'}：${esc(best.course.name)}</b><span>${best.only ? `升一档到 ${esc(best.letter)}` : `再涨 ${C.showNeed(best.need)} 分到 ${esc(best.letter)}`}，GPA ${C.showGain(best.gain)}</span>${todo.length ? `<span>这门还有 ${todo.length} 项没完成：${esc(todo.slice(0, 2).map(x => x.title).join('、'))}${todo.length > 2 ? ' 等' : ''}</span>` : ''}</button>`; }
  h += `<section class="card"><div class="ch"><h2>各科</h2></div>` + S.courses.map(c => {
    const pct = C.pctOf(S, c), b = pct == null ? null : C.band(S, pct), ns = C.nextStep(S, c), todo = todoOf(c.id).length, only = C.onlyLetter(S, c);
    return `<div class="row"><button class="rb" data-a="sheet" data-s="course" data-id="${c.id}"><b>${esc(c.name)}${c.level !== 'n' ? `<i class="tag r">${C.LEVELS[c.level][0]}</i>` : ''}</b><span>${pct == null ? C.letterMiss(S, c) ? `学校给的是 ${esc(c.sl)}，现在的算法里没有这一档` : '还没有分数，点进去填' : (C.letterMiss(S, c) ? `现在的算法里没有 ${esc(c.sl)}，先用你记的分数 · ` : '') + [ns && !only ? `离 ${esc(ns.letter)} 差 ${C.showNeed(ns.need)} 分` : '', todo ? `${todo} 项没完成` : ''].filter(Boolean).join(' · ')}</span></button>${only ? '' : spark(histOf(c))}${pct == null ? '' : `<span class="grade"><b>${esc(b.letter)}</b>${only ? '' : `<i>${C.showPct(pct)}</i>`}</span>`}</div>`;
  }).join('') + `</section><p class="hint">分数以学校系统为准。这里是帮你看差多少、先补哪门。</p><p class="hint">现在的算法：${scaleName(T)}。加权是 AP / IB 课 +1，荣誉课 +0.5。目标和走势按${T.weighted ? '加权' : '不加权'}的那个数算，在“怎么算”里改。</p><p class="hint">各科右边：等级和分数。只有等级的，是学校只给了等级。曲线是这门课分数的变化。</p>`;
  return h;
}

// ---------- 身体：健身、体重、饮食 ----------
function vBody() {
  const n = now(), t = C.ds(n), dots = C.weekDots(S, t), w = C.weekStats(S, C.weekStart(t), n), ws = S.weights, lastW = ws[ws.length - 1];
  let h = strip() + `<header class="top"><div><h1>身体</h1><p class="lead">本周练了 ${w.workouts} 次${w.target ? `，目标 ${w.target} 次` : ''}</p></div><div class="topr"><button class="btn" data-a="sheet" data-s="workout">＋ 练了</button></div></header>` + notices();
  h += `<section class="card"><div class="ch"><h2>这一周</h2><button class="link" data-a="sheet" data-s="plan">${w.target ? '改计划' : '定个目标'} ›</button></div><div class="dots">${dots.map((d, i) => `<div class="dot${d.done ? ' on' : ''}${d.today ? ' today' : ''}${d.plan && !d.done && d.past ? ' miss' : ''}"><span>${WD[i].slice(1)}</span><i>${d.done ? '✓' : ''}</i><em>${esc(d.plan) || '休'}</em></div>`).join('')}</div></section>`;
  const rt = S.settings.routine[C.dow(t)].map(m => ({ name: m.name, sets: m.sets, on: (S.moves[t] || []).includes(m.name) }));
  h += `<section class="card"><div class="ch"><h2>今日动作${rt.length ? `<small>${rt.filter(m => m.on).length}/${rt.length}</small>` : ''}</h2><button class="link" data-a="sheet" data-s="routine">${S.settings.routine.some(r => r.length) ? '改动作' : '填动作'} ›</button></div>${rt.length ? movesHtml(rt) + '<p class="hint">做完一个点一个。全点完，今天自动算练了一次。</p><button class="link" data-a="sheet" data-s="lift">记今天做了多少 ›</button>' : empty(S.settings.routine.some(r => r.length) ? '今天没排动作。' : '把每天要做的动作填进来，以后每天打开就是当天的安排。', S.settings.routine.some(r => r.length) ? '' : '<button class="btn sm" data-a="sheet" data-s="routine">填动作</button>')}</section>`;
  const rec = S.workouts.slice().sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : 0).slice(0, 8), woRow = x => `<div class="row"><button class="rb" data-a="sheet" data-s="workout" data-id="${x.id}"><b>${esc(x.type)}</b><span>${fmtD(x.date)} ${WD[C.dow(x.date)]}${x.minutes ? ' · ' + x.minutes + ' 分钟' : ''}${x.note ? ' · ' + esc(x.note) : ''}</span></button></div>`;
  h += `<section class="card"><div class="ch"><h2>最近训练</h2><span class="muted">共 ${S.workouts.length} 次</span></div>${rec.length ? rec.slice(0, 3).map(woRow).join('') + (rec.length > 3 ? `<details><summary>再看 ${rec.length - 3} 次</summary>${rec.slice(3).map(woRow).join('')}</details>` : '') : empty('还没有训练记录。')}</section>`;
  h += `<section class="card"><div class="ch"><h2>体重</h2><button class="link" data-a="sheet" data-s="weight">＋ 记体重</button></div>${lastW ? `<div class="wrow"><div class="num sm">${lastW.kg}<small> kg</small></div><div class="sub">${fmtD(lastW.date)}${ws.length > 1 ? ` · 比第一次 ${lastW.kg - ws[0].kg > 0 ? '+' : ''}${f1(lastW.kg - ws[0].kg)}` : ''}</div></div>${spark(ws.slice(-30).map(x => x.kg), 'b')}<details><summary>最近 ${Math.min(ws.length, 30)} 条</summary>${ws.slice().reverse().slice(0, 30).map(x => `<div class="mini"><span>${fmtD(x.date)}</span><b>${x.kg} kg</b><button data-a="del-weight" data-d="${x.date}" aria-label="删掉 ${fmtD(x.date)} 的体重">×</button></div>`).join('')}</details>` : empty('想看体重变化，就偶尔记一下。')}</section>`;
  const G = S.settings.goals;
  h += `<section class="card"><div class="ch"><h2>今天吃了什么</h2><button class="link" data-a="sheet" data-s="menu">改常吃的 ›</button></div>${mealsHtml((S.diet[t] || { foods: [] }).foods)}</section><section class="card"><div class="ch"><h2>饮食 · 最近 7 天</h2><button class="link" data-a="sheet" data-s="goals">改目标 ›</button></div>`;
  h += `<div class="grid7">` + [6, 5, 4, 3, 2, 1, 0].map(i => { const d = C.addDays(t, -i), x = S.diet[d], k = G.length ? C.dietCount(S, d, t) : x ? x.foods.length : 0, full = G.length && x && x.full; return `<button class="${full ? 'full' : k ? 'part' : ''}" data-a="sheet" data-s="day" data-id="${d}" aria-label="${fmtD(d)} 吃了什么"><span>${i ? WD[C.dow(d)].slice(1) : '今'}</span><b>${full ? '✓' : k || '·'}</b></button>`; }).join('') + `</div><p class="hint">${G.length ? '✓ 是当天目标全做到，数字是做到几项。' : '数字是那天记了几样吃的。'}点某一天，看那天具体吃了什么。</p>`;
  if (!G.length) h += empty('没有设饮食目标。', '<button class="btn sm" data-a="sheet" data-s="goals">去设</button>');
  return h + `</section>`;
}

// ---------- 进度：像软件更新记录一样，一周一版 ----------
function vLog() {
  const n = now(), rel = C.releases(S, n), t = C.totals(S, n), SY = { star: '★', win: '✎', add: '＋', up: '↑', fix: '！', note: '·' };
  let h = strip() + `<header class="top"><div><h1>进度</h1></div><div class="topr"><button class="btn ghost" data-a="sheet" data-s="settings">设置</button><button class="btn" data-a="sheet" data-s="win">＋ 写一条</button></div></header>` + notices();
  h += `<section class="card"><div class="cells">${cell(t.streak, '连续天数')}${cell(t.days, '有记录的天')}${cell(t.due ? Math.round(t.onTime / t.due * 100) + '%' : '—', '按时率')}${cell(t.workouts, '训练次数')}</div></section>`;
  { const w0 = C.weekStart(C.ds(n)), a = C.weekStats(S, w0, n), b = C.weekStats(S, C.addDays(w0, -7), n), row = (name, x, y, unit) => `<div class="mini cmp"><span>${name}</span><b>${x}${unit}${x > y ? ' ↑' : ''}</b><i>${y}${unit}</i></div>`;
    if (C.diffDays(C.ds(n), S.created) >= 7 && (a.due || b.due || a.workouts || b.workouts || a.dietFull || b.dietFull)) h += `<section class="card"><div class="ch"><h2>这周和上周比</h2></div><div class="mini cmp head"><span></span><b>这周</b><i>上周</i></div>${row('按时交', a.onTime, b.onTime, ' 份')}${row('训练', a.workouts, b.workouts, ' 次')}${row('训练时长', a.minutes, b.minutes, ' 分')}${row('饮食全达标', a.dietFull, b.dietFull, ' 天')}</section>`; }
  h += rel.slice(0, 60).map(r => `<section class="card rel${r.cur ? ' cur' : ''}"><div class="ch"><h2>${r.ver}<small>${fmtD(r.start)}–${fmtD(r.end)}</small></h2>${r.cur ? '<span class="badge now">进行中</span>' : r.clean ? '<span class="badge ok">稳定版</span>' : ''}</div>${r.title ? `<p class="rt">${esc(r.title)}</p>` : ''}${r.lines.length ? `<ul>${r.lines.map(l => `<li class="${l.kind}"><i>${SY[l.kind]}</i>${esc(l.text)}</li>`).join('')}</ul>` : `<p class="muted">${r.cur ? '这周的第一条，等你来写。' : '这一周没有记录。'}</p>`}</section>`).join('');
  return h + `<p class="hint c">＋ 做到的　↑ 进步　★ 里程碑　✎ 自己写的　！ 要补的<br>稳定版：这一周有做到的事，而且没有要补的。<br>按时率：已经到期的作业里按时交的占多少，还欠着的也算进去。</p>`;
}

// ---------- 弹出的表单 ----------
const field = (label, html) => `<label class="f"><span>${label}</span>${html}</label>`;
const SH = {
  quick: () => ['记一笔', `<div class="qgrid">${[['hw', '作业', '要交的'], ['exam', '考试', '哪天考'], ['workout', '练了', '记训练'], ['food', '吃了', '记一口'], ['score', '分数', '出分了'], ['weight', '体重', '称了']].map(([s, a, b]) => `<button data-a="sheet" data-s="${s}"><b>${a}</b><span>${b}</span></button>`).join('')}</div>`],
  exam: d => SH.hw(Object.assign({ kind: 'exam' }, d)),
  hw(d) {
    const h = d.id ? S.homework.find(x => x.id === d.id) : null, t = today(), keep = d.keep || {};
    if (d.id && !h) return null;
    const kind = h ? h.kind : d.kind || 'hw', cid = h ? h.courseId : keep.courseId || '', due = h ? h.due : keep.due || C.addDays(t, 1), ex = kind === 'exam', it = h ? C.itemOfHw(S, h.id) : null;
    const m = h ? h.mins : null, pr = h && ex ? h.prep : 3, ML = [[15, '15 分'], [30, '30 分'], [45, '45 分'], [60, '1 小时'], [90, '1.5 小时'], [120, '2 小时']], PL = [[0, '不用'], [1, '1 天'], [3, '3 天'], [5, '5 天'], [7, '7 天']];
    const m2 = m != null && !ML.some(x => x[0] === m) ? m : '', p2 = PL.some(x => x[0] === pr) ? '' : pr; // 不在快捷选项里的：写在“自己写”的框里
    const days = [0, 1, 2, 3, 4, 5, 6].map(i => { const v = C.addDays(t, i); return [v, i < 3 ? ['今天', '明天', '后天'][i] : WD[C.dow(v)]]; }), inQ = days.some(x => x[0] === due);
    let b = `<form data-f="hw"><input type="hidden" name="id" value="${h ? h.id : ''}">
      <div class="chips k">${chip('kind', 'hw', '作业', !ex)}${chip('kind', 'exam', '考试', ex)}</div>
      ${field('内容', `<input name="title" maxlength="60" required autocomplete="off" enterkeyhint="done" placeholder="比如：练习册 P12–15" value="${h ? esc(h.title) : ''}" ${h ? '' : 'autofocus'}>`)}
      <div class="f"><span>哪门课${it ? '（记过分数，分数会跟着换课）' : ''}</span><div class="chips row1">${S.courses.map(c => chip('course', c.id, c.name, c.id === cid)).join('')}${it ? '' : chip('course', '', '不选', !cid)}</div><input name="newCourse" maxlength="24" autocomplete="off" placeholder="或者写一门新课的名字"></div>
      <div class="f"><span id="duelab">${ex ? '哪天考' : '哪天交'}</span><div class="chips">${days.map(([v, l]) => chip('dueq', v, l, v === due)).join('')}</div><input type="date" name="due" value="${inQ ? '' : due}" aria-label="其他日期"></div>
      <div class="f"><span id="minlab">${ex ? '每天复习多久' : '大概要做多久'}</span><div class="chips">${ML.map(([v, l]) => chip('mins', String(v), l, m === v)).join('')}${chip('mins', '', '没想好', m == null)}</div></div>
      <div class="f" id="prepf"${ex ? '' : ' hidden'}><span>提前几天开始复习</span><div class="chips">${PL.map(([v, l]) => chip('prep', String(v), l, pr === v)).join('')}</div></div>
      <details${(h && (h.time || h.note)) || m2 !== '' || p2 !== '' ? ' open' : ''}><summary>几点、备注、别的时长（可不填）</summary>${field('几点（不填就是当天结束前）', `<input type="time" name="time" value="${h ? h.time : ''}">`)}${field('要多久，自己写（分钟，最多 600）', `<input type="number" inputmode="numeric" name="mins2" value="${m2}">`)}<label class="f" id="prep2f"${ex ? '' : ' hidden'}><span>提前几天复习，自己写（最多 14）</span><input type="number" inputmode="numeric" name="prep2" value="${p2}"></label>${field('备注', `<input name="note" maxlength="200" autocomplete="off" value="${h ? esc(h.note) : ''}">`)}</details>
      <div class="acts"><button class="btn big" value="save">保存</button>${h ? '' : '<button class="btn big ghost" value="more">保存，再记一份</button>'}</div></form>`;
    if (h) b += `<div class="acts sub">${gcUrl(h) ? `<a class="btn ghost" href="${gcUrl(h)}" target="_blank" rel="noopener noreferrer">在 Classroom 里打开</a>` : ''}${h.done ? `<button class="btn ghost" data-a="reopen" data-id="${h.id}">改回没交</button>` : ''}<button class="btn ghost bad" data-a="del-hw" data-id="${h.id}">删掉</button></div>`;
    return [h ? '改一下' : ex ? '记考试' : '记作业', b];
  },
  // 今晚做什么：按先后排好，每一件几点开始
  tonight() {
    const n = now(), tn = C.tonight(S, n), E = S.settings.endAt;
    const m0 = tn.miss[0], fin = C.when(tn.finish, n);
    let say = `最晚 ${C.when(tn.start, n)} 开始，${fin} 做完。`;
    if (tn.late) say = (m0 ? `<b class="bad">${esc(m0.h.title)} ${C.when(m0.due, n)} 截止，现在开始做也要晚 ${C.durText(m0.miss)}。${tn.miss.length > 1 ? `另外还有 ${tn.miss.length - 1} 件也赶不上。` : ''}</b>` : '') + (tn.overEnd ? `${n.getTime() > tn.end ? `已经过了 ${E}` : `${E} 前做不完`}。现在开始，要做到 ${fin}。` : `现在开始，${fin} 全部做完。`);
    let b = tn.items.length ? `<p class="p">一共约 ${C.durText(tn.total)}。${say}${tn.items.some(x => !x.rev && x.h.ext) ? '学校的作业先在 Classroom 里交了再点圆圈。' : ''}</p>${tn.items.map(x => `<div class="mini pl"><button class="ck" data-a="${x.rev ? 'rev' : 'done'}" data-set="1" data-id="${x.h.id}" aria-label="${x.rev ? '今天复习过了' : '交了'}：${esc(x.h.title)}"></button><i>${C.when(x.at, n)}</i><button class="t" data-a="sheet" data-s="hw" data-id="${x.h.id}">${x.rev ? '<i class="tag">复习</i>' : x.over ? '<i class="tag">过期</i>' : ''}${esc(x.h.title)}${x.due != null && (x.h.time || x.miss) ? `<small class="${x.miss ? 'bad' : ''}">${C.when(x.due, n)} 截止</small>` : ''}</button><b>${x.guess ? '约 ' : ''}${C.durText(x.mins)}</b></div>`).join('')}<p class="hint">做完一件点一下圆圈，后面的时间会重新排。${tn.guess ? `有 ${tn.guess} 件没填要多久，先按每件 ${C.GUESS} 分钟算，点名字进去可以填。` : ''}</p>` : '<p class="p">今晚没有一定要做的。</p>';
    b += `<form data-f="endat">${field('每天几点前做完', `<input type="time" name="endAt" required value="${E}">`)}<div class="acts"><button class="btn">保存</button></div></form>`;
    return ['今晚做什么', b];
  },
  // 加到手机日历
  cal() { const r = C.toIcs(S, now()); return ['加到手机日历', r.n ? `<p class="p">把还没到期的 ${r.n} 项作业和考试做成一个日历文件。下载后用日历打开，确认加进去了，再看一眼提醒在不在。</p><details><summary>几点提醒、要注意什么</summary><p class="hint">每一项前一晚 8 点提醒。写了钟点的，提前 2 小时再提醒；没写钟点的，当天早上 7 点再提醒。</p><p class="hint">文件在这台设备上生成，不传到网上。里面有课名、作业标题和备注；你的日历要是会同步到云端，这些也会跟着去。</p><p class="hint">作业改了日期、交了以后，日历里那条不会跟着变。重复导入可能出现重复的。</p></details><div class="acts"><button class="btn big" data-a="ics">生成日历文件</button></div>` : '<p class="p">现在没有还没到期的作业或考试。</p>']; },
  late(d) { const h = S.homework.find(x => x.id === d.id); return h ? ['是按时交的吗？', `<p class="p">“${esc(h.title)}”的截止时间已经过了。</p><div class="acts"><button class="btn big" data-a="late" data-id="${h.id}" data-v="0">按时交了，现在才点</button><button class="btn big ghost" data-a="late" data-id="${h.id}" data-v="1">迟交了</button></div>`] : null; },
  score(d) {
    const h = d.id ? S.homework.find(x => x.id === d.id) : null, cid = h ? h.courseId : d.cid || '', fixed = course(cid);
    if (d.id && (!h || C.itemOfHw(S, h.id))) return null;
    return ['记分数', `<form data-f="score"><input type="hidden" name="hwId" value="${h ? h.id : ''}">
      ${field('是什么', `<input name="name" maxlength="40" required autocomplete="off" value="${h ? esc(h.title) : ''}" placeholder="比如：第三章小测" ${h || fixed ? '' : 'autofocus'}>`)}
      ${fixed ? `<input type="hidden" name="course" value="${fixed.id}"><p class="p">记到“${esc(fixed.name)}”里。</p>` : `<div class="f"><span>哪门课</span><div class="chips">${S.courses.map((c, i) => chip('course', c.id, c.name, !i)).join('')}</div>${S.courses.length ? '' : '<input name="newCourse" maxlength="24" autocomplete="off" required placeholder="写课的名字">'}</div>`}
      <div class="two">${field('得分', `<input name="score" inputmode="decimal" required autocomplete="off" ${h ? 'autofocus' : ''}>`)}${field('满分', `<input name="full" inputmode="decimal" value="100" required autocomplete="off">`)}</div>
      <div class="acts"><button class="btn big">保存</button></div></form>`];
  },
  course(d) {
    const c = d.id ? course(d.id) : null; if (d.id && !c) return null;
    const auto = c ? C.coursePct(c, true) : null;
    const FNAME = field('课名', `<input name="name" maxlength="24" required autocomplete="off" value="${c ? esc(c.name) : ''}" ${c ? '' : 'autofocus'} placeholder="比如：数学">`), FCRED = field('学分', `<input name="credits" inputmode="decimal" value="${c ? c.credits : 1}" autocomplete="off">`), FGRADE = field('学校显示的总评', `<input name="grade" inputmode="decimal" autocomplete="off" value="${c && c.grade != null ? c.grade : ''}" placeholder="${c && C.onlyLetter(S, c) ? '学校：' + esc(c.sl) : c && c.sg != null ? '学校：' + C.showPct(c.sg) : auto != null ? '自动算：' + C.showPct(auto) : '比如 88'}">`), HINT = c && C.onlyLetter(S, c) ? `现在用的是从学校读到的等级 ${esc(c.sl)}（学校只给等级，不给百分数）。${auto != null ? `你自己记的分数算出来是 ${C.showPct(auto)}，只作参考。` : ''}上面填了百分数，就改用你填的。` : c && c.grade == null && c.sg != null ? `现在用的是从学校读到的总评 ${C.showPct(c.sg)}。${auto != null ? `你自己记的分数算出来是 ${C.showPct(auto)}，只作参考。` : ''}上面填了数，就改用你填的。` : c && c.grade != null && c.sl && C.onlyLetter(S, Object.assign({}, c, { grade: null })) ? `现在用的是你填的总评。清空的话，改用学校给的等级 ${esc(c.sl)}，自己记的分数只作参考。` : c && c.grade != null && c.sg != null ? `现在用的是你填的总评。清空的话，改用从学校读到的 ${C.showPct(c.sg)}。` : c && c.grade != null && c.items.length ? '现在用的是你填的总评，新记的分数不会改变它。想让它自动算，就把总评清空。' : '总评照学校系统填最准（百分制）。还没出分就先空着。不填的话，用下面记的分数算：得分加起来 ÷ 满分加起来。', FLEVEL = `<div class="f"><span>类型</span><div class="chips">${Object.keys(C.LEVELS).map(k => chip('level', k, C.LEVELS[k][0], (c ? c.level : 'n') === k)).join('')}</div></div>`;
    let b = `<form data-f="course"><input type="hidden" name="id" value="${c ? c.id : ''}">
      ${c ? `${FGRADE}<p class="hint">${HINT}</p><details${d.draft ? ' open' : ''}><summary>改课名、学分、类型</summary>${FNAME}${FCRED}${FLEVEL}</details>` : `${FNAME}<div class="two">${FCRED}${FGRADE}</div><p class="hint">${HINT}</p>${FLEVEL}`}
      <div class="acts"><button class="btn big">保存</button></div></form>`;
    if (c) {
      const todo = todoOf(c.id);
      if (todo.length) b += `<h3>这门还没完成的</h3>${todo.slice(0, 5).map(x => `<button class="mini" data-a="sheet" data-s="hw" data-id="${x.id}"><span>${x.kind === 'exam' ? '<i class="tag">考试</i>' : ''}${esc(x.title)}</span><b>${dueLabel(x, now())}</b><i>›</i></button>`).join('')}`;
      { const u = [50, 100].map(f => [f, C.upNeed(S, c, f)]).filter(x => x[1]); if (u.length) b += `<h3>想升到 ${esc(u[0][1].letter)}</h3>${u.map(([f, x]) => `<div class="mini"><span>下一次满分 ${f}</span><b>${x.can ? `至少 ${f1(x.need)} 分` : '一次够不着'}</b></div>`).join('')}<p class="hint top">按你记的分数算（得分加起来 ÷ 满分加起来）。学校要是分类别加权，会有出入。</p>`; }
      b += `<h3>记过的分数${auto != null ? `（合起来 ${C.showPct(auto)}）` : ''}</h3>${c.items.length ? c.items.slice().reverse().map(i => `<div class="mini"><span>${esc(i.name)}</span><b>${f1(i.score)}/${f1(i.full)}</b><button data-a="del-item" data-id="${i.id}" data-c="${c.id}" aria-label="删掉分数：${esc(i.name)}">×</button></div>`).join('') : '<p class="muted">还没有。</p>'}
      <div class="acts sub"><button class="btn ghost" data-a="sheet" data-s="score" data-cid="${c.id}">＋ 记一个分数</button><button class="btn ghost bad" data-a="del-course" data-id="${c.id}">删掉这门课</button></div>`;
    }
    return [c ? esc(c.name) : '加一门课', b];
  },
  gpaset() {
    const T = S.settings, text = (T.bands || C.bands(S)).map(r => r.join(' ')).join('\n'); // 以前自己定过的，换走再换回来还在
    return ['GPA 怎么算', `<form data-f="gpaset">
      <div class="f"><span>分数换绩点</span><div class="chips col">${chip('scale', 'std', 'A、A-、B+ 带加减（93 A，90 A-，87 B+ …）', T.scale === 'std')}${chip('scale', 'simple', 'A、B、C 整档（90 A，80 B，70 C，60 D）', T.scale === 'simple')}${chip('scale', 'custom', '自己定（学校不一样时用）', T.scale === 'custom')}</div></div>
      <div class="f" id="custom" ${T.scale === 'custom' ? '' : 'hidden'}><span>每行写：最低分 等级 绩点（最多 ${C.MAX.bands} 行）</span><textarea name="bands" rows="7" spellcheck="false">${esc(text)}</textarea></div>
      <label class="check"><input type="checkbox" name="weighted" ${T.weighted ? 'checked' : ''}><span>目标和走势按加权算（AP / IB +1，荣誉 +0.5）</span></label>
      ${field('目标 GPA（可不填）', `<input name="target" inputmode="decimal" autocomplete="off" value="${T.target != null ? T.target : ''}" placeholder="比如 3.7">`)}
      <p class="hint">换算法或加减课以后，GPA 会从新的数重新算起，不算进步也不算退步。</p>
      <div class="acts"><button class="btn big">保存</button></div></form>`];
  },
  workout(d) {
    const w = d.id ? S.workouts.find(x => x.id === d.id) : null, t = today(); if (d.id && !w) return null;
    const types = [...new Set([S.settings.plan[C.dow(t)], ...S.settings.plan, ...S.workouts.slice(-12).reverse().map(x => x.type), '力量', '跑步', '打球', '拉伸'].filter(Boolean))].slice(0, 8), cur = w ? w.type : types[0];
    if (w && !types.includes(cur)) types.unshift(cur);
    const picked = d.draft && d.draft.type; if (picked && !types.includes(picked)) types.unshift(picked); // 表单重画时，刚才选着的那个快捷项要是已经不在前八个里，也给它留个位置
    return [w ? '改训练' : '练了什么', `<form data-f="workout"><input type="hidden" name="id" value="${w ? w.id : ''}">
      <div class="f"><span>练的</span><div class="chips">${types.map(x => chip('type', x, x, x === cur)).join('')}</div><input name="type2" maxlength="12" autocomplete="off" placeholder="或者自己写"></div>
      <div class="f"><span>多久（可不填）</span><div class="chips">${[20, 30, 45, 60, 90].map(m => chip('minq', m, m + ' 分钟', w && w.minutes === m)).join('')}</div><input name="minutes" inputmode="numeric" autocomplete="off" placeholder="其他分钟数" value="${w && w.minutes && ![20, 30, 45, 60, 90].includes(w.minutes) ? w.minutes : ''}"></div>
      ${field('备注（可不填）', `<input name="note" maxlength="200" autocomplete="off" value="${w ? esc(w.note) : ''}" placeholder="比如：深蹲 60kg 5×5">`)}
      ${field('哪天', `<input type="date" name="date" value="${w ? w.date : t}" max="${t}">`)}
      <div class="acts"><button class="btn big">保存</button></div></form>${w ? `<div class="acts sub"><button class="btn ghost bad" data-a="del-workout" data-id="${w.id}">删掉</button></div>` : ''}`];
  },
  // 每天一行，点开选部位（可以选几个，存成“胸+肩”）；选项里没有的，在下面自己写
  plan: () => ['每周练几次', `<form data-f="plan"><p class="p">点开哪天，选那天练什么，可以选几个。不练就不选。排了几天，每周目标就是几次。</p>${WD.map((d, i) => `<details class="pday"><summary><span>${d}</span><b data-ps="${i}"></b><i>›</i></summary><div class="chipsrow">${PARTS.map(x => `<button type="button" data-a="ppick" data-i="${i}" data-v="${x}">${x}</button>`).join('')}<button type="button" class="add" data-a="ppick" data-i="${i}" data-v="">休息</button></div><label class="f"><span>${d}练什么（可以直接改，几样用 + 隔开，最多 12 个字）</span><input name="p${i}" maxlength="12" autocomplete="off" value="${esc(S.settings.plan[i])}" placeholder="比如：攀岩"></label></details>`).join('')}${field('不想排具体哪天？只写每周想练几次（空着就是不定目标）', `<input name="goal" inputmode="numeric" autocomplete="off" value="${S.settings.goalOn ? S.settings.workoutGoal : ''}" placeholder="比如 3">`)}<p class="hint">周中改了目标，这一周就按新的算。以前的周按当时的目标，不会变。</p><div class="acts"><button class="btn big">保存</button></div></form>`],
  weight() { const t = today(), l = S.weights[S.weights.length - 1]; return ['记体重', `<form data-f="weight">${field('体重（kg）', `<input name="kg" inputmode="decimal" required autofocus autocomplete="off" placeholder="${l ? '上次 ' + l.kg : '比如 62.5'}">`)}${field('哪天', `<input type="date" name="date" value="${t}" max="${t}">`)}<div class="acts"><button class="btn big">保存</button></div></form>`]; },
  food(data) { const hr = now().getHours(), m = C.MEALS.includes(data && data.m) ? data.m : hr < 10 ? '早餐' : hr < 15 ? '午餐' : hr < 21 ? '晚餐' : '加餐'; return ['吃了什么', `<form data-f="food"><div class="chips">${['早餐', '午餐', '晚餐', '加餐'].map(x => chip('meal', x, x, x === m)).join('')}</div>${field('内容', `<input name="text" maxlength="80" required autofocus autocomplete="off" enterkeyhint="done" placeholder="比如：鸡胸饭、一杯牛奶">`)}<div class="acts"><button class="btn big">保存</button></div></form>`]; },
  routine: () => ['每天练哪些动作', `<form data-f="routine"><p class="p">一行一个动作，名字后面空一格可以写组数，比如“深蹲 4组×8”。不练的那天空着。</p>${WD.map((d, i) => `<label class="f"><span>${d}${S.settings.plan[i] ? ' · ' + esc(S.settings.plan[i]) : ''}</span><textarea name="r${i}" rows="3" autocomplete="off" placeholder="空着就是没有安排">${esc(S.settings.routine[i].map(m => m.name + (m.sets ? ' ' + m.sets : '')).join('\n'))}</textarea></label>`).join('')}<div class="acts"><button class="btn big">保存</button></div></form>`],
  menu: () => ['每一餐常吃的', `<form data-f="menu"><p class="p">一行一样，每餐最多 12 样。填好以后，每天点一下就记上，不用再打字。</p>${C.MEALS.map((m, i) => `<label class="f"><span>${m}</span><textarea name="m${i}" rows="3" autocomplete="off">${esc(S.settings.menu[m].join('\n'))}</textarea></label>`).join('')}<div class="acts"><button class="btn big">保存</button></div></form>`],
  sync: () => { const w = syncWhen(), n = S.homework.filter(h => h.ext).length, k = syncKey(); return ['学校作业', `<p class="p">${w ? `上次读进来：${w}。从学校系统来的作业现在有 ${n} 份。` : '还没有读进来过。'}</p><p class="p">每天有一个助手替你看几遍 Google Classroom，把新布置的作业、截止时间、交没交写到这里。你在 Classroom 里交了，这里会自动算交了。自己手记的作业不受影响。</p><p class="p">${onLocal ? '这是在自己电脑上（或家里 Wi-Fi 里）打开的，直接读电脑上那份。' : k ? '这台设备上存着密钥。网上那份学校作业是加密的，只有带着密钥的设备解得开。' : '这台设备上还没有密钥，所以读不了学校作业。用电脑上那个带密钥的链接打开一次，或者把密钥贴进来。'}</p><form data-f="since">${field('从哪天起算（含当天）。更早到期的学校作业不收', `<input type="date" name="since" required value="${S.settings.since}">`)}<div class="acts"><button class="btn big">保存</button><button type="button" class="btn big ghost" data-a="sync-now">现在看一下有没有新的</button></div></form>${onLocal ? '' : `<div class="acts sub"><button class="btn ghost" data-a="sheet" data-s="key">${k ? '换密钥' : '贴密钥'}</button>${k ? '<button class="btn ghost bad" data-a="drop-key">删掉这台设备上的密钥</button>' : ''}</div>`}`]; },
  key: () => ['密钥', `<form data-f="key"><p class="p">把电脑上那串密钥（43 个字符）或者整个链接贴进来。密钥只存在这台设备上，不进记录，也不进备份。</p>${field('密钥或链接', `<input name="key" type="password" required autofocus autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="300">`)}<div class="acts"><button class="btn big">保存</button></div></form>`],
  day: d => { if (!C.isDate(d.id)) return null; const x = S.diet[d.id] || { foods: [], checks: {} }, on = Object.keys(x.checks).filter(k => x.checks[k] === true); return [`${fmtD(d.id)} ${WD[C.dow(d.id)]} 吃了什么`, C.MEALS.map(m => { const l = x.foods.filter(f => f.meal === m); return `<div class="meal"><h3>${m}<span>${l.length ? esc(l.map(f => f.text).join('、')) : '没记'}</span></h3></div>`; }).join('') + (x.foods.some(f => !C.MEALS.includes(f.meal)) ? `<div class="meal"><h3>别的<span>${esc(x.foods.filter(f => !C.MEALS.includes(f.meal)).map(f => f.text).join('、'))}</span></h3></div>` : '') + `<p class="hint keep top">${on.length ? '做到的目标：' + esc(on.join('、')) : '这天没有勾饮食目标。'}</p>`]; },
  lift: () => { const t = today(), rt = S.settings.routine[C.dow(t)], L = S.lifts[t] || {}; if (!rt.length) return null; return ['今天做了多少', `<form data-f="lift"><p class="p">想记就记，比如“60kg 8 8 6”。下次练到这个动作，会显示上次做了多少。</p>${rt.map(m => { const last = C.lastLift(S, m.name, t); return field(esc(m.name) + (m.sets ? ' · ' + esc(m.sets) : ''), `<input name="${liftKey(m.name)}" maxlength="20" autocomplete="off" value="${esc(L[m.name] || '')}" placeholder="${last ? '上次 ' + esc(last.text) : '空着就不记'}">`); }).join('')}<div class="acts"><button class="btn big">保存</button></div></form>`]; },
  goals: () => ['每天的饮食目标', `<form data-f="goals"><p class="p">一行一个，最多 8 个。每天在“今天”那页点一下就算做到。</p><textarea name="goals" rows="6" autocomplete="off">${esc(S.settings.goals.join('\n'))}</textarea><div class="acts"><button class="btn big">保存</button></div></form>`],
  win: () => ['写一条成果', `<form data-f="win"><p class="p">做到了什么值得记的？会写进这周的更新记录，也可能成为这一版的标题。</p>${field('内容', `<input name="text" maxlength="80" required autofocus autocomplete="off" enterkeyhint="done" placeholder="比如：数学测验第一次上 90">`)}<div class="acts"><button class="btn big">保存</button></div></form>${S.wins.length ? `<h3>写过的</h3>${S.wins.slice().reverse().slice(0, 20).map(w => `<div class="mini"><span>${esc(w.text)}</span><b>${fmtD(w.date)}</b><button data-a="del-win" data-id="${w.id}" aria-label="删掉：${esc(w.text)}">×</button></div>`).join('')}` : ''}`],
  settings: () => ['设置', `<button class="line" data-a="sheet" data-s="backup">备份和恢复<i>›</i></button><button class="line" data-a="sheet" data-s="gpaset">GPA 怎么算<i>›</i></button><button class="line" data-a="sheet" data-s="plan">每周练几次<i>›</i></button><button class="line" data-a="sheet" data-s="goals">每天的饮食目标<i>›</i></button>
    <p class="hint top">记录只存在这台设备的这个浏览器里，不会上传。换手机、清浏览器数据之前，先备份。</p>
    <p class="hint top">没网也能打开：${navigator.serviceWorker && navigator.serviceWorker.controller ? '可以' : '现在还不行（要用 https 的网址打开过一次才行）'}。<br>系统答应长期保留记录：${persisted === true ? '是' : persisted === false ? '没有，所以更要记得备份' : '不清楚，所以要记得备份'}。</p>`],
  backup() {
    const ks = keeps(), kept = ks.length || ks.failed || readRaw(KEY + '.bad') != null;
    return ['备份和恢复', `<p class="p">记录只在这台设备上，系统清理或换手机时会没有。存一份备份，就能找回来。${S.settings.lastBackup ? `上次备份：${fmtD(S.settings.lastBackup)}。` : ''}</p>
    <p class="p">备份里有你的全部记录，没有加密，存在自己的设备里。</p><div class="acts"><button class="btn big" data-a="export">存成文件</button><button class="btn big ghost" data-a="copy">复制成文字</button></div>
    <h3>从备份恢复</h3><p class="p">会用备份换掉现在的全部记录。换之前会先留一份现在的。</p><label class="btn ghost filebtn">选备份文件<input type="file" id="file" accept=".json,application/json,text/plain"></label>
    <form data-f="import"><textarea name="text" rows="3" placeholder="或者把备份文字贴在这里" autocomplete="off" spellcheck="false"></textarea><div class="acts"><button class="btn ghost">用贴的文字恢复</button></div></form>
    ${ks.length ? `<h3>清空或恢复之前留的</h3>${ks.map(x => `<div class="mini"><span>${esc(keepInfo(x))}</span><button class="btn sm ghost" data-a="restore-prev" data-k="${x.k}">找回</button><button class="btn sm ghost bad" data-a="del-keep" data-k="${x.k}">删掉</button></div>`).join('')}<p class="hint top">一般最多留两份。留着的这些，程序不会自己删，只有你能删。</p>` : ''}${ks.failed ? '<p class="hint keep top bad">有一份以前留的记录现在读不出来，过一会儿再来看。</p>' : ''}
    <div class="acts sub">${kept ? '<button class="btn ghost bad" data-a="forget">删掉留在这台设备上的全部旧记录</button>' : ''}<button class="btn ghost bad" data-a="wipe">清空全部记录</button></div>`];
  },
  saved: d => ['存好了吗？', `<p class="p">${d.how === 'copy' ? '备份文字已经复制了。要贴到备忘录或发给自己，才算存好。' : '备份文件已经交给手机了。确认一下它真的存到了“文件”或别的地方。'}</p><div class="acts"><button class="btn big" data-a="backup-ok">存好了</button><button class="btn big ghost" data-a="close">还没</button></div>`],
  confirm: d => [esc(d.title), `<p class="p">${esc(d.text)}</p><div class="acts"><button class="btn big ${d.danger ? 'danger' : ''}" data-a="yes">${esc(d.yes)}</button><button class="btn big ghost" data-a="close">不了</button></div>`],
};
// 表单打开时，它要改的那条记录（或那组设置）长什么样。保存前再比一次：别的页面动过，就先不存，让人看一眼
function baseOf(name, d) {
  const T = S.settings, one = (list, pick) => { if (!d.id) return ''; const x = list.find(y => y.id === d.id); return x ? JSON.stringify(pick ? pick(x) : x) : null; };
  if (name === 'hw' || name === 'exam') return one(S.homework);
  if (name === 'workout') return one(S.workouts);
  if (name === 'course') return one(S.courses, c => [c.name, c.credits, c.level, c.grade]);
  if (name === 'score') return d.id ? one(S.homework, h => [h.courseId, !!C.itemOfHw(S, h.id)]) : d.cid ? (course(d.cid) ? '' : null) : '';
  if (name === 'gpaset') return JSON.stringify([T.scale, T.bands, T.weighted, T.target]);
  if (name === 'goals') return JSON.stringify(T.goals);
  if (name === 'plan') return JSON.stringify([T.plan, T.workoutGoal, T.goalOn]);
  if (name === 'routine') return JSON.stringify(T.routine);
  if (name === 'lift') return JSON.stringify([T.routine[C.dow(today())], S.lifts[today()] || {}]);
  if (name === 'menu') return JSON.stringify(T.menu);
  if (name === 'sync') return T.since;
  if (name === 'tonight') return T.endAt;
  return '';
}
// 动过了：表单里你没碰的地方换成最新的，你改过的留着，然后让你看一眼再存。不会用表单里的旧内容悄悄盖掉别处刚改的
function stale() {
  syncFromStorage();
  if (baseOf(sheet.name, sheet.data) !== sheet.base) {
    const name = sheet.name, from = sheet.data.from, back = sheet.data.back; render(); openSheet(name, Object.assign({}, sheet.data, { draft: draftOf(), was: sheet.orig, clash: clashUnits() }), true);
    if (!sheet && from) openSheet('course', { id: from.id, draft: from.draft, was: from.was, clash: from.clash }, true);
    if (!sheet && back) openSheet('tonight', { draft: back.draft, was: back.was, clash: back.clash }, true); // 是从今晚那张表点进来的：回到那张表 // 这条没了，但它是从课里点进来的：回到那门课，课里写了一半的还在
    toast(sheet && sheet.name === name ? (sheet.clash.length ? '这条刚在别的页面改过。有一处你和那边改得不一样，上面选一下再保存' : '这条刚在别的页面改过。你没动的地方已经换成最新的，你改的还在。看一眼，再点保存') : '这条在别的页面已经删掉或处理过了，这里不用再存'); return true;
  }
  if (sheet.clash.length) { toast('上面有一处要你选：用你写的，还是用别的页面刚改的'); $('#sheet .pb').scrollTop = 0; return true; }
  return false;
}
// 一组一组看表单：成对的控件算一组，别的每个字段自己一组
function unitsOf(d) { const seen = new Set(), out = []; PAIRS.forEach(p => { const u = p.filter(k => k in d); if (u.length) { out.push(u); u.forEach(k => seen.add(k)); } }); Object.keys(d).forEach(k => { if (!seen.has(k)) out.push([k]); }); return out; }
// 这一组现在在表单上显示成什么（给人看的）
function shown(u) { for (const k of u) { const els = [...document.querySelectorAll(`#sheet form [name="${k}"]`)]; for (const e of els) { if (e.type === 'radio') { if (e.checked) return e.nextElementSibling.textContent; } else if (e.type === 'checkbox') return e.checked ? '开' : '关'; else if (e.value) return e.value; } } return '空着'; }
function labelOf(u) { const e = document.querySelector(`#sheet form [name="${u[0]}"]`), f = e && e.closest('.f'), c = e && e.closest('.check'); return f ? f.querySelector('span').textContent.replace(/（.*$/, '') : c ? c.innerText.replace(/（.*$/, '') : ({ kind: '作业还是考试', meal: '哪一餐' })[u[0]] || '这一项'; }
const clashUnits = () => sheet && sheet.clash ? sheet.clash.map(c => Object.keys(c.theirs)) : [];
// 还没选的时候又改了那个输入框：提示里“你这里写的是”跟着变；改得和那边一样了，就不用选了
function refreshClash() { if (!sheet || !sheet.clash || !sheet.clash.length) return; const d = draftOf() || {}; sheet.clash = sheet.clash.filter(c => Object.keys(c.theirs).some(k => d[k] !== c.theirs[k])); const n = document.querySelectorAll('#sheet .clash').length; sheet.clash.forEach(c => { c.mineShown = shown(Object.keys(c.theirs)); });
  if (n !== sheet.clash.length) return drawClash(true); document.querySelectorAll('#sheet .clash b.mine').forEach((e, i) => { e.textContent = sheet.clash[i].mineShown; }); } // 条数没变就只改字，不重画：正要去点那两个按钮的时候，按钮不能被换掉
function drawClash(stay) { const pb = $('#sheet .pb'); if (!pb) return; pb.querySelectorAll('.clash').forEach(e => e.remove()); if (!sheet.clash.length) return; pb.insertAdjacentHTML('afterbegin', sheet.clash.map((c, i) => `<div class="clash"><p>“${esc(c.label)}”刚在别的页面改成了 <b>${esc(c.theirsShown)}</b>，你这里写的是 <b class="mine">${esc(c.mineShown)}</b>。用哪个？</p><div class="acts"><button class="btn sm" data-a="clash" data-i="${i}" data-w="mine">用我写的</button><button class="btn sm ghost" data-a="clash" data-i="${i}" data-w="theirs">用那边的</button></div></div>`).join('')); if (!stay) pb.scrollTop = 0; }
// 表单里已经填的东西：重画表单、跳去别的表单再回来时带着，不让人重打
function draftOf() { const f = $('#sheet form'); if (!f) return null; const d = {}; f.querySelectorAll('[name]').forEach(e => { if (e.type === 'hidden' || e.type === 'file') return; if (e.type === 'radio') { if (!(e.name in d)) d[e.name] = ''; if (e.checked) d[e.name] = e.value; } else if (e.type === 'checkbox') d[e.name] = e.checked; else d[e.name] = e.value; }); return d; }
// 把“我写的”合到“最新的”上：我动过的字段用我的，没动过的用最新的。was 是表单刚打开时的样子，用来看我动过哪些。
// 成对的控件（快捷选项和自己写的框）当成一个值：动了其中一个，两个都用我的
const PAIRS = [['due', 'dueq'], ['minutes', 'minq'], ['type', 'type2'], ['course', 'newCourse'], ['mins', 'mins2'], ['prep', 'prep2']];
function merge(mine, was, fresh) {
  const m = Object.assign({}, fresh), moved = k => k in mine && mine[k] !== was[k];
  Object.keys(fresh).forEach(k => { if (moved(k)) m[k] = mine[k]; });
  PAIRS.forEach(([a, b]) => { if (moved(a) || moved(b)) [a, b].forEach(k => { if (k in fresh && k in mine) m[k] = mine[k]; }); });
  return m;
}
function applyDraft(d) { const f = $('#sheet form'); if (!f || !d) return; f.querySelectorAll('[name]').forEach(e => { if (!(e.name in d) || e.type === 'hidden' || e.type === 'file') return; if (e.type === 'radio') e.checked = e.value === d[e.name]; else if (e.type === 'checkbox') e.checked = d[e.name]; else e.value = d[e.name]; }); const c = $('#custom'); if (c && d.scale) c.hidden = d.scale !== 'custom'; kindUi(); planUi(); }
// 作业表单里跟着“作业 / 考试”变的字和选项。点切换、带着草稿重画，都走这里
const PARTS = ['胸', '背', '腿', '肩', '手臂', '核心', '全身', '跑步', '打球', '游泳'], partsOf = v => String(v || '').split('+').map(x => x.trim()).filter(Boolean);
// “每周练几次”那张表：每天那一行写着选了什么，选中的部位按钮涂黑。都照输入框里的字来，输入框才是要存的
function planUi() { const f = $('#sheet form[data-f="plan"]'); if (!f) return; WD.forEach((_, i) => { const v = f.elements['p' + i].value.trim(), ps = partsOf(v), b = f.querySelector(`[data-ps="${i}"]`); const mv = !v && S.settings.routine[i].length > 0; b.textContent = v || (mv ? '已排动作' : '休息'); b.className = v || mv ? '' : 'off'; /* 没选部位但排了动作：这天还是训练日，不能写成休息 */ f.querySelectorAll(`[data-a="ppick"][data-i="${i}"]`).forEach(x => { const on = x.dataset.v ? ps.includes(x.dataset.v) : !v && !mv; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); }); }); }
function kindUi() { const f = $('#sheet form[data-f="hw"]'); if (!f) return; const ex = f.elements.kind.value === 'exam'; $('#duelab').textContent = ex ? '哪天考' : '哪天交'; $('#minlab').textContent = ex ? '每天复习多久' : '大概要做多久'; $('#prepf').hidden = !ex; $('#prep2f').hidden = !ex; if (!f.elements.id.value) $('#sheet .ph h2').textContent = ex ? '记考试' : '记作业'; }
function openSheet(name, data = {}, keepToast) {
  const r = SH[name] && SH[name](data); if (!r) return closeSheet();
  sheet = { name, data: Object.assign({}, data, { draft: null, was: null, clash: null }), base: baseOf(name, data), clash: [] }; const el = $('#sheet'); if (!keepToast) { clearTimeout(toastT); $('#toast').className = ''; undoTok = null; } // 上一条提示收掉，免得挡住表单的按钮
  el.innerHTML = `<div class="back" data-a="close"></div><div class="panel" role="dialog" aria-modal="true" aria-label="${r[0]}"><div class="ph"><h2>${r[0]}</h2><button class="x" data-a="close" aria-label="关掉">×</button></div><div class="pb">${r[1]}</div></div>`;
  fold(el.querySelector('.pb'), 's:' + name); el.hidden = false; document.body.classList.add('lock'); sheet.orig = draftOf(); planUi();
  if (data.draft && sheet.orig) { // 带着写了一半的东西回来：合到最新的上面，不是原样盖回去。同一处我和别的页面改得不一样：记下来，让人选
    const mine = data.draft, was = data.was || {}, fresh = sheet.orig, carry = (data.clash || []).map(u => u.join()), units = unitsOf(fresh), theirs = units.map(shown); applyDraft(merge(mine, was, fresh));
    units.forEach((u, i) => { // 两边都动了、而且不一样：要选。上一回就该选、还没选的（carry），只要现在还不一样，也照旧要选
      const differ = u.some(k => k in mine && mine[k] !== fresh[k]), both = u.some(k => k in mine && k in was && mine[k] !== was[k]) && u.some(k => k in was && fresh[k] !== was[k]);
      if (differ && (both || carry.includes(u.join()))) { const t = {}; u.forEach(k => { t[k] = fresh[k]; }); sheet.clash.push({ label: labelOf(u), theirs: t, theirsShown: theirs[i], mineShown: shown(u) }); }
    });
    drawClash();
  }
  if (keepToast) return; const f = el.querySelector('[autofocus]'); if (f) f.focus(); else el.querySelector('.x').focus({ preventScroll: true });
}
function closeSheet() { sheet = null; pendingFn = null; $('#sheet').hidden = true; $('#sheet').innerHTML = ''; document.body.classList.remove('lock'); }
function redraw() { if (!sheet) return; const pb = $('#sheet .pb'), top = pb ? pb.scrollTop : 0; openSheet(sheet.name, Object.assign({}, sheet.data, { draft: draftOf(), was: sheet.orig, clash: clashUnits() }), true); if ($('#sheet .pb')) $('#sheet .pb').scrollTop = top; }
// 从课里点进去的表单（记分数、改作业）用完了：回到那门课，课的表单里写了一半的东西合到最新的上面
function leave(keepToast) { const b = sheet && sheet.data.from, k = sheet && sheet.data.back; if (k) return openSheet('tonight', { draft: k.draft, was: k.was, clash: k.clash }, keepToast); if (!b) return closeSheet(); openSheet('course', { id: b.id, draft: b.draft, was: b.was, clash: b.clash }, keepToast); if (sheet && sheet.clash.length) toast('这门课刚在别的页面改过，有一处和你写的不一样，上面选一下'); }
function confirmDo(title, text, yes, fn, danger = true) { openSheet('confirm', { title, text, yes, danger }); pendingFn = fn; }

// ---------- 画面 ----------
let enterT = 0;
// 搜作业：不重画（重画会打断拼音输入），只把不相干的行藏起来；一组里全藏了，这一组也藏
function applyQ() {
  const q = hwQ.trim().toLowerCase(), rows = [...document.querySelectorAll('#app .row.hw[data-k]')]; if (tab !== 'hw') return; let n = 0;
  rows.forEach(r => { const hide = q ? !r.dataset.k.includes(q) : r.classList.contains('extra'); r.hidden = hide; if (!hide) n++; });
  document.querySelectorAll('#app section.card').forEach(c => { const rs = c.querySelectorAll('.row.hw[data-k]'); if (rs.length) c.hidden = ![...rs].some(r => !r.hidden); });
  const nf = $('#nofind'); if (nf) nf.hidden = !(q && rows.length && !n);
}
function enter() { const a = $('#app'); a.classList.remove('enter'); void a.offsetWidth; a.classList.add('enter'); clearTimeout(enterT); enterT = setTimeout(() => a.classList.remove('enter'), 700); }
// 说明性的小字不散在页面上：每页、每张表单各收成最底下一个“说明”，点开才看。要紧的（带 keep）留在原地
const foldOpen = new Set();
function fold(root, key) { const ps = [...root.querySelectorAll('p.hint:not(.keep)')].filter(p => !p.closest('details')); /* 本来就收在某个折叠里的不搬 */ if (!ps.length) return; const d = document.createElement('details'); d.className = 'more'; d.dataset.k = key; d.open = foldOpen.has(key); d.innerHTML = '<summary>说明</summary>'; ps.forEach(p => { p.className = 'hint'; d.appendChild(p); }); root.appendChild(d); }
document.addEventListener('toggle', e => { const d = e.target; if (d.classList && d.classList.contains('more')) foldOpen[d.open ? 'add' : 'delete'](d.dataset.k); }, true);
function render() {
  lastTick = C.tick(S, now()); $('#app').classList.remove('enter'); // 重画（勾一下、倒计时变了）不放进场动效；只有换页会在这之后再加上
  $('#app').innerHTML = ({ today: vToday, hw: vHw, gpa: vGpa, body: vBody, log: vLog })[tab](); fold($('#app'), 'p:' + tab);
  const tb = TABS.map(([k, l, p]) => `<button class="${k === tab ? 'on' : ''}" data-a="tab" data-t="${k}" ${k === tab ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${p}"/></svg><span>${l}</span></button>`);
  tb.splice(2, 0, '<button id="add" data-a="quick" aria-label="记一笔"><i>＋</i></button>'); $('#tabs').innerHTML = tb.join(''); applyQ();
}

// ---------- 点按钮 ----------
// 在“今晚做什么”那张表里点完一件：表还开着，剩下的重新排
const planAgain = () => { if (sheet && sheet.name === 'tonight') redraw(); };
// 从今晚那张表点出去（改作业、问是不是按时交的）：记下表里还没保存的东西，回来时带着
const planBack = () => sheet && sheet.name === 'tonight' ? { draft: draftOf(), was: sheet.orig, clash: clashUnits() } : null;
const A = {
  tab(d) { if (tab !== d.t) hwQ = ''; if (d.h) hwTab = d.h; if (tab !== d.t || d.h) { tab = d.t; render(); scrollTo(0, 0); enter(); } },
  hwtab(d) { hwTab = d.t; render(); },
  quick() { openSheet('quick'); },
  // 从“课”里点去记分数：把课那张表单里已经填的带着，回来时还在
  sheet(d) { const from = sheet && sheet.name === 'course' && sheet.data.id && (d.s === 'score' || d.s === 'hw') ? { id: sheet.data.id, draft: draftOf(), was: sheet.orig, clash: clashUnits() } : null; openSheet(d.s, { id: d.id, cid: d.cid, m: d.m, from, back: planBack() || (sheet && sheet.data.back) || null }); },
  close() { leave(false); },
  undo() {
    const t = undoTok; undoTok = null; clearTimeout(toastT); $('#toast').className = ''; if (!t) return;
    if (readRaw() !== t.after) { syncFromStorage(); render(); return toast('后来又改过别的，这一步撤销不了了'); }
    replaceAll(revive(t.before), '撤销了', false); planAgain();
  },
  yes() { const f = pendingFn; closeSheet(); if (f) f(); },
  reload() { location.reload(); },
  ppick(d) { const f = $('#sheet form[data-f="plan"]'), inp = f && f.elements['p' + d.i]; if (!inp) return; let ps = partsOf(inp.value); if (!d.v) { ps = []; if (S.settings.routine[d.i].length) toast('这天排了动作，还是算训练日。真不练的话，到“改动作”里把这天清掉'); } else if (ps.includes(d.v)) ps = ps.filter(x => x !== d.v); else ps.push(d.v); const v = ps.join('+'); if (v.length > 12) return toast('一天最多 12 个字，先去掉一个再选'); inp.value = v; inp.dispatchEvent(new Event('input', { bubbles: true })); },
  weekok(d) { mutate(() => C.setWeekSeen(S, d.w)); },
  'hide-start'() { mutate(() => { S.settings.hideStart = true; }); },
  'hide-note'() { syncFromStorage(); if (!holdSave) loadNote = ''; render(); }, // “知道了”只收起提醒，解除不了保护
  'drop-bad'(d) { syncFromStorage(); if (String(badGen) !== d.g) { render(); return toast('读不出的记录又变了，再看一下上面的提醒'); } holdSave = false; loadNote = ''; render(); }, // “不要了”：只对按钮上写着的那一份有效
  'copy-bad'() { const text = badRaw || readRaw(KEY + '.bad'), gen = badGen; if (!text) return toast('没有可以复制的，读不出的那份已经不在了'); copyText(text, () => { syncFromStorage(); if (badGen !== gen) { render(); return toast('读不出的记录又变了，请重新复制现在这份'); } holdSave = false; render(); toast('复制好了。贴到备忘录里留着，可以找人帮你修'); }); }, // 复制是要等一下才完成的：完成时要还是同一份，才解除
  done(d) {
    const h = S.homework.find(x => x.id === d.id), t = Date.now(); if (!h || h.done || t - lastDone < 300) return; // 连点两下时列表会挪位置，第二下不算，免得误交下一份
    if (h.kind !== 'exam' && now().getTime() > C.dueTs(h)) return openSheet('late', { id: h.id, back: planBack() });
    lastDone = t; if (mutate(() => C.completeHw(S, h.id, now()), h.kind === 'exam' ? '考完了，辛苦' : '按时交了 ✓')) planAgain();
  },
  late(d) { if (mutate(() => C.completeHw(S, d.id, now(), d.v === '1'), d.v === '1' ? '已记为迟交' : '按时交了 ✓')) leave(true); },
  reopen(d) { if (mutate(() => C.reopenHw(S, d.id), '改回没交')) leave(true); },
  'del-hw'(d) { if (mutate(() => C.delHw(S, d.id), '删掉了')) leave(true); },
  'del-course'(d) { const c = course(d.id), keep = { id: d.id, draft: draftOf(), was: sheet && sheet.orig, clash: clashUnits() }; if (c) confirmDo('删掉这门课？', `“${c.name}”和里面记的 ${c.items.length} 个分数都会删掉。作业会留着。`, '删掉', () => { if (!mutate(() => C.delCourse(S, d.id), '删掉了')) openSheet('course', keep, true); }); }, // 没删成就回到这门课的表单
  'del-item'(d) { if (mutate(() => C.delItem(S, d.c, d.id), '删掉了')) redraw(); },
  'del-workout'(d) { if (mutate(() => C.delWorkout(S, d.id), '删掉了')) closeSheet(); },
  'del-weight'(d) { mutate(() => C.delWeight(S, d.d), '删掉了'); },
  'del-food'(d) { mutate(() => C.delFood(S, today(), d.id), '删掉了'); },
  'del-win'(d) { if (mutate(() => C.delWin(S, d.id), '删掉了')) redraw(); },
  goal(d) { mutate(() => C.toggleGoal(S, today(), d.n)); },
  ack(d) { mutate(() => C.ackHw(S, d.id), '好，这份不再提醒'); },
  unsubmit(d) { mutate(() => C.reopenHw(S, d.id), '改回没交了'); },
  sure(d) { mutate(() => C.confirmHw(S, d.id, d.l === '1'), d.l === '1' ? '记成迟交' : '记成按时交'); },
  // 按钮上写着想“记上”还是“取消”（want）。点之前先拿最新的：别的页面已经做过同一件事，这边就只重画，不会把人家刚记的又翻回去
  rev(d) { if (syncFromStorage()) render(); const h = S.homework.find(x => x.id === d.id), want = !!d.set || d.want === '1', on = h && C.reviewed(h, today()); if (h && (d.set || d.want != null) && on === want) { render(); return planAgain(); } if (h && mutate(() => C.markReview(S, d.id, today()), on ? `${h.title}：改回今天没复习` : `${h.title}：今天复习过了 ✓`)) planAgain(); },
  ics() {
    const r = C.toIcs(S, now()); if (!r.n) return toast('没有要加的');
    try { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([r.text], { type: 'text/calendar;charset=utf-8' })); a.download = `日更作业-${today()}.ics`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); closeSheet(); toast(`日历文件好了（${r.n} 项）。用日历打开，确认加进去了`); } catch (e) { toast('这个浏览器存不了文件'); }
  },
  move(d) { const t = today(), had = S.workouts.some(w => w.date === t); if (mutate(() => C.toggleMove(S, t, d.n)) && !had && S.workouts.some(w => w.date === t)) toast('今天的动作全做完了 ✓'); },
  eat(d) { const t = today(), x = (S.diet[t] || { foods: [] }).foods.find(f => f.meal === d.m && f.text === d.x); mutate(() => x ? C.delFood(S, t, x.id) : C.addFood(S, t, { text: d.x, meal: d.m }, now()), '', { fail: '今天已经记满 40 条了' }); },
  'sync-now'() { pullSync(true); },
  'drop-key'() { confirmDo('删掉这台设备上的密钥？', '删掉以后这台设备读不到新的学校作业，已经读进来的都还在。要再读，重新打开那个带密钥的链接。', '删掉', () => { try { localStorage.removeItem(KEYK); } catch (e) { } closeSheet(); toast(readRaw(KEYK) == null ? '密钥删掉了' : '没删掉，再试一次'); }); },
  'workout-quick'() { const t = today(), p = C.planOf(S, C.dow(t)); if (!p || S.workouts.some(w => w.date === t)) return; mutate(() => C.addWorkout(S, { type: p }, t), `练完${p} ✓`); },
  export() {
    const text = backupText(), name = `日更备份-${today()}.json`, ask = () => openSheet('saved', { how: 'file' });
    try {
      const file = new File([text], name, { type: 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [file] }) && /iPhone|iPad|Android/i.test(navigator.userAgent)) return navigator.share({ files: [file] }).then(ask, () => toast('没有存。可以再试一次，或者用“复制成文字”'));
    } catch (e) { }
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); ask();
  },
  copy() { copyText(backupText(), () => openSheet('saved', { how: 'copy' })); },
  'backup-ok'() { closeSheet(); mutate(() => { S.settings.lastBackup = today(); }, '好，记下今天备份过了', { undo: false }); },
  wipe() { confirmDo('清空全部记录？', '作业、分数、训练、饮食、体重都会清掉。清之前会在这台设备上留一份，可以在“备份和恢复”最下面找回或删掉。', '全部清空', () => doSwap(C.blank(now()), '清空了', '清空')); },
  'restore-prev'(d) { const x = keeps().find(y => y.k === d.k); if (x) restore(x.raw); },
  clash(d) { const c = sheet && sheet.clash[+d.i]; if (!c) return; if (d.w === 'theirs') applyDraft(c.theirs); sheet.clash.splice(+d.i, 1); drawClash(true); }, // “用我写的”：就是表单里现在写着的（提示里显示的也是它）
  // 删留底：确认框打开时看到的是哪几份，真删的时候得还是那几份；中间变了就不删，让人重新看
  forget() { if (keeps().failed) return toast('有一份以前留的记录现在读不出来，先不删。过一会儿再试'); const snap = () => JSON.stringify(SLOTS.concat(OLD_SLOTS, ['.bad']).map(k => readRaw(KEY + k))), seen = snap(), n = keeps().length, bad = readRaw(KEY + '.bad') != null; confirmDo('删掉留在这台设备上的旧记录？', `会删掉清空或恢复之前留的 ${n} 份${bad ? '，还有读不出来时另存的那份' : ''}。删了就找不回来了。现在的记录不受影响。`, '全部删掉', () => { if (keeps().failed) return toast('有一份以前留的记录现在读不出来，先不删。过一会儿再试'); if (snap() !== seen) return toast('留着的记录刚刚变了，重新看一下再删'); SLOTS.concat(OLD_SLOTS).forEach(drop); drop('.bad'); toast(!keeps().length && readRaw(KEY + '.bad') == null ? '删掉了' : '没删掉，再试一次'); }); }, // 页面顶上要是还提醒着“读不出的那份”，它在内存里那份不动，照样能复制
  'del-keep'(d) { const x = keeps().find(y => y.k === d.k); if (!x) return; confirmDo('删掉这一份？', `${keepInfo(x)}。删了就找不回来了。现在的记录不受影响。`, '删掉这一份', () => { if (readRaw(KEY + x.k) !== x.all) { openSheet('backup'); return toast('留着的记录刚刚变了，重新看一下再删'); } drop(x.k); openSheet('backup'); toast(readRaw(KEY + x.k) == null ? '删掉了' : '没删掉，再试一次'); }); },
};
function copyText(text, ok) {
  const old = () => { const t = document.createElement('textarea'); t.value = text; document.body.appendChild(t); t.select(); let r = false; try { r = document.execCommand('copy'); } catch (e) { } t.remove(); r ? ok() : toast('复制不了，改用“存成文件”'); };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(ok, old); else old();
}
// 留着的一份是什么时候留的、里面有多少。只说不是 0 的，最多三样，免得一份全是训练和饮食的被看成“空的”删掉
function keepInfo(x) {
  let what;
  try { const o = JSON.parse(x.raw), n = a => Array.isArray(a) ? a.length : 0, parts = [[n(o.homework), '份作业'], [n(o.courses), '门课'], [n(o.workouts), '次训练'], [Object.keys(o.diet && typeof o.diet === 'object' ? o.diet : {}).length, '天饮食'], [n(o.weights), '次体重'], [n(o.wins), '条成果'], [n(o.gpaLog), '条 GPA 记录'], [n(o.targets), '条训练目标记录']].filter(p => p[0] > 0).slice(0, 3); what = parts.length ? parts.map(p => p[0] + ' ' + p[1]).join('、') : '没有记录，只有设置'; } catch (e) { what = '看不出里面有什么'; }
  if (!x.t) return `更早留的：${what}`; const d = new Date(x.t); return `${d.getMonth() + 1}月${d.getDate()}日 ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')} 留的：${what}`;
}
const backupText = () => JSON.stringify({ app: '日更', exported: new Date().toISOString(), data: S });
function restore(text) {
  let o; try { o = JSON.parse(text); } catch (e) { return toast('看不懂这份备份，可能没复制全'); }
  const d = o && typeof o === 'object' && o.app === '日更' ? o.data : o;
  if (!C.looksValid(d)) return toast('这不是日更的备份，或者已经坏了');
  const rep = {}, st = C.sanitize(d, now(), rep);
  confirmDo('用这份备份恢复？', `备份里有 ${st.homework.length} 份作业、${st.courses.length} 门课、${st.workouts.length} 次训练。${rep.lost ? `另有 ${rep.lost} 条读不出来，会丢掉。` : ''}现在的记录会被换掉，换之前会留一份。`, '恢复', () => doSwap(st, '恢复好了', '恢复'), false);
}

// ---------- 提交表单：存成功了才关 ----------
const tooMany = () => toast('课太多了，先删掉不用的');
const F = {
  hw(fd, sub) {
    const title = fd.get('title').trim(), nc = (fd.get('newCourse') || '').trim(), due = fd.get('due') || fd.get('dueq'), id = fd.get('id');
    if (!title) return toast('写一下内容'); if (!C.isDate(due)) return toast('选一下哪天');
    const m2 = (fd.get('mins2') || '').trim(), p2 = (fd.get('prep2') || '').trim(), isEx = fd.get('kind') === 'exam';
    if (m2 && !(C.num(m2, 1, 600) != null && Number.isInteger(Number(m2)))) return toast('要多久：写 1 到 600 的整数（分钟）'); if (isEx && p2 && !(C.num(p2, 0, 14) != null && Number.isInteger(Number(p2)))) return toast('提前几天：写 0 到 14 的整数');
    if (stale()) return;
    let cid = fd.get('course') || '';
    if (nc && !S.courses.some(c => c.name === nc) && S.courses.length >= C.MAX.courses) return tooMany();
    const r = mutate(() => { if (nc) cid = (S.courses.find(c => c.name === nc) || C.addCourse(S, { name: nc })).id; const d = { title, courseId: cid, due, time: fd.get('time'), kind: fd.get('kind'), note: fd.get('note'), mins: m2 || fd.get('mins'), prep: p2 || fd.get('prep') }; return id ? C.editHw(S, id, d) : C.addHw(S, d, now()); }, id ? '改好了' : '记下了');
    if (!r) return; if (sub === 'more') openSheet('hw', { kind: r.kind, keep: { courseId: cid, due } }); else leave(true);
  },
  score(fd) {
    const score = C.num(fd.get('score'), 0, 10000), full = C.num(fd.get('full'), 0.01, 10000), nc = (fd.get('newCourse') || '').trim();
    if (score == null || full == null) return toast('得分和满分要写数字'); let cid = fd.get('course');
    if (!cid && !nc) return toast('选一门课'); if (stale()) return;
    if (!cid && !S.courses.some(c => c.name === nc) && S.courses.length >= C.MAX.courses) return tooMany();
    const r = mutate(() => { if (!cid) cid = (S.courses.find(c => c.name === nc) || C.addCourse(S, { name: nc })).id; return C.addItem(S, cid, { name: fd.get('name'), score, full, hwId: fd.get('hwId') }, today()); }, '分数记下了', { fail: '没记上。可能是这份作业换了课、已经记过分数，或者这门课记满 400 个了。关掉重开再试' });
    if (r) leave(true);
  },
  course(fd) {
    const g = fd.get('grade').trim(), cr = fd.get('credits').trim(), d = { name: fd.get('name'), credits: cr, level: fd.get('level'), grade: g }, id = fd.get('id');
    if (g !== '' && C.num(g, 0, 150) == null) return toast('总评写 0 到 150 之间的数字，或者空着');
    if (cr !== '' && C.num(cr, 0.1, 30) == null) return toast('学分写 0.1 到 30 之间的数字'); if (stale()) return;
    if (!id && S.courses.length >= C.MAX.courses) return tooMany();
    if (mutate(() => { S.settings.lvAuto = true; /* 自己动过课了：以后读学校数据不再替你猜类型、开加权 */ return id ? C.editCourse(S, id, d) : C.addCourse(S, d); }, id ? '改好了' : '加上了')) closeSheet();
  },
  gpaset(fd) {
    const scale = fd.get('scale'), t = fd.get('target').trim(); let b = S.settings.bands;
    if (scale === 'custom') { b = C.parseBands(fd.get('bands')); if (typeof b === 'string') return toast(b); }
    if (t !== '' && C.num(t, 0, C.MAX.gpa) == null) return toast(`目标写 0 到 ${C.MAX.gpa} 之间的数字，或者空着`); if (stale()) return;
    if (mutate(() => { Object.assign(S.settings, { scale, bands: b, lvAuto: true, weighted: fd.get('weighted') === 'on', target: C.num(t, 0, C.MAX.gpa) }); }, '改好了')) closeSheet();
  },
  workout(fd) {
    const m = fd.get('minutes').trim(), id = fd.get('id'), d = { type: fd.get('type2').trim() || fd.get('type'), minutes: m || fd.get('minq'), note: fd.get('note'), date: fd.get('date') };
    if (m !== '' && C.num(m, 1, 1440) == null) return toast('分钟数写 1 到 1440 之间的数字');
    if (d.date > today()) return toast('还没到那一天'); if (stale()) return;
    if (mutate(() => id ? C.editWorkout(S, id, d) : C.addWorkout(S, d, today()), id ? '改好了' : '记下了 ✓', { fail: id ? '' : '训练记满 5000 次了，这一天又比哪条都早，没能记进去。先备份，再删掉一些旧的' })) closeSheet();
  },
  routine(fd) {
    const lines = i => fd.get('r' + i).split('\n').map(l => l.trim()).filter(Boolean).map(l => { const k = l.search(/\s/); return k < 0 ? { name: l, sets: '' } : { name: l.slice(0, k), sets: l.slice(k).trim() }; }), all = WD.map((_, i) => lines(i));
    const over = all.findIndex(l => l.length > C.MAX.moves), dup = all.findIndex(l => new Set(l.map(m => m.name)).size !== l.length), long = all.findIndex(l => l.some(m => [...m.name].length > 20 || [...m.sets].length > 20));
    if (over >= 0) return toast(`${WD[over]}写了 ${all[over].length} 个，一天最多 ${C.MAX.moves} 个`); if (dup >= 0) return toast(`${WD[dup]}有两个动作同名，改个名字区分开`); if (long >= 0) return toast(`${WD[long]}有一行太长了：动作名和组数各不超过 20 个字`);
    if (stale()) return; if (mutate(() => { const t = today(), w = C.dow(t), was = JSON.stringify(S.settings.routine[w]), names = S.settings.routine[w].map(m => m.name), on = S.moves[t] || [], allWas = names.length > 0 && names.every(x => on.includes(x)); if (!all.every((l, i) => C.setRoutine(S, i, l))) return null; C.fixAuto(S, t, JSON.stringify(S.settings.routine[w]) !== was && !allWas); return true; }, '动作改好了')) closeSheet(); // 今天的清单确实变了、而且原来没全做完：才可能补记一次训练
  },
  lift(fd) { const t = today(); if (stale()) return; const rt = S.settings.routine[C.dow(t)].filter(m => fd.has(liftKey(m.name))); if (mutate(() => rt.every(m => C.setLift(S, t, m.name, fd.get(liftKey(m.name)) || '')) || null, '记下了', { fail: '没记上：今天记的动作太多了' })) closeSheet(); }, // 只存表单里有的那些动作，按名字对，不按第几个
  menu(fd) {
    const all = C.MEALS.map((_, i) => [...new Set(fd.get('m' + i).split('\n').map(x => x.trim()).filter(Boolean))]), over = all.findIndex(l => l.length > C.MAX.moves), long = all.findIndex(l => l.some(x => [...x].length > 20));
    if (over >= 0) return toast(`${C.MEALS[over]}写了 ${all[over].length} 样，每餐最多 ${C.MAX.moves} 样`); if (long >= 0) return toast(`${C.MEALS[long]}有一样太长了，每样不超过 20 个字`);
    if (stale()) return; if (mutate(() => all.every((l, i) => C.setMenu(S, C.MEALS[i], l)) || null, '改好了')) closeSheet();
  },
  key(fd) { const raw = fd.get('key').trim(), m = /(?:^|#k=)([A-Za-z0-9_-]{43})$/.exec(raw); if (!m) return toast('这不像密钥：应该是 43 个字符，或者以 #k= 加 43 个字符结尾的链接'); adoptKey(m[1], r => { toast(KEYMSG[r]); if (r === 'ok' || r === 'same') { closeSheet(); toast(KEYMSG[r]); pullSync(true); } }); },
  endat(fd) { const v = fd.get('endAt'); if (!C.isTime(v)) return toast('选一个时间'); if (stale()) return; if (mutate(() => C.setEndAt(S, v), `改好了：每天 ${v} 前做完`)) redraw(); },
  since(fd) { const d = fd.get('since'); if (!C.isDate(d)) return toast('选一个日期'); if (stale()) return; let r = null; if (mutate(() => (r = C.setSince(S, d)), `改好了：从 ${fmtD(d)} 起算`, { fail: '放在一边的太多了，没改成' })) { closeSheet(); if (r.out || r.back) toast(`改好了：从 ${fmtD(d)} 起算${r.out ? `，${r.out} 份更早的先放一边` : ''}${r.back ? `，${r.back} 份拿回来了` : ''}`, undoTok && undoTok.before); pullSync(false, true); } },
  plan(fd) {
    const g = fd.get('goal').trim(); if (g !== '' && C.num(g, 1, 14) == null) return toast('每周次数写 1 到 14，或者空着'); if (stale()) return;
    const n = (() => { const x = revive(JSON.stringify(S)); C.setPlan(x, WD.map((_, i) => fd.get('p' + i)), g); return C.workoutTarget(x); })(); // 排了动作的天也算，和页面上显示的目标是同一个数
    if (mutate(() => C.setPlan(S, WD.map((_, i) => fd.get('p' + i)), g), n ? `改好了：每周目标 ${n} 次` : '改好了：现在没有定每周目标')) closeSheet();
  },
  weight(fd) { const d = fd.get('date') || today(); if (d > today()) return toast('还没到那一天'); if (C.num(fd.get('kg'), 20, 400) == null) return toast('体重写 20 到 400 之间的数字'); if (mutate(() => C.setWeight(S, d, fd.get('kg')), '记下了', { fail: '体重记满 3000 天了，这一天又比哪条都早，没能记进去' })) closeSheet(); },
  food(fd) { if (!fd.get('text').trim()) return toast('写一下吃了什么'); if (mutate(() => C.addFood(S, today(), { text: fd.get('text'), meal: fd.get('meal') }, now()), '记下了', { fail: '今天已经记满 40 条了' })) closeSheet(); },
  goals(fd) { if (stale()) return; if (mutate(() => C.setGoals(S, fd.get('goals').split('\n'), today()), '改好了')) closeSheet(); },
  win(fd) { if (!fd.get('text').trim()) return toast('写一下内容'); if (mutate(() => C.addWin(S, fd.get('text'), today()), '写进这周的更新记录了')) closeSheet(); },
  import(fd) { const t = fd.get('text').trim(); t ? restore(t) : toast('先把备份文字贴进来'); },
};

// ---------- 事件 ----------
document.addEventListener('click', e => { const el = e.target.closest('[data-a]'); if (el && A[el.dataset.a]) A[el.dataset.a](el.dataset, el); });
document.addEventListener('submit', e => { e.preventDefault(); const f = F[e.target.dataset.f]; if (f) f(new FormData(e.target), e.submitter ? e.submitter.value : '', e.target); });
document.addEventListener('change', e => {
  const t = e.target, form = t.form;
  if (t.id === 'file' && t.files[0]) { if (t.files[0].size > 2e7) return toast('文件太大，不像是日更的备份'); const r = new FileReader(); r.onload = () => restore(String(r.result)); r.onerror = () => toast('读不了这个文件'); r.readAsText(t.files[0]); return; }
  if (!form) return;
  // 快捷选项和“自己写”的框，只留一个有值
  const pair = { dueq: 'due', course: 'newCourse', type: 'type2', minq: 'minutes', mins: 'mins2', prep: 'prep2' };
  if (pair[t.name] && form.elements[pair[t.name]]) form.elements[pair[t.name]].value = '';
  if (t.name === 'scale') $('#custom').hidden = t.value !== 'custom';
  refreshClash();
  if (t.name === 'kind') kindUi();
});
document.addEventListener('input', e => {
  if (e.target.dataset && 'q' in e.target.dataset) { hwQ = e.target.value; return applyQ(); }
  const t = e.target, form = t.form, back = { due: 'dueq', newCourse: 'course', type2: 'type', minutes: 'minq', mins2: 'mins', prep2: 'prep' }[t.name];
  if (form && back && t.value) form.querySelectorAll(`[name=${back}]`).forEach(r => { r.checked = false; });
  if (/^p\d$/.test(t.name || '')) planUi();
  refreshClash();
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && sheet) A.close();
  if (e.key === 'Enter' && (e.isComposing || e.keyCode === 229)) e.preventDefault(); // 输入法还在选字时按回车，不提交表单
});
// 过了半夜、有作业过了点、“还剩多久”该变了、从后台回来、别的标签页改了数据：都重画。离开五分钟以上再回来，回到“今天”的最上面
let planMin = 0;
function refresh() {
  if (document.visibilityState !== 'visible') { hiddenAt = hiddenAt || Date.now(); return; }
  const away = hiddenAt ? Date.now() - hiddenAt : 0; hiddenAt = 0;
  const changed = syncFromStorage();
  if (away > 5 * 60000 && !sheet) { tab = 'today'; render(); scrollTo(0, 0); }
  else if (changed || C.tick(S, now()) !== lastTick) { render(); planAgain(); } // 今晚那张表开着的话也跟着重排
  else if (sheet && sheet.name === 'tonight') { const m = Math.floor(now().getTime() / 60000); if (m !== planMin) { planMin = m; if (C.tonight(S, now()).late && !$('#sheet form :focus')) planAgain(); } } // 已经来不及的时候，“要做到几点”每分钟都在往后挪：表开着就每分钟重排一次（正在改钟点时不打断）
  if (away > 60 * 60000 && swReg) swReg.update().catch(() => { });
}
// 学校作业：助手每天把读到的写成 sync.json 放在旁边。页面打开、回到前台时拿来对一下，有新的就并进来
// 在自己电脑上（或家里 Wi-Fi）：读没加密的 sync.json。放在网上的那份：只读加密的 sync.enc，要这台设备上存着密钥才解得开
const KEYK = 'rigeng.synckey', onLocal = C.isLocalHost(location.hostname);
const syncKey = () => { const k = readRaw(KEYK); return C.okKey(k) ? k : ''; };
function saveKey(k) { try { localStorage.setItem(KEYK, k); return readRaw(KEYK) === k; } catch (e) { return false; } }
// 第一次用手机打开的那个链接，# 后面带着密钥（# 后面的东西浏览器不会发给服务器）。存下来，马上从地址栏里抹掉
function takeKeyFromLink() {
  const m = /^#k=([A-Za-z0-9_-]{43})$/.exec(location.hash); if (!location.hash) return '';
  try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { location.hash = ''; }
  return m ? m[1] : '';
}
// 收下一把密钥（链接里带的、或者手贴的）。规矩：
// · 这台设备上还没有密钥：网上那份拿得到就先试，解不开不存；拿不到（还没发布过、断网）就先存下
// · 已经有一把能用的：新的必须当场解得开网上那份才换。连不上、网上没有、解不开，都不换——不把好的顶掉
function adoptKey(k, done) {
  const cur = syncKey(), save = () => { const nowK = syncKey(); if (nowK !== cur) return done(nowK === k ? 'same' : 'keep'); done(saveKey(k) ? 'ok' : 'fail'); }; // 等回音的这一会儿里，别的页面存了一把：不盖它
  if (cur === k) return done('same'); if (onLocal) return save();
  if (!(window.crypto && crypto.subtle)) return done('nocrypto');
  getEnc().then(b => b ? C.openSealed(b, k).then(save, () => done('wrong')) : (cur ? done('keep') : save()), () => cur ? done('keep') : save());
}
const KEYMSG = { ok: '密钥存好了，这台设备以后能读学校作业了', same: '这把密钥已经在这台设备上了', fail: '密钥没存上：关掉无痕模式再试一次', wrong: '这把密钥解不开学校作业，没有存', keep: '现在没法验这把新密钥，原来那把先留着没换', nocrypto: '这个浏览器解不开加密的内容' };
// 网上那份加密的文件。太大的不要（正常只有几十 KB）
const getEnc = () => fetch('sync.enc', { cache: 'no-store' }).then(r => r.ok ? r.text() : null).then(t => { if (t == null) return null; if (t.length > 5e6) throw new Error('too big'); return JSON.parse(t); });
let syncBusy = false, syncLater = 0;
function pullSync(say, quiet) {
  if (syncBusy || !/^https?:$/.test(location.protocol)) { if (say) toast('现在读不了'); return; }
  const key = syncKey(); if (!onLocal && !key) { if (say) toast('这台设备上还没有密钥，读不了学校作业'); return; }
  if (!onLocal && !(window.crypto && crypto.subtle)) { if (say) toast('这个浏览器解不开加密的内容'); return; }
  if (undoTok && !say) { clearTimeout(syncLater); syncLater = setTimeout(() => pullSync(false, quiet), 7000); return; } // 刚做完一件事、“撤销”还亮着：等它过去再并，不把撤销的机会顶掉
  syncBusy = true; let stage = 'net';
  const get = onLocal ? fetch('sync.json', { cache: 'no-store' }).then(r => r.ok ? r.json() : null) : getEnc().then(b => { if (!b) return null; stage = 'key'; return C.openSealed(b, key); });
  get.then(d => {
    syncBusy = false; if (!d || typeof d.at !== 'string') { if (say) toast('助手还没有读过学校作业'); return; }
    if (undoTok && !say) { clearTimeout(syncLater); syncLater = setTimeout(() => pullSync(false, quiet), 7000); return; } // 等回音的这一会儿里刚做了一件事：也先不并
    syncFromStorage();
    const probe = C.applySync(revive(JSON.stringify(S)), d, now()); // 先在一份副本上试：不对的、旧的，就不去动真的记录
    if (!probe) { if (say) toast('读到的内容不对，没有用'); return; } if (probe.old) { if (say) toast('没有新的'); return; }
    let r = null; if (!mutate(() => (r = C.applySync(S, d, now())), '') || !r) return; planAgain();
    const bits = []; if (r.added) bits.push(`新作业 ${r.added} 份`); if (r.done) bits.push(`${r.done} 份已交`); if (r.courses) bits.push(`新课 ${r.courses} 门`); if (r.changed) bits.push(`${r.changed} 处有改动`); if (r.wOn) bits.push('认出 AP、IB 或荣誉课，GPA 主数改按加权，在“怎么算”里能改回'); else if (r.lv) bits.push(`${r.lv} 门课认成了 AP、IB 或荣誉课，GPA 重新算了`); if (r.unsure) bits.push(`${r.unsure} 份学校说交了，迟没迟要你确认`);
    if ((bits.length && !quiet) || say || r.unsure || r.wOn || r.lv) toast(bits.length ? '学校作业：' + bits.join('，') : '没有新的'); if (sheet && sheet.name === 'sync') redraw(); // 表单里写了一半的日期留着
  }, () => { syncBusy = false; if (say || stage === 'key') toast(stage === 'key' ? '解不开学校作业：这台设备上的密钥不对，或者文件坏了' : '现在读不了'); });
}
document.addEventListener('visibilitychange', () => { refresh(); if (document.visibilityState === 'visible') pullSync(false); }); setInterval(refresh, 30000);
window.addEventListener('storage', e => { if (e.key === KEY && syncFromStorage()) { render(); planAgain(); } });
if (window.visualViewport) { // 键盘弹出来时，让表单待在看得见的那一块里
  const vv = window.visualViewport, fit = () => { const s = $('#sheet'); s.style.height = vv.height + 'px'; s.style.top = vv.offsetTop + 'px'; };
  vv.addEventListener('resize', fit); vv.addEventListener('scroll', fit);
}
const linkKey = takeKeyFromLink(); load(); render(); if (linkKey) adoptKey(linkKey, r => { if (r !== 'same') toast(KEYMSG[r]); pullSync(false); }); else pullSync(false);
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().then(ok => { persisted = ok; }, () => { });
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  let had = !!navigator.serviceWorker.controller; // 已经有一版在管这个页面了，之后再换，就是来了新版本
  navigator.serviceWorker.register('sw.js').then(r => { swReg = r; }, () => { });
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) { newVer = true; render(); } had = true; });
}
