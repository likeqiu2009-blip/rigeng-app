// 日更：界面。数据只存在这台设备的浏览器里（localStorage），不上传。
'use strict';
const C = Core, KEY = 'rigeng.v1', LANGK = 'rigeng.lang', $ = s => document.querySelector(s), tx = C.tx, P = C.P; try { C.setLang(localStorage.getItem(LANGK)); } catch (e) { } document.documentElement.lang = tx('zh-CN', 'en'); document.title = tx('日更', 'Daily'); /* 语言是这台设备的偏好，不进记录和备份；换语言就整页重开 */
const WD = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'], wd = i => tx(WD[i], ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][i]), wd1 = i => tx(WD[i].slice(1), 'MTWTFSS'[i]), MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], WE = { 清空: 'Erase', 恢复: 'Restore' };
const TABS = [['today', tx('今天', 'Today'), 'M4 11l8-7 8 7v9h-5v-6H9v6H4z'], ['hw', tx('作业', 'Homework'), 'M6 3h12v18H6zM9 8h6M9 12h6M9 16h3'], ['gpa', 'GPA', 'M4 20V10M10 20V4M16 20v-7M22 20H2'], ['body', tx('身体', 'Fitness'), 'M3 12h3l2-6 4 12 3-9 2 3h4'], ['log', tx('进度', 'Progress'), 'M12 3l2.6 5.6 6 .8-4.4 4.2 1.1 6-5.3-3-5.3 3 1.1-6L3.4 9.4l6-.8z']];
let hwQ = ''; // 作业页搜的词
let S, lastRaw = null, tab = 'today', hwTab = 'todo', sheet = null, pendingFn = null, toastT = 0, undoTok = null, saveOk = true, loadNote = '', lostN = 0, badRaw = '', badGen = 0, holdSave = false, lastTick = '', hiddenAt = 0, lastDone = 0, newVer = false, swReg = null, persisted = null;
const now = () => new Date(), today = () => C.ds(now());
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtD = s => { const d = C.pd(s); return tx(`${d.getMonth() + 1}月${d.getDate()}日`, `${MON[d.getMonth()]} ${d.getDate()}`); };
const f1 = x => (Math.round(x * 10) / 10).toString(), f2 = C.f2; // 两位小数：和“达到没达到”用同一种四舍五入
const course = id => S.courses.find(c => c.id === id);
const planName = p => esc(C.tr(p)).replace(/\+/g, ' &amp; '), pts = x => `${x} ${String(x) === '1' ? 'point' : 'points'}`, art = C.art; // 英文界面用：Chest & Shoulders；1 point / 2 points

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
const held = () => { if (holdSave) toast('' + tx('先处理页面顶上那条提醒（读不出的记录还没另存），再记东西', 'Resolve the warning at the top before adding anything new') + ''); return holdSave; };
// 改数据都走这里。fn 返回 null 表示没改成；存不上就退回原样。返回 false 表示这次没成
function mutate(fn, msg, opt = {}) {
  syncFromStorage(); clearUndo(); if (held()) { render(); return false; }
  const before = JSON.stringify(S), r = fn();
  if (r === null) { S = revive(before); render(); toast(opt.fail || '' + tx('没记上，这条可能已经不在了', 'Couldn’t save. This item may have been deleted') + ''); return false; }
  const st = S; S = revive(before);
  if (!persist(st)) { render(); toast('' + tx('没存上。可能是存储满了，或者开了无痕模式', 'Couldn’t save. Your storage may be full, or you may be in private browsing mode') + ''); return false; }
  render(); if (msg) toast(msg, opt.undo === false ? null : before);
  return r === undefined ? true : r;
}
// 整份换掉（清空、从备份恢复、撤销）也走同一套
function replaceAll(st, msg, canUndo) {
  syncFromStorage(); clearUndo(); if (held()) { render(); return false; } // 同步完才知道有没有读不出来的，所以在这之后查
  const before = JSON.stringify(S);
  if (!persist(st)) { render(); toast('' + tx('没存上，原来的记录没动', 'Couldn’t save. Your existing data is untouched') + ''); return false; }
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
  if (JSON.stringify(normal(revive(JSON.stringify(st)))) === before) { toast(emptyState(S) ? '' + tx('已经没有记录了', 'Already empty') + '' : '' + tx('现在已经是这份记录了', 'That’s already your current data') + ''); return 'same'; }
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
  const r = swapAll(st, msg), seen = lastRaw, go = () => { syncFromStorage(); if (lastRaw !== seen) { render(); return toast(`${tx(`记录刚刚变了，请重新确认要不要${word}`, `Your data just changed. Please confirm again`)}`); } if (swapAll(st, msg, true) === true) { tab = 'today'; render(); } };
  if (r === 'unread') return toast(`${tx(`现在读不到以前留的记录，先不${word}。过一会儿再试`, `Couldn’t load your saved copies, so nothing was changed. Try again in a bit`)}`);
  if (r === 'nokeep') return confirmDo('' + tx('空间不够，留不下现在这份', 'Not enough space to keep a copy of your current data') + '', `${tx(`还是要${word}吗？这样做了，现在的记录就找不回来了（除非你已经在别处备份）。`, `${WE[word]} anyway? Your current data will be gone for good (unless you’ve backed it up somewhere else).`)}`, `${tx(`不留，直接${word}`, `${WE[word]} anyway`)}`, go);
  if (r === 'full') return confirmDo('' + tx('已经留着两份旧记录了', 'You already have two saved copies') + '', `${tx(`这台设备上留着两份以前的记录，放不下现在这份。可以先到“备份和恢复”最下面，把不要的那份删掉再来；或者这次不留，直接${word}（现在的记录就找不回来了）。`, `This device is already holding two earlier copies, so there’s no room for the current one. Go to the bottom of “Backup & restore” and delete one you don’t need, or ${WE[word].toLowerCase()} without keeping a copy (your current data will be gone for good).`)}`, `${tx(`不留，直接${word}`, `${WE[word]} anyway`)}`, go);
  if (r === true) { tab = 'today'; render(); }
}
function toast(msg, undo) {
  undoTok = undo ? { before: undo, after: lastRaw } : null; const t = $('#toast');
  t.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button data-a="undo">' + tx('撤销</button>', 'Undo</button>') + '' : ''}`; t.className = 'on';
  clearTimeout(toastT); toastT = setTimeout(() => { t.className = ''; undoTok = null; }, undo ? 6000 : 3200);
}

// ---------- 小零件 ----------
function dueLabel(h, n) {
  const st = C.hwState(h, n), k = C.diffDays(h.due, C.ds(n)), tm = h.time ? ' ' + C.tm(h.time) : '', ex = h.kind === 'exam', wdd = tx(`${wd(C.dow(h.due))} ${fmtD(h.due)}`, `${wd(C.dow(h.due))}, ${fmtD(h.due)}`);
  if (st === 'over') return k === 0 ? tx(`今天${tm} 已过`, ex ? `Today${tm} · past` : `Today${tm} · overdue`) : ex ? tx(`${fmtD(h.due)} 已过`, `${fmtD(h.due)} · past`) : tx(`过期 ${-k} 天`, `${P(-k, 'day')} overdue`);
  if (k <= 2) return [tx('今天', 'Today'), tx('明天', 'Tomorrow'), tx('后天', wdd)][k] + tm;
  return (k <= 6 ? wdd : tx(`${fmtD(h.due)} ${wd(C.dow(h.due))}`, wdd)) + tm;
}
function hwRow(h, n) {
  const st = C.hwState(h, n), c = course(h.courseId), ex = h.kind === 'exam';
  return `<div class="row hw ${st}" data-k="${esc((h.title + ' ' + (c ? c.name : '')).toLowerCase())}"><button class="ck" data-a="done" data-id="${h.id}" aria-label="${tx(`${ex ? '考完了' : '交了'}：${esc(h.title)}`, `Mark ${esc(h.title)} as ${ex ? 'done' : 'turned in'}`)}"></button><button class="rb" data-a="sheet" data-s="hw" data-id="${h.id}"><b>${ex ? '<i class="tag">' + tx('考试</i>', 'Exam</i>') + '' : ''}${esc(h.title)}</b><span>${c ? esc(c.name) + ' · ' : ''}<em>${dueLabel(h, n)}</em>${h.mins && !ex ? ' · ' + C.durText(h.mins) : ''}</span></button></div>`;
}
// 进了复习期的考试：一个写着字的按钮，点了算今天复习过，再点取消。和“交了 / 考完了”的圆圈分开，不会点错
function revBtn(h) { if (!C.inReview(h, today())) return ''; const on = C.reviewed(h, today()); return `<button class="btn sm ghost rv${on ? ' on' : ''}" data-a="rev" data-id="${h.id}" data-want="${on ? 0 : 1}" aria-pressed="${on}">${on ? '' + tx('已复习 ✓', 'Studied today ✓') + '' : '' + tx('今天复习了', 'Mark as studied') + ''}</button>`; }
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
const syncWhen = () => { const d = new Date(S.sync.at); if (!S.sync.at || isNaN(d)) return ''; const t = C.ds(d), k = C.diffDays(today(), t), hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; return (k === 0 ? tx('今天', 'today') : k === 1 ? tx('昨天', 'yesterday') : fmtD(t)) + tx(' ', ' at ') + C.tm(hm); };
// 每页顶上一条：左边是上次从学校系统读进来的时间，右边是现在第几版（点它看更新记录）
function strip() {
  const n = now(), w = syncWhen(), old = w && C.diffDays(today(), C.ds(new Date(S.sync.at))) >= 2, st = C.streak(S, today());
  return `<div class="strip"><button class="st${w && !old ? '' : ' off'}" data-a="sheet" data-s="sync"><i></i><span>${w ? `${tx(`学校作业 · ${w} 读过${old ? '（有点久了）' : ''}`, `Synced ${w}${old ? ' · out of date' : ''}`)}` : '' + tx('学校作业还没读进来', 'School assignments not synced yet') + ''}</span></button><button class="pill" data-a="tab" data-t="log">${C.curVer(S, today())}${st ? `${tx(` · 连续 ${st} 天`, ` · ${st}-day streak`)}` : ''}</button></div>`;
}
// GPA 走势：从上一次换算法之后算起，最近 30 次
const gpaTrend = () => { const k = S.gpaLog.map(e => !!e.r).lastIndexOf(true); return S.gpaLog.slice(k < 0 ? 0 : k).filter(e => e.g != null).slice(-30).map(e => e.g); };
// GPA 变化曲线：GPA 每变一次多一个点，连成线。从上一次换算法之后算起，最多最近 30 个点
function gpaChart() {
  const k = S.gpaLog.map(e => !!e.r).lastIndexOf(true), pts = S.gpaLog.slice(k < 0 ? 0 : k).filter(e => e.g != null).slice(-30), n = pts.length; if (!n) return '';
  const W = 320, H = 108, x0 = 6, x1 = W - 6, y0 = 24, y1 = H - 26, vs = pts.map(e => e.g), sp = Math.max(Math.max(...vs) - Math.min(...vs), 0.1), lo = (Math.max(...vs) + Math.min(...vs)) / 2 - sp / 2, cur = C.gpa(S), show = (v, i) => f2(i === n - 1 && cur != null ? cur : v); /* 纵轴至少 0.1 宽：变了 0.001 不画成一大截。最新那个点的数字直接用现在的 GPA，和上面的大数字一定一样 */
  const X = i => n === 1 ? x0 + 6 : x0 + i / (n - 1) * (x1 - x0), Y = v => y1 - (v - lo) / sp * (y1 - y0), fx = v => v.toFixed(1), anc = i => i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'; /* 只有一个点时放在最左边：以后的点往右接 */
  const lab = i => n <= 6 || i === 0 || i === n - 1; /* 点少的时候每个点都标数字；多了只标头尾 */
  return `<svg class="gchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${tx(`GPA 变化：${n} 个点，最近 ${show(vs[n - 1], n - 1)}`, `GPA over time: ${P(n, 'point')}, latest ${show(vs[n - 1], n - 1)}`)}"><line x1="${x0}" y1="${H - 18}" x2="${x1}" y2="${H - 18}"/>${n > 1 ? `<polyline points="${pts.map((e, i) => fx(X(i)) + ',' + fx(Y(e.g))).join(' ')}"/>` : ''}${pts.map((e, i) => `<circle class="${i === n - 1 ? 'last' : ''}" cx="${fx(X(i))}" cy="${fx(Y(e.g))}" r="${i === n - 1 ? 4 : 3}"/>${lab(i) ? `<text class="v" x="${fx(X(i))}" y="${fx(Y(e.g) - 9)}" text-anchor="${anc(i)}">${show(e.g, i)}</text>` : ''}`).join('')}<text x="${x0}" y="${H - 4}">${fmtD(pts[0].date)}</text>${n > 1 ? `<text x="${x1}" y="${H - 4}" text-anchor="end">${fmtD(pts[n - 1].date)}</text>` : ''}</svg>`;
}
const histOf = c => c.hist.slice(-30).map(x => x.p);
const chip = (name, value, label, on) => `<label class="chip"><input type="radio" name="${name}" value="${esc(value)}"${on ? ' checked' : ''}><span>${esc(label)}</span></label>`;
const empty = (text, btn = '') => `<div class="empty"><p>${text}</p>${btn}</div>`;
const cell = (v, l, a) => a ? `<button class="cell" ${a}><b>${v}</b><span>${l}</span></button>` : `<div class="cell"><b>${v}</b><span>${l}</span></div>`;
const todoOf = cid => S.homework.filter(x => !x.done && x.courseId === cid).sort((a, b) => C.dueTs(a) - C.dueTs(b));
function notices() {
  let h = '';
  if (newVer) h += `<button class="card line solo info" data-a="reload">${tx(`日更有新版本，点一下换上`, `New version available. Tap to update`)}<i>›</i></button>`;
  if (!saveOk) h += `<div class="card warn">${tx(`现在记的东西存不上。请关掉无痕模式，或清一点手机空间。`, `Can’t save right now. Turn off private browsing or free up some space on your phone.`)}</div>`;
  if (loadNote) h += `<div class="card warn">${loadNote === 'bad' ? '' + tx('上次的记录读不出来，现在是空白的。', 'Your saved data couldn’t be read, so the app is starting with no saved entries.') + '' : `${tx(`上次的记录有 ${lostN} 条读不出来，别的都在。`, `${P(lostN, 'saved item')} couldn’t be read. Everything else is here.`)}`}${holdSave ? '' + tx('读不出的那份没能另存，所以现在先不能记新的。复制出来留着，或者点“不要了”。', ' The unreadable copy couldn’t be set aside, so saving is paused. Copy it somewhere safe, or tap “Discard”.') + '' : '' + tx('读不出的那份另外留着。', ' The unreadable copy has been set aside.') + ''}<div class="acts"><button class="btn sm" data-a="copy-bad" data-g="${badGen}">${tx(`复制读不出的那份`, `Copy the unreadable data`)}</button>${holdSave ? `<button class="btn sm ghost" data-a="drop-bad" data-g="${badGen}">${tx(`不要了`, `Discard`)}</button>` : '<button class="btn sm ghost" data-a="hide-note">' + tx('知道了', 'Got it') + '</button>'}</div></div>`;
  return h;
}

// 上周小结：周一到周三在首页露面，点“知道了”收起。说上周怎么样、这周有什么、先盯哪一件
const DIR = { up: '↑', down: '↓', same: tx('持平', 'same') };
function weekHtml(n) {
  const r = C.weekReview(S, n); if (!r || r.seen || !r.fresh) return '';
  const nx = []; if (r.due) nx.push(`${tx(`要交 ${r.due} 份`, `${r.due} due`)}`); if (r.exams) nx.push(`${tx(`考 ${r.exams} 场`, `${P(r.exams, 'exam')}`)}`);
  return `<section class="card wk"><div class="ch"><h2>${tx(`上周小结<small>`, `Last week<small>`)}${r.ver} · ${fmtD(r.start)}–${fmtD(r.end)}</small></h2><button class="link" data-a="tab" data-t="log">${tx(`每周记录 ›`, `Weekly recap ›`)}</button></div>${r.lines.map(l => `<div class="mini wkr"><span>${l.name}</span><b>${esc(l.text)}</b><i${l.dir ? ` aria-label="${tx(`和前一周比：${DIR[l.dir]}`, `vs. the week before: ${DIR[l.dir]}`)}"` : ''}>${l.dir ? DIR[l.dir] : ''}</i></div>`).join('')}<div class="mini wkr wkn">${tx(`<span>这周</span>`, `<span>This week</span>`)}<b>${nx.length ? nx.join(tx('，', ', ')) : '' + tx('还没有记要交的', 'Nothing due yet') + ''}</b></div>${r.focus.tab ? `<button class="line wkf" data-a="tab" data-t="${r.focus.tab}"${r.focus.tab === 'hw' ? ' data-h="todo"' : ''}><span><small>${tx(`这周先盯一件`, `This week’s focus`)}</small>${esc(r.focus.text)}</span><i>›</i></button>` : `<div class="line wkf"><span><small>${tx(`这周先盯一件`, `This week’s focus`)}</small>${esc(r.focus.text)}</span></div>`}<div class="acts"><button class="btn sm ghost" data-a="weekok" data-w="${r.start}">${tx(`知道了`, `Got it`)}</button></div>${r.lines.some(l => l.dir) ? '<p class="hint">' + tx('上周小结里的 ↑ ↓ 是和再前一周比。', '↑ ↓ compare last week with the week before.') + '</p>' : ''}</section>`;
}

// ---------- 今天 ----------
function vToday() {
  const n = now(), v = C.todayView(S, n), d = C.pd(v.today), w = v.week, bits = [];
  if (v.over.length) bits.push(`<b class="bad">${tx(`${v.over.length} 项过期`, `${v.over.length} overdue`)}</b>`);
  if (v.dueToday) bits.push(`${tx(`今天要交 ${v.dueToday} 份`, `${v.dueToday} due today`)}`); if (v.examToday) bits.push(`${tx(`今天考 ${v.examToday} 场`, `${P(v.examToday, 'exam')} today`)}`);
  if (!v.over.length && !v.dueToday && !v.examToday) bits.push('' + tx('今天没有要交的', 'Nothing due today') + '');
  if (v.plan) bits.push(v.workouts.length ? tx('已练', 'Workout done') : v.plan === '训练' ? tx('有训练', 'Workout today') : tx(`练${esc(v.plan)}`, `${planName(v.plan)} today`));
  if (v.goals.length) bits.push(`${tx(`饮食 ${v.goals.filter(g => g.on).length}/${v.goals.length}`, `Food goals ${v.goals.filter(g => g.on).length}/${v.goals.length}`)}`);
  let h = strip() + `<header class="top"><div><h1>${fmtD(v.today)} <small>${tx(wd(C.dow(v.today)), ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'][C.dow(v.today)])}</small></h1><p class="lead">${bits.map(b => `<span>${b}</span>`).join('')}</p></div></header>` + notices();
  const noData = !S.courses.some(c => !c.ext || c.grade != null || c.items.length) && !S.homework.some(x => !x.ext) && !C.usesWorkout(S); // 学校自动读进来的课和作业不算“已经会用了”
  const wkH = weekHtml(n), urgent = v.over.length > 0 || (v.next && C.dueTs(v.next) - n.getTime() <= 2 * 3600e3); // 有过期的、或两小时内要交：小结让到作业下面
  h += gapHtml() + (urgent ? '' : wkH);
  if (!S.settings.hideStart && noData) h += `<section class="card start">${tx(`<h2>开始用</h2>`, `<h2>Get started</h2>`)}<p>${tx(`不用一次设完，用到哪个点哪个。`, `No need to set everything up at once. Start with whatever you need today.`)}</p>
    <button class="line" data-a="sheet" data-s="hw">${tx(`记第一份作业`, `Add your first assignment`)}<i>›</i></button><button class="line" data-a="sheet" data-s="course">${tx(`加一门课，算 GPA`, `Add a class to track your GPA`)}<i>›</i></button><button class="line" data-a="sheet" data-s="plan">${tx(`排每周哪天训练`, `Pick your workout days`)}<i>›</i></button><button class="line" data-a="sheet" data-s="goals">${tx(`改每天的饮食目标`, `Edit your daily food goals`)}<i>›</i></button>
    <button class="link" data-a="hide-start">${tx(`知道了，不再提示`, `Don’t show this again`)}</button></section>`;
  // 下一份：最快要到点的那一个
  if (v.next) { const x = v.next, c = course(x.courseId), ex = x.kind === 'exam'; h += `<section class="card next ${C.hwState(x, n)}${C.dueTs(x) - n.getTime() <= 2 * 3600e3 ? ' hot' : ''}"><div class="nl">${ex ? tx('下一场考试', 'Next exam') : tx('下一份要交的', 'Due next')}<b>${v.left}</b></div><div class="row hw"><button class="rb" data-a="sheet" data-s="hw" data-id="${x.id}"><b>${esc(x.title)}</b><span>${c ? esc(c.name) + ' · ' : ''}${dueLabel(x, n)}</span></button><button class="btn big" data-a="done" data-id="${x.id}">${ex ? tx('考完了', 'Done') : x.ext ? tx('记为交了', 'Mark as turned in') : tx('交了', 'Turned in')}</button></div>${ex && C.inReview(x, v.today) ? `<div class="acts revline">${revBtn(x)}<span>${C.diffDays(x.due, v.today) === 1 ? tx('明天考', 'Exam tomorrow') : tx(`还有 ${C.diffDays(x.due, v.today)} 天考`, `Exam in ${C.diffDays(x.due, v.today)} days`)}</span></div>` : ''}</section>`; }
  // 作业：过期的最多列三份（最近过期的），再列三天内的
  const tn = C.tonight(S, n), exs = C.exams(S, n).filter(x => !v.next || x.h.id !== v.next.id), t0 = n.getTime();
  const overShow = v.over.slice(-3), rest = v.soon.slice(1).filter(x => x.kind !== 'exam'), show = rest.slice(0, 2), more = C.pending(S).filter(x => x.kind !== 'exam' && C.dueTs(x) >= n.getTime()).length - (v.next && v.next.kind !== 'exam' ? 1 : 0) - show.length; // 三天内的最多再列两份，首页不拉太长
  h += `<section class="card"><div class="ch">${tx(`<h2>作业</h2><button class="link"`, `<h2>Homework</h2><button class="link"`)} data-a="tab" data-t="hw" data-h="todo">${tx(`全部${more ? `（后面还有 ${more} 份）` : ''} ›`, `View all${more ? ` (${more} more)` : ''} ›`)}</button></div>`;
  if (v.over.length > 3) h += `<button class="line bad" data-a="tab" data-t="hw" data-h="todo">${tx(`还有 ${v.over.length - 3} 份过期更久的`, `${P(v.over.length - 3, 'more overdue assignment')}`)}<i>›</i></button>`;
  if (tn.items.length) h += `<button class="line plan${tn.miss.length ? ' late' : ''}" data-a="sheet" data-s="tonight"><span>${tx(`今晚 ${tn.items.length} 件，约 ${C.durText(tn.total)}`, `Tonight: ${P(tn.items.length, 'task')}, about ${C.durText(tn.total)}`)}</span><b>${tn.late ? tx('现在就开始', 'Start now') : tx(`最晚 ${C.clock(tn.start)} 开始`, `Start by ${C.clock(tn.start)}`)}</b><i>›</i></button>`;
  h += overShow.map(x => hwRow(x, n)).join('') + show.map(x => hwRow(x, n)).join('');
  // 这一块只说作业。考试在下面自己那一块，不混进来
  const hwNext = v.next && v.next.kind !== 'exam', farHw = !hwNext && !rest.length ? C.pending(S).find(x => x.kind !== 'exam' && C.dueTs(x) >= t0) : null;
  if (farHw) h += `<p class="hint keep far">${tx(`三天内没有要交的。下一份：${esc(farHw.title)}（${dueLabel(farHw, n)}）`, `Nothing due in the next 3 days. Up next: ${esc(farHw.title)} (${dueLabel(farHw, n)})`)}</p>`;
  else if (!overShow.length && !rest.length) h += empty(hwNext ? '' + tx('三天内就上面这一份。', 'Nothing else due in the next 3 days.') + '' : S.homework.length ? '' + tx('没有要交的了。', 'All caught up.') + '' : '' + tx('还没记作业。老师一布置，点下面的 ＋ 记下来。', 'No homework yet. When you get an assignment, tap ＋ below to add it.') + '');
  h += `</section>` + (urgent ? wkH : '');
  if (exs.length) h += `<section class="card"><div class="ch">${tx(`<h2>考试</h2>`, `<h2>Exams</h2>`)}<button class="link" data-a="sheet" data-s="exam">${tx(`＋ 记考试`, `＋ Add exam`)}</button></div>${exs.slice(0, 3).map(x => { const c = course(x.h.courseId); return `<div class="row exam"><button class="rb" data-a="sheet" data-s="hw" data-id="${x.h.id}"><b>${esc(x.h.title)}</b><span>${c ? esc(c.name) + ' · ' : ''}${dueLabel(x.h, n)}${x.h.prep && !C.inReview(x.h, v.today) ? `${tx(` · 提前 ${x.h.prep} 天复习`, ` · start studying ${P(x.h.prep, 'day')} before the exam`)}` : x.h.rvs.length ? `${tx(` · 复习过 ${x.h.rvs.length} 天`, ` · studied for ${P(x.h.rvs.length, 'day')}`)}` : ''}</span></button>${revBtn(x.h)}<span class="cd">${x.days <= 0 ? tx('今天', 'Today') : x.days === 1 ? tx('明天', 'Tomorrow') : tx(`<b>${x.days}</b> 天`, `<b>${x.days}</b> days`)}</span></div>`; }).join('')}${exs.length > 3 ? `<button class="line" data-a="tab" data-t="hw" data-h="todo">${tx(`还有 ${exs.length - 3} 场`, `${exs.length - 3} more`)}<i>›</i></button>` : ''}</section>`;
  // 两小块：GPA、这一周练了哪几天
  const best = C.bestStep(S), dots = C.weekDots(S, v.today), gl = gpaTrend(), gp = C.gpaPlan(S), gs = gp && !gp.reached && gp.can && gp.steps.length ? gp.steps[0] : null;
  h += `<div class="tiles"><button class="tile" data-a="tab" data-t="gpa"><span class="lab"><span>GPA</span><span>${tx(`各科 ›`, `Classes ›`)}</span></span>${spark(gl)}${v.gpa == null ? '<span class="say">' + tx('还没有成绩', 'No grades yet') + '</span>' : `<span class="dmw">${dm(f2(v.gpa))}</span>`}<span class="sub">${v.gpa == null ? '' + tx('点进去给课填上分数', 'Tap to add grades') + '' : gs ? gp.steps.length > 1 ? `${tx(`到 ${f2(gp.target)} 还要涨 ${gp.steps.length} 门`, `Improve ${P(gp.steps.length, 'grade')} to reach ${f2(gp.target)}`)}` : gs.only ? `${tx(`到 ${f2(gp.target)}：${esc(gs.course.name)} 升到 ${esc(gs.letter)}`, `For a ${f2(gp.target)}: ${esc(gs.course.name)} → ${esc(gs.letter)}`)}` : `${tx(`到 ${f2(gp.target)}：${esc(gs.course.name)} +${C.showNeed(gs.need)} 分`, `For a ${f2(gp.target)}: ${esc(gs.course.name)} +${pts(C.showNeed(gs.need))}`)}` : gp && gp.reached ? `${tx(`目标 ${f2(gp.target)} 达到了`, `Goal reached: ${f2(gp.target)}`)}` : gp && !gp.can ? `${tx(`目标 ${f2(gp.target)} · 最高 ${f2(gp.max)}`, `Goal ${f2(gp.target)} · max ${f2(gp.max)}`)}` : `${S.settings.weighted ? tx('不加权', 'Unweighted') : tx('加权', 'Weighted')} ${f2(C.gpa(S, !S.settings.weighted))}`}</span></button>
    <button class="tile" data-a="tab" data-t="body"><span class="lab">${tx(`<span>训练</span><span>${w.workouts}${w.target ? '/' + w.target : ' 次'} ›`, `<span>Workouts</span><span>${w.workouts}${w.target ? '/' + w.target : '×'} ›`)}</span></span><span class="dots">${dots.map((x, i) => `<span class="dot${x.done ? ' on' : ''}${x.today ? ' today' : ''}${x.plan && !x.done && x.past ? ' miss' : ''}"><i></i><span>${wd1(i)}</span></span>`).join('')}</span><span class="say">${v.workouts.length ? tx('今天练完了', 'Done for today') : v.plan === '训练' ? tx('今天有训练', 'Workout today') : v.plan ? tx(`今天练${esc(v.plan)}`, `Today: ${planName(v.plan)}`) : tx('今天休息', 'Rest day')}</span><span class="sub">${tx(`饮食达标 ${w.dietFull} 天`, `Food goals: ${P(w.dietFull, 'day')}`)}</span></button></div>`;
  // 健身
  h += `<section class="card"><div class="ch">${tx(`<h2>健身</h2>`, `<h2>Fitness</h2>`)}<button class="link" data-a="tab" data-t="body">${tx(`本周 ${w.workouts}${w.target ? '/' + w.target : ' 次'} ›`, `This week: ${w.workouts}${w.target ? '/' + w.target : '×'} ›`)}</button></div>`;
  if (v.workouts.length) h += v.workouts.map(x => `<div class="row"><span class="ck on"></span><button class="rb" data-a="sheet" data-s="workout" data-id="${x.id}"><b>${tx(`练了${esc(x.type)}`, esc(C.tr(x.type)))}</b><span>${x.minutes ? x.minutes + tx(' 分钟', ' min') : tx('点一下补时长', 'Tap to add duration')}${x.note ? ' · ' + esc(x.note) : ''}</span></button></div>`).join('');
  else if (v.plan) h += `<div class="row"><button class="ck" data-a="workout-quick" aria-label="${tx('练完了', 'Workout done')}"></button><button class="rb" data-a="workout-quick"><b>${v.plan === '训练' ? tx('今天有训练', 'Workout today') : tx(`今天练${esc(v.plan)}`, `Today: ${planName(v.plan)}`)}</b><span>${v.routine.length ? tx('下面的动作全点完，就算练完', 'Check off every exercise below to finish') : tx('练完点一下', 'Tap when you’re done')}</span></button></div>`;
  else { const planned = WD.some((_, i) => C.planOf(S, i)), used = C.usesWorkout(S); h += `<div class="row rest"><div class="rb"><b>${planned ? tx('今天休息', 'Rest day') : used ? tx('今天还没练', 'No workout yet today') : tx('还没排训练日', 'No workout days set')}</b><span>${used ? tx('练了就记一次', 'Log it when you work out') : tx('排好以后，这里每天告诉你练什么', 'Once you set them, each day’s workout shows up here')}</span></div>${used ? '<button class="btn sm" data-a="sheet" ' + tx('data-s="workout">记一次</button>', 'data-s="workout">Log workout</button>') + '' : '<button class="btn sm" data-a="sheet" ' + tx('data-s="plan">去排</button>', 'data-s="plan">Set up</button>') + ''}</div>`; }
  if (v.routine.length) h += movesHtml(v.routine);
  h += `</section>`;
  // 饮食
  h += `<section class="card"><div class="ch">${tx(`<h2>饮食</h2>`, `<h2>Food</h2>`)}<button class="link" data-a="sheet" data-s="food">${tx(`＋ 记一口`, `＋ Log food`)}</button></div>`;
  h += v.goals.length ? `<div class="goals">${v.goals.map(g => `<button class="goal${g.on ? ' on' : ''}" data-a="goal" data-n="${esc(g.name)}" aria-pressed="${g.on}">${esc(C.tr(g.name))}</button>`).join('')}</div>` : empty('' + tx('没有设饮食目标。', 'No food goals set.') + '', '<button class="btn sm" data-a="sheet" ' + tx('data-s="goals">去设</button>', 'data-s="goals">Set goals</button>') + '');
  h += mealsHtml(v.foods);
  if (v.foods.length) h += `<ul class="foods">${v.foods.map(f => `<li><span>${C.tm(f.t)}</span>${f.meal ? `<i class="tag">${esc(C.tr(f.meal))}</i>` : ''}${esc(f.text)}<button data-a="del-food" data-id="${f.id}" aria-label="${tx('删掉：', 'Delete: ')}${esc(f.text)}">×</button></li>`).join('')}</ul>`;
  h += `</section>`;
  const qn = S.homework.filter(x => x.q).length; if (qn) h += `<button class="card line solo" data-a="tab" data-t="hw" data-h="done">${tx(`${qn} 份学校说交了，按时还是迟交要你点一下`, `Classroom shows ${P(qn, 'submission')}. ${qn === 1 ? 'Was it' : 'Were they'} on time?`)}<i>›</i></button>`;
  if (v.weightDue) h += `<button class="card line solo" data-a="sheet" data-s="weight">${tx(`一周没称体重了，称一下`, `Time for a weigh-in`)}<i>›</i></button>`;
  if (v.backupDue) h += `<button class="card line solo" data-a="sheet" data-s="backup">${S.settings.lastBackup ? tx('两周没备份了，花 10 秒存一份', 'No backup in two weeks. It takes 10 seconds') : tx('还没备份过，花 10 秒存一份', 'No backup yet. It takes 10 seconds')}<i>›</i></button>`;
  if (v.nearFull) h += `<button class="card line solo" data-a="sheet" data-s="backup">${tx(`记录快满了（${esc(v.nearFull)}）。满了以后最早的会被清掉，先备份`, `Almost full (${esc(v.nearFull)}). Once it fills up, the oldest entries get cleared, so back up first`)}<i>›</i></button>`;
  return h;
}

// 你点了交了、学校还显示没交的：单独提醒，两个按钮
function gapHtml() { return S.homework.filter(x => x.gap).map(x => { const c = course(x.courseId), u = gcUrl(x); return `<section class="card warn gap"><b>${tx(`学校还显示没交`, `Classroom still shows this as not turned in`)}</b><p>${esc(x.title)}${c ? ' · ' + esc(c.name) : ''}${tx('。你在这里点过“交了”，但 Classroom 里还没有。去确认一下，可能是传了文件没点提交。', '. You marked it as turned in here, but Classroom doesn’t show it yet. Double-check: you may have uploaded a file without tapping “Turn in”.')}</p><div class="acts">${u ? `<a class="btn sm" href="${u}" target="_blank" rel="noopener noreferrer">${tx(`打开 Classroom`, `Open Classroom`)}</a>` : ''}<button class="btn sm ghost" data-a="ack" data-id="${x.id}">${tx(`确实交了`, `I turned it in`)}</button><button class="btn sm ghost" data-a="unsubmit" data-id="${x.id}">${tx(`改回没交</button>`, `Not turned in</button>`)}</div></section>`; }).join(''); }
// 学校来的作业在 Classroom 里的地址（课和作业的编号都认得出才给）
function gcUrl(h) { const c = course(h.courseId), re = /^gc:([A-Za-z0-9_-]{6,40})$/, a = c && re.exec(c.ext), b = re.exec(h.ext || ''); return a && b ? `https://classroom.google.com/c/${a[1]}/a/${b[1]}/details` : ''; }
// 重量表单里每个输入框的名字：跟着动作的名字走（不按第几个），别的页面改了动作顺序也不会对错
const liftKey = n => 'l_' + encodeURIComponent(n).replace(/[^A-Za-z0-9_%-]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());
// 今日动作：点一下算做完。全点完，今天自动算练了一次
function movesHtml(list) { const t = today(), L = S.lifts[t] || {}; return `<div class="goals moves">${list.map(m => { const last = L[m.name] ? null : C.lastLift(S, m.name, t); return `<button class="goal${m.on ? ' on' : ''}" data-a="move" data-n="${esc(m.name)}" aria-pressed="${m.on}"><span>${esc(m.name)}${m.sets || L[m.name] || last ? `<small>${esc([m.sets, L[m.name] ? tx('今天 ', 'Today ') + L[m.name] : last ? tx('上次 ', 'Last ') + last.text : ''].filter(Boolean).join(' · '))}</small>` : ''}</span></button>`; }).join('')}</div>`; }
// 每一餐：今天吃了什么写在右边；下面是这一餐常吃的，点一下就记上
function mealsHtml(foods) {
  return C.MEALS.map(m => { const ate = foods.filter(f => f.meal === m).map(f => f.text), menu = S.settings.menu[m];
    return `<div class="meal"><h3>${C.tr(m)}<span>${ate.length ? esc(ate.join(tx('、', ', '))) : tx('还没记', 'Nothing yet')}</span></h3><div class="chipsrow">${menu.map(x => `<button class="${ate.includes(x) ? 'on' : ''}" data-a="eat" data-m="${m}" data-x="${esc(x)}" aria-pressed="${ate.includes(x)}">${esc(x)}</button>`).join('')}<button class="add" data-a="sheet" data-s="food" data-m="${m}">${tx(`＋ 别的`, `＋ Other`)}</button></div></div>`; }).join('');
}

// ---------- 作业 ----------
function vHw() {
  const n = now(), p = C.pending(S), done = C.doneList(S), r = C.dueStats(S, n, C.addDays(C.ds(n), -29));
  let h = strip() + `<header class="top"><div>${tx(`<h1>作业</h1>`, `<h1>Homework</h1>`)}<p class="lead">${r.n ? tx(`近 30 天到期 ${r.n} 份：<span>按时 ${r.onTime}</span><span>迟交 ${r.late}</span><span${r.owed ? ' class="bad"' : ''}>还欠 ${r.owed}</span>`, `${P(r.n, 'assignment')} due in the last 30 days: <span>${r.onTime} on time</span><span>${r.late} late</span><span${r.owed ? ' class="bad"' : ''}>${r.owed} missing</span>`) : tx('交一份，点一下圆圈', 'Tap the circle when you turn in an assignment')}</p></div><div class="topr"><button class="btn" data-a="sheet" data-s="hw">${tx(`＋ 记作业`, `＋ Add`)}</button></div></header>` + notices();
  if (S.homework.length > 5 || hwQ) h += `<input class="find" type="search" data-q autocomplete="off" enterkeyhint="search" ${tx(`aria-label="搜作业"`, `aria-label="Search homework"`)} placeholder="${tx(`搜作业或课名`, `Search by assignment or class`)}" value="${esc(hwQ)}"><p class="hint keep c" id="nofind" hidden>${tx(`没找到。换个词，或者到“${hwTab === 'todo' ? '交了' : '没交'}”那边看看。`, `No matches. Try another word, or check the “${hwTab === 'todo' ? 'Done' : 'To do'}” tab.`)}</p>`;
  h += `<div class="seg"><button class="${hwTab === 'todo' ? 'on' : ''}" data-a="hwtab" data-t="todo">${tx(`没交 ${p.length}`, `To do ${p.length}`)}</button><button class="${hwTab === 'done' ? 'on' : ''}" data-a="hwtab" data-t="done">${tx(`交了 ${done.length}`, `Done ${done.length}`)}</button></div>`;
  if (hwTab === 'todo') {
    if (!p.length) return h + `<section class="card">${empty('' + tx('没有要交的作业。', 'Nothing to turn in.') + '', '<button class="btn" data-a="sheet" data-s="hw">' + tx('＋ 记作业', '＋ Add') + '</button>')}</section>`;
    const G = [['over', tx('过期了', 'Overdue')], ['today', tx('今天', 'Today')], ['tom', tx('明天', 'Tomorrow')], ['week', tx('这几天', 'Coming up')], ['later', tx('以后', 'Later')]];
    G.forEach(([k, name]) => { const list = p.filter(x => C.hwState(x, n) === k); if (list.length) h += `<section class="card"><div class="ch"><h2 class="${k === 'over' ? 'bad' : ''}">${name}</h2></div>${list.map(x => hwRow(x, n)).join('')}</section>`; });
    if (p.some(x => C.dueTs(x) >= n.getTime())) h += `<button class="card line solo" data-a="sheet" data-s="cal">${tx(`到点让手机提醒：加到手机日历`, `Add to calendar for reminders`)}<i>›</i></button>`;
    return h;
  }
  if (!done.length) return h + `<section class="card">${empty('' + tx('交了的作业会出现在这里。', 'Finished assignments and exams show up here.') + '')}</section>`;
  const todoFirst = done.filter(x => x.q || x.gap), others = done.filter(x => !x.q && !x.gap);
  h += gapHtml() + `<section class="card">` + todoFirst.concat(others.slice(0, 400)).map((x, k) => {
    const c = course(x.courseId), it = C.itemOfHw(S, x.id), ex = x.kind === 'exam';
    return `<div class="row hw done${k >= todoFirst.length + 60 ? ' extra' : ''}" data-k="${esc((x.title + ' ' + (c ? c.name : '')).toLowerCase())}"><span class="ck on"></span><button class="rb" data-a="sheet" data-s="hw" data-id="${x.id}"><b>${ex ? '<i class="tag">' + tx('考试</i>', 'Exam</i>') + '' : ''}${esc(x.title)}</b><span>${c ? esc(c.name) + ' · ' : ''}${x.q ? tx('学校说交了 · 迟没迟？', 'Turned in on Classroom · on time?') : fmtD(x.doneDay) + (ex ? tx('考完', ' · done') : x.late ? tx(' <em class="bad">迟交</em>', ' · <em class="bad">late</em>') : tx(' 按时交', ' · on time'))}</span></button>${x.q ? `<button class="btn sm ghost" data-a="sure" data-id="${x.id}" ${tx(`data-l="0">按时</button>`, `data-l="0">On time</button>`)}<button class="btn sm ghost" data-a="sure" data-id="${x.id}" ${tx(`data-l="1">迟交</button>`, `data-l="1">Late</button>`)}` : it ? `<span class="score">${f1(it.score)}/${f1(it.full)}</span>` : `<button class="btn sm" data-a="sheet" data-s="score" ${tx(`data-id="${x.id}">记分数</button>`, `data-id="${x.id}">Add score</button>`)}`}</div>`;
  }).join('') + `</section>`;
  if (others.length > 60) h += `<p class="hint c">${tx(`平常只列最近 60 份。再往前的 340 份在上面搜得到；更早的在备份里。`, `Showing the latest 60. Search covers your last 400. Older assignments may still be in a backup.`)}</p>`;
  return h;
}

// ---------- GPA ----------
const scaleName = T => T.scale === 'std' ? '' + tx('A、A-、B+ 带加减', 'plus/minus (A, A-, B+ …)') + '' : T.scale === 'simple' ? '' + tx('A、B、C 整档', 'letter grades without +/−') + '' : '' + tx('自己定的算法', 'custom scale') + '';
function vGpa() {
  const g = C.gpa(S), T = S.settings, alt = C.gpa(S, !T.weighted), best = C.bestStep(S), lv = S.courses.some(c => c.level !== 'n'), gp = C.gpaPlan(S), road = gp && !gp.reached;
  let h = strip() + `<header class="top"><div><h1>GPA</h1></div><div class="topr"><button class="btn ghost" data-a="sheet" ${tx(`data-s="gpaset">怎么算</button>`, `data-s="gpaset">Settings</button>`)}<button class="btn" data-a="sheet" data-s="course">${tx(`＋ 课</button>`, `＋ Add class</button>`)}</div></header>` + notices();
  if (!S.courses.length) return h + `<section class="card">${empty('' + tx('加上你的课和现在的分数，就能看到 GPA，还能看到哪门课离升档最近。', 'Add your classes and current grades to see your GPA and which grade is closest to going up.') + '', '<button class="btn" data-a="sheet" data-s="course">' + tx('＋ 加第一门课', '＋ Add your first class') + '</button>')}</section>`;
  // 加权、不加权两个数并排；目标和走势跟着“怎么算”里选的那个（排前面、颜色深的）
  const one = (name, x, main) => `<div class="${main ? 'main' : 'alt'}"><span class="k">${name}</span><div class="num dmw">${dm(x == null ? '—' : f2(x), 'xl')}</div></div>`, WN = tx('加权', 'Weighted'), UN = tx('不加权', 'Unweighted'), duo = T.weighted ? one(WN, g, 1) + one(UN, alt) : one(UN, g, 1) + one(WN, alt);
  h += `<section class="card big"><div class="duo">${duo}</div>${g == null ? '<div class="sub">' + tx('给课填上分数就能算', 'Add grades to see your GPA') + '</div>' : T.target != null ? `<div class="sub">${tx(`${T.weighted ? '加权' : '不加权'}目标 ${f2(T.target)}，${gp.reached ? '达到了' : '还差 ' + f2(Math.max(T.target - g, 0.01))}`, `${T.weighted ? WN : UN} goal ${f2(T.target)}: ${gp.reached ? 'reached' : f2(Math.max(T.target - g, 0.01)) + ' to go'}`)}</div>` : ''}${gpaChart()}${T.target == null && g != null ? '<button class="link" data-a="sheet" data-s="gpaset">' + tx('定个目标，算算要涨哪几门 ›', 'Set a GPA goal ›') + '</button>' : ''}</section>`;
  // 定了目标还没到：列出要涨哪几门、各涨到哪条线。这时不再单独说“离升档最近”，免得两处说法打架
  if (road && gp.can) h += `<section class="card road"><div class="ch"><h2>${tx(`到 ${f2(gp.target)} 要涨的`, `To reach ${f2(gp.target)}`)}</h2><button class="link" data-a="sheet" ${tx(`data-s="gpaset">改目标 ›`, `data-s="gpaset">Change goal ›`)}</button></div>${gp.steps.map(x => { const todo = todoOf(x.course.id).length; return `<div class="row"><button class="rb" data-a="sheet" data-s="course" data-id="${x.course.id}"><b>${esc(x.course.name)}</b><span>${x.only ? `${esc(x.from)} → ${esc(x.letter)}` : `${C.showPct(x.pct)} → ${x.min}${tx('（', ' (')}${esc(x.from)} → ${esc(x.letter)}${tx('）', ')')}`}${todo ? tx(` · ${todo} 项没完成`, ` · ${todo} to do`) : ''}</span></button><span class="grade">${x.only ? `<b>${esc(x.letter)}</b>${tx(`<i>升到</i>`, `<i>goal</i>`)}` : `<b>+${C.showNeed(x.need)}</b>${tx(`<i>分</i>`, `<i>${C.showNeed(x.need) === '1' ? 'pt' : 'pts'}</i>`)}`}</span></div>`; }).join('')}<p class="hint">${tx(gp.est ? `${gp.steps.length > 1 ? `这 ${gp.steps.length} 门都升到` : '这一门升到'}，GPA 预计到 ${f2(gp.g1)}。有的课学校只给等级，不知道离上一档差几分，这里是按两档分数线的差估的一种走法，不一定最省，也没考虑哪门更难涨。` : `${gp.steps.length > 1 ? `这 ${gp.steps.length} 门总评合计涨 ${gp.cost} 分` : '这一门涨到'}，GPA 预计到 ${f2(gp.g1)}。${gp.exact ? '这是合计涨分最少的走法' : '课太多，这是估的一种走法，不一定最省'}，没考虑哪门更难涨。`, gp.est ? `This is one way to reach about ${f2(gp.g1)}. Some classes only have letter grades, so the exact points needed can’t be worked out.` : `${gp.steps.length > 1 ? `Raising these ${gp.steps.length} classes by ${pts(gp.cost)} in total` : 'This change'} would bring your GPA to about ${f2(gp.g1)}. ${gp.exact ? 'This plan takes the fewest extra points overall' : 'With this many classes, this is an estimate, and a smaller increase might also work'}. Some classes may be harder to improve than others.`)}${gp.skipped ? tx(`还没分数的 ${gp.skipped} 门没算进去。`, ` ${gp.skipped === 1 ? '1 class has' : gp.skipped + ' classes have'} no grade yet and ${gp.skipped === 1 ? 'isn’t' : 'aren’t'} included.`) : ''}</p></section>`;
  else if (road) h += `<section class="card road"><div class="ch"><h2>${tx(`到 ${f2(gp.target)} 够不着`, `${f2(gp.target)} is out of reach`)}</h2><button class="link" data-a="sheet" ${tx(`data-s="gpaset">改目标 ›`, `data-s="gpaset">Change goal ›`)}</button></div><div class="mini"><span>${tx(`按现在的课和算法，最高能到`, `Highest possible with your current classes and scale`)}</span><b>${f2(gp.max)}</b></div><p class="hint">${gp.skipped ? `${tx(`还没分数的 ${gp.skipped} 门没算进去，填上以后再看。`, `${gp.skipped === 1 ? '1 class has' : gp.skipped + ' classes have'} no grade yet. Enter ${gp.skipped === 1 ? 'it' : 'them'} and check again.`)}` : T.weighted ? '' : lv ? '' + tx('你有荣誉或 AP 课：如果学校算加权，在“怎么算”里打开。', 'You have honors, AP, or IB classes. If your school uses weighted GPA, turn it on in GPA settings.') + '' : ''}</p></section>`;
  if (best && !road) { const todo = todoOf(best.course.id); h += `<button class="card tip" data-a="sheet" data-s="course" data-id="${best.course.id}"><b>${best.only ? tx('升一档涨得最多', 'Biggest GPA boost') : tx('离升档最近', 'Closest to the next letter grade')}${tx('：', ': ')}${esc(best.course.name)}</b><span>${best.only ? tx(`升一档到 ${esc(best.letter)}`, `Move up to ${art(best.letter)} ${esc(best.letter)}`) : tx(`再涨 ${C.showNeed(best.need)} 分到 ${esc(best.letter)}`, `${pts(C.showNeed(best.need))} from ${art(best.letter)} ${esc(best.letter)}`)}${tx('，', ', ')}GPA ${C.showGain(best.gain)}</span>${todo.length ? `<span>${tx(`这门还有 ${todo.length} 项没完成：`, `${todo.length} still to do in this class: `)}${esc(todo.slice(0, 2).map(x => x.title).join(tx('、', ', ')))}${todo.length > 2 ? tx(' 等', ' & more') : ''}</span>` : ''}</button>`; }
  h += `<section class="card"><div class="ch">${tx(`<h2>各科</h2>`, `<h2>Classes</h2>`)}</div>` + S.courses.map(c => {
    const pct = C.pctOf(S, c), b = pct == null ? null : C.band(S, pct), ns = C.nextStep(S, c), todo = todoOf(c.id).length, only = C.onlyLetter(S, c);
    return `<div class="row"><button class="rb" data-a="sheet" data-s="course" data-id="${c.id}"><b>${esc(c.name)}${c.level !== 'n' && C.guessLevel(c.name) !== c.level ? `<i class="tag r">${C.levelName(c.level)}</i>` : ''}</b><span>${pct == null ? C.letterMiss(S, c) ? `${tx(`学校给的是 ${esc(c.sl)}，现在的算法里没有这一档`, `Your school reports ${esc(c.sl)}, which isn’t on your current scale`)}` : '' + tx('还没有分数，点进去填', 'No grade yet. Tap to add one') + '' : (C.letterMiss(S, c) ? `${tx(`现在的算法里没有 ${esc(c.sl)}，先用你记的分数 · `, `${esc(c.sl)} isn’t on your current scale, so your own scores are used for now · `)}` : '') + [ns && !only ? `${tx(`离 ${esc(ns.letter)} 差 ${C.showNeed(ns.need)} 分`, `${pts(C.showNeed(ns.need))} from ${art(ns.letter)} ${esc(ns.letter)}`)}` : '', todo ? tx(`${todo} 项没完成`, `${todo} to do`) : ''].filter(Boolean).join(' · ')}</span></button>${only ? '' : spark(histOf(c))}${pct == null ? '' : `<span class="grade"><b>${esc(b.letter)}</b>${only ? '' : `<i>${C.showPct(pct)}</i>`}</span>`}</div>`;
  }).join('') + `</section><p class="hint">${tx(`分数以学校系统为准。这里是帮你看差多少、先补哪门。`, `Your school portal has the official grades. Use this to see how close you are and what to work on first.`)}</p><p class="hint">${tx(`现在的算法：${scaleName(T)}。加权是 AP / IB 课 +1，荣誉课 +0.5。目标和走势按${T.weighted ? '加权' : '不加权'}的那个数算，在“怎么算”里改。`, `Current scale: ${scaleName(T)}. Weighted GPA adds 1 point for AP/IB classes and 0.5 for honors (nothing extra for a failing grade). Your goal and the chart use your ${T.weighted ? 'weighted' : 'unweighted'} GPA. Change that in GPA settings.`)}</p><p class="hint">${tx(`各科右边：等级和分数。只有等级的，是学校只给了等级。各科的小曲线是这门课分数的变化。上面大卡里的曲线：GPA 每变一次多一个点，一天最多一个。`, `On the right of each class: letter grade and percentage. If you only see a letter, your school hasn’t provided a percentage. The small line shows how your grade in that class has changed. On the big chart, each point is a day your GPA changed.`)}</p>`;
  return h;
}

// ---------- 身体：健身、体重、饮食 ----------
function vBody() {
  const n = now(), t = C.ds(n), dots = C.weekDots(S, t), w = C.weekStats(S, C.weekStart(t), n), ws = S.weights, lastW = ws[ws.length - 1];
  let h = strip() + `<header class="top"><div>${tx(`<h1>身体</h1>`, `<h1>Fitness</h1>`)}<p class="lead">${tx(`本周练了 ${w.workouts} 次${w.target ? `，目标 ${w.target} 次` : ''}`, `${P(w.workouts, 'workout')} this week${w.target ? `, goal ${w.target}` : ''}`)}</p></div><div class="topr"><button class="btn" data-a="sheet" data-s="workout">${tx(`＋ 练了`, `＋ Workout`)}</button></div></header>` + notices();
  h += `<section class="card"><div class="ch">${tx(`<h2>这一周</h2>`, `<h2>This week</h2>`)}<button class="link" data-a="sheet" data-s="plan">${w.target ? tx('改计划', 'Edit plan') : tx('定个目标', 'Set a goal')} ›</button></div><div class="dots">${dots.map((d, i) => `<div class="dot${d.done ? ' on' : ''}${d.today ? ' today' : ''}${d.plan && !d.done && d.past ? ' miss' : ''}"><span>${wd1(i)}</span><i>${d.done ? '✓' : ''}</i><em>${esc(C.tr(d.plan)) || tx('休', 'Rest')}</em></div>`).join('')}</div></section>`;
  const rt = S.settings.routine[C.dow(t)].map(m => ({ name: m.name, sets: m.sets, on: (S.moves[t] || []).includes(m.name) }));
  h += `<section class="card"><div class="ch">${tx(`<h2>今日动作`, `<h2>Today’s exercises`)}${rt.length ? `<small>${rt.filter(m => m.on).length}/${rt.length}</small>` : ''}</h2><button class="link" data-a="sheet" data-s="routine">${S.settings.routine.some(r => r.length) ? tx('改动作', 'Edit') : tx('填动作', 'Add')} ›</button></div>${rt.length ? movesHtml(rt) + '<p class="hint">' + tx('做完一个点一个。全点完，今天自动算练了一次。', 'Tap each one as you finish it. Complete them all to log today’s workout automatically.') + '</p><button class="link" data-a="sheet" data-s="lift">' + tx('记今天做了多少 ›', 'Log weights & reps ›') + '</button>' : empty(S.settings.routine.some(r => r.length) ? '' + tx('今天没排动作。', 'Nothing planned for today.') + '' : '' + tx('把每天要做的动作填进来，以后每天打开就是当天的安排。', 'Add your exercises for each day, and the day’s plan shows up whenever you open the app.') + '', S.settings.routine.some(r => r.length) ? '' : '<button class="btn sm" data-a="sheet" ' + tx('data-s="routine">填动作</button>', 'data-s="routine">Add exercises</button>') + '')}</section>`;
  const rec = S.workouts.slice().sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : 0).slice(0, 8), woRow = x => `<div class="row"><button class="rb" data-a="sheet" data-s="workout" data-id="${x.id}"><b>${esc(C.tr(x.type))}</b><span>${tx(`${fmtD(x.date)} ${wd(C.dow(x.date))}`, `${wd(C.dow(x.date))}, ${fmtD(x.date)}`)}${x.minutes ? ' · ' + x.minutes + tx(' 分钟', ' min') : ''}${x.note ? ' · ' + esc(x.note) : ''}</span></button></div>`;
  h += `<section class="card"><div class="ch">${tx(`<h2>最近训练</h2>`, `<h2>Recent workouts</h2>`)}<span class="muted">${tx(`共 ${S.workouts.length} 次`, `${S.workouts.length} total`)}</span></div>${rec.length ? rec.slice(0, 3).map(woRow).join('') + (rec.length > 3 ? `<details><summary>${tx(`再看 ${rec.length - 3} 次`, `${rec.length - 3} more`)}</summary>${rec.slice(3).map(woRow).join('')}</details>` : '') : empty('' + tx('还没有训练记录。', 'No workouts logged yet.') + '')}</section>`;
  h += `<section class="card"><div class="ch">${tx(`<h2>体重</h2>`, `<h2>Weight</h2>`)}<button class="link" data-a="sheet" data-s="weight">${tx(`＋ 记体重`, `＋ Log weight`)}</button></div>${lastW ? `<div class="wrow"><div class="num sm">${lastW.kg}<small> kg</small></div><div class="sub">${fmtD(lastW.date)}${ws.length > 1 ? tx(` · 比第一次 ${lastW.kg - ws[0].kg > 0 ? '+' : ''}${f1(lastW.kg - ws[0].kg)}`, ` · ${lastW.kg - ws[0].kg > 0 ? '+' : ''}${f1(lastW.kg - ws[0].kg)} since first entry`) : ''}</div></div>${spark(ws.slice(-30).map(x => x.kg), 'b')}<details><summary>${tx(`最近 ${Math.min(ws.length, 30)} 条`, `${ws.length === 1 ? 'Latest entry' : `Last ${Math.min(ws.length, 30)} entries`}`)}</summary>${ws.slice().reverse().slice(0, 30).map(x => `<div class="mini"><span>${fmtD(x.date)}</span><b>${x.kg} kg</b><button data-a="del-weight" data-d="${x.date}" aria-label="${tx(`删掉 ${fmtD(x.date)} 的体重`, `Delete weight for ${fmtD(x.date)}`)}">×</button></div>`).join('')}</details>` : empty('' + tx('想看体重变化，就偶尔记一下。', 'Log your weight now and then to see the trend.') + '')}</section>`;
  const G = S.settings.goals;
  h += `<section class="card"><div class="ch">${tx(`<h2>今天吃了什么</h2>`, `<h2>What you ate today</h2>`)}<button class="link" data-a="sheet" data-s="menu">${tx(`改常吃的 ›`, `Edit favorites ›`)}</button></div>${mealsHtml((S.diet[t] || { foods: [] }).foods)}</section><section class="card"><div class="ch"><h2>${tx(`饮食 · 最近 7 天`, `Food · last 7 days`)}</h2><button class="link" data-a="sheet" ${tx(`data-s="goals">改目标 ›`, `data-s="goals">Edit goals ›`)}</button></div>`;
  h += `<div class="grid7">` + [6, 5, 4, 3, 2, 1, 0].map(i => { const d = C.addDays(t, -i), x = S.diet[d], k = G.length ? C.dietCount(S, d, t) : x ? x.foods.length : 0, full = G.length && x && x.full; return `<button class="${full ? 'full' : k ? 'part' : ''}" data-a="sheet" data-s="day" data-id="${d}" ${tx(`aria-label="${fmtD(d)} 吃了什么"`, `aria-label="What you ate on ${fmtD(d)}"`)}><span>${i ? wd1(C.dow(d)) : tx('今', wd1(C.dow(d)))}</span><b>${full ? '✓' : k || '·'}</b></button>`; }).join('') + `</div><p class="hint">${G.length ? tx('✓ 是当天目标全做到，数字是做到几项。', '✓ means you met every goal that day. A number shows how many you met. ') : tx('数字是那天记了几样吃的。', 'Numbers show how many foods you logged that day. ')}${tx('点某一天，看那天具体吃了什么。', 'Tap a day to see what you ate.')}</p>`;
  if (!G.length) h += empty('' + tx('没有设饮食目标。', 'No food goals set.') + '', '<button class="btn sm" data-a="sheet" ' + tx('data-s="goals">去设</button>', 'data-s="goals">Set goals</button>') + '');
  return h + `</section>`;
}

// ---------- 进度：像软件更新记录一样，一周一版 ----------
function vLog() {
  const n = now(), rel = C.releases(S, n), t = C.totals(S, n), SY = { star: '★', win: '✎', add: '＋', up: '↑', fix: '！', note: '·' };
  let h = strip() + `<header class="top"><div>${tx(`<h1>进度</h1>`, `<h1>Progress</h1>`)}</div><div class="topr"><button class="btn ghost" data-a="sheet" ${tx(`data-s="settings">设置</button>`, `data-s="settings">Settings</button>`)}<button class="btn" data-a="sheet" data-s="win">${tx(`＋ 写一条</button>`, `＋ Add a win</button>`)}</div></header>` + notices();
  h += `<section class="card"><div class="cells">${cell(t.streak, tx('连续天数', 'Streak'))}${cell(t.days, tx('有记录的天', 'Days logged'))}${cell(t.due ? Math.round(t.onTime / t.due * 100) + '%' : '—', tx('按时率', 'On time'))}${cell(t.workouts, tx('训练次数', 'Workouts'))}</div></section>`;
  { const w0 = C.weekStart(C.ds(n)), a = C.weekStats(S, w0, n), b = C.weekStats(S, C.addDays(w0, -7), n), row = (name, x, y, unit) => `<div class="mini cmp"><span>${name}</span><b>${x}${unit}${x > y ? ' ↑' : ''}</b><i>${y}${unit}</i></div>`;
    if (C.diffDays(C.ds(n), S.created) >= 7 && (a.due || b.due || a.workouts || b.workouts || a.dietFull || b.dietFull)) h += `<section class="card"><div class="ch">${tx(`<h2>这周和上周比</h2>`, `<h2>This week vs. last</h2>`)}</div><div class="mini cmp head"><span></span>${tx(`<b>这周</b><i>上周</i>`, `<b>This week</b><i>Last week</i>`)}</div>${row(tx('按时交', 'On time'), a.onTime, b.onTime, tx(' 份', ''))}${row(tx('训练', 'Workouts'), a.workouts, b.workouts, tx(' 次', ''))}${row(tx('训练时长', 'Workout time'), a.minutes, b.minutes, tx(' 分', ' min'))}${row(tx('饮食全达标', 'Food goals met'), a.dietFull, b.dietFull, tx(' 天', ' d'))}</section>`; }
  h += rel.slice(0, 60).map(r => `<section class="card rel${r.cur ? ' cur' : ''}"><div class="ch"><h2>${r.ver}<small>${fmtD(r.start)}–${fmtD(r.end)}</small></h2>${r.cur ? '<span class="badge now">' + tx('进行中</span>', 'In progress</span>') + '' : r.clean ? '<span class="badge ok">' + tx('稳定版</span>', 'Stable</span>') + '' : ''}</div>${r.title ? `<p class="rt">${esc(r.title)}</p>` : ''}${r.lines.length ? `<ul>${r.lines.map(l => `<li class="${l.kind}"><i>${SY[l.kind]}</i>${esc(l.text)}</li>`).join('')}</ul>` : `<p class="muted">${r.cur ? tx('这周的第一条，等你来写。', 'Nothing logged yet this week.') : tx('这一周没有记录。', 'Nothing logged this week.')}</p>`}</section>`).join('');
  return h + `<p class="hint c">${tx(`＋ 做到的　↑ 进步　★ 里程碑　✎ 自己写的　！ 要补的<br>稳定版：这一周有做到的事，而且没有要补的。<br>按时率：已经到期的作业里按时交的占多少，还欠着的也算进去。`, `＋ done · ↑ improved · ★ milestone · ✎ your own note · ！ needs attention<br>Stable: a week where you got something done and nothing needs attention.<br>On time: the percentage of assignments turned in on time, counting only deadlines that have passed. Missing ones count against it.`)}</p>`;
}

// ---------- 弹出的表单 ----------
const field = (label, html) => `<label class="f"><span>${label}</span>${html}</label>`;
const SH = {
  quick: () => [tx('记一笔', 'Quick add'), `<div class="qgrid">${[['hw', tx('作业', 'Homework'), tx('要交的', 'Something due')], ['exam', tx('考试', 'Exam'), tx('哪天考', 'Test or quiz date')], ['workout', tx('练了', 'Workout'), tx('记训练', 'Log a session')], ['food', tx('吃了', 'Food'), tx('记一口', 'Log what you ate')], ['score', tx('分数', 'Score'), tx('出分了', 'Got a grade back')], ['weight', tx('体重', 'Weight'), tx('称了', 'Weighed in')]].map(([s, a, b]) => `<button data-a="sheet" data-s="${s}"><b>${a}</b><span>${b}</span></button>`).join('')}</div>`],
  exam: d => SH.hw(Object.assign({ kind: 'exam' }, d)),
  hw(d) {
    const h = d.id ? S.homework.find(x => x.id === d.id) : null, t = today(), keep = d.keep || {};
    if (d.id && !h) return null;
    const kind = h ? h.kind : d.kind || 'hw', cid = h ? h.courseId : keep.courseId || '', due = h ? h.due : keep.due || C.addDays(t, 1), ex = kind === 'exam', it = h ? C.itemOfHw(S, h.id) : null;
    const m = h ? h.mins : null, pr = h && ex ? h.prep : 3, ML = tx([[15, '15 分'], [30, '30 分'], [45, '45 分'], [60, '1 小时'], [90, '1.5 小时'], [120, '2 小时']], [[15, '15 min'], [30, '30 min'], [45, '45 min'], [60, '1 hr'], [90, '1.5 hr'], [120, '2 hr']]), PL = tx([[0, '不用'], [1, '1 天'], [3, '3 天'], [5, '5 天'], [7, '7 天']], [[0, 'None'], [1, '1 day'], [3, '3 days'], [5, '5 days'], [7, '7 days']]);
    const m2 = m != null && !ML.some(x => x[0] === m) ? m : '', p2 = PL.some(x => x[0] === pr) ? '' : pr; // 不在快捷选项里的：写在“自己写”的框里
    const days = [0, 1, 2, 3, 4, 5, 6].map(i => { const v = C.addDays(t, i); return [v, i < 3 ? [tx('今天', 'Today'), tx('明天', 'Tomorrow'), tx('后天', wd(C.dow(v)))][i] : wd(C.dow(v))]; }), inQ = days.some(x => x[0] === due);
    let b = `<form data-f="hw"><input type="hidden" name="id" value="${h ? h.id : ''}">
      <div class="chips k">${chip('kind', 'hw', tx('作业', 'Homework'), !ex)}${chip('kind', 'exam', tx('考试', 'Exam'), ex)}</div>
      ${field(tx('内容', 'Title'), `<input name="title" maxlength="60" required autocomplete="off" enterkeyhint="done" placeholder="${tx(`比如：练习册 P12–15`, `e.g. Workbook pp. 12–15`)}" value="${h ? esc(h.title) : ''}" ${h ? '' : 'autofocus'}>`)}
      <div class="f"><span>${tx('哪门课', 'Class')}${it ? tx('（记过分数，分数会跟着换课）', ' (the score will move too)') : ''}</span><div class="chips row1">${S.courses.map(c => chip('course', c.id, c.name, c.id === cid)).join('')}${it ? '' : chip('course', '', tx('不选', 'None'), !cid)}</div><input name="newCourse" maxlength="24" autocomplete="off" placeholder="${tx(`或者写一门新课的名字`, `Or type a new class name`)}"></div>
      <div class="f"><span id="duelab">${ex ? tx('哪天考', 'Exam date') : tx('哪天交', 'Due date')}</span><div class="chips">${days.map(([v, l]) => chip('dueq', v, l, v === due)).join('')}</div><input type="date" name="due" value="${inQ ? '' : due}" ${tx(`aria-label="其他日期"`, `aria-label="Another date"`)}></div>
      <div class="f"><span id="minlab">${ex ? tx('每天复习多久', 'Study time per day') : tx('大概要做多久', 'Estimated time')}</span><div class="chips">${ML.map(([v, l]) => chip('mins', String(v), l, m === v)).join('')}${chip('mins', '', tx('没想好', 'Not sure'), m == null)}</div></div>
      <div class="f" id="prepf"${ex ? '' : ' hidden'}>${tx(`<span>提前几天开始复习</span>`, `<span>When to start studying</span>`)}<div class="chips">${PL.map(([v, l]) => chip('prep', String(v), l, pr === v)).join('')}</div></div>
      <details${(h && (h.time || h.note)) || m2 !== '' || p2 !== '' ? ' open' : ''}><summary>${tx(`几点、备注、别的时长（可不填）`, `More options`)}</summary>${field(tx('几点（不填就是当天结束前）', 'Time (optional)'), `<input type="time" name="time" value="${h ? h.time : ''}">`)}${field(tx('要多久，自己写（分钟，最多 600）', 'Custom duration (minutes, up to 600)'), `<input type="number" inputmode="numeric" name="mins2" value="${m2}">`)}<label class="f" id="prep2f"${ex ? '' : ' hidden'}><span>${tx(`提前几天复习，自己写（最多 14）`, `Days to study in advance (up to 14)`)}</span><input type="number" inputmode="numeric" name="prep2" value="${p2}"></label>${field(tx('备注', 'Notes'), `<input name="note" maxlength="200" autocomplete="off" value="${h ? esc(h.note) : ''}">`)}</details>
      <div class="acts"><button class="btn big" value="save"${tx(`>保存</button>`, `>Save</button>`)}${h ? '' : '<button class="btn big ghost" value="more">' + tx('保存，再记一份', 'Save & add another') + '</button>'}</div></form>`;
    if (h) b += `<div class="acts sub">${gcUrl(h) ? `<a class="btn ghost" href="${gcUrl(h)}" target="_blank" rel="noopener noreferrer">${tx(`在 Classroom 里打开`, `Open in Classroom`)}</a>` : ''}${h.done ? `<button class="btn ghost" data-a="reopen" data-id="${h.id}">${tx(`改回没交</button>`, `${h.kind === 'exam' ? 'Mark as not done' : 'Mark as not turned in'}</button>`)}` : ''}<button class="btn ghost bad" data-a="del-hw" data-id="${h.id}"${tx(`>删掉</button>`, `>Delete</button>`)}</div>`;
    return [h ? tx('改一下', 'Edit') : ex ? tx('记考试', 'Add exam') : tx('记作业', 'Add homework'), b];
  },
  // 今晚做什么：按先后排好，每一件几点开始
  tonight() {
    const n = now(), tn = C.tonight(S, n), E = S.settings.endAt;
    const m0 = tn.miss[0], fin = C.when(tn.finish, n), finA = C.when(tn.finish, n, 1); /* finA：英文句子里用，带 at */
    let say = tx(`最晚 ${C.when(tn.start, n)} 开始，${fin} 做完。`, `Start by ${C.when(tn.start, n)} to finish ${finA}.`);
    if (tn.late) say = (m0 ? `<b class="bad">${tx(`${esc(m0.h.title)} ${C.when(m0.due, n)} 截止，现在开始做也要晚 ${C.durText(m0.miss)}。${tn.miss.length > 1 ? `另外还有 ${tn.miss.length - 1} 件也赶不上。` : ''}`, `${esc(m0.h.title)} is due ${C.when(m0.due, n, 1)}. Even starting now, you’ll be ${C.durText(m0.miss)} late.${tn.miss.length > 1 ? ` You’ll also miss ${P(tn.miss.length - 1, 'other deadline')}.` : ''} `)}</b>` : '') + (tn.overEnd ? tx(`${n.getTime() > tn.end ? `已经过了 ${E}` : `${E} 前做不完`}。现在开始，要做到 ${fin}。`, `${n.getTime() > tn.end ? `It’s already past ${C.tm(E)}` : `You won’t finish by ${C.tm(E)}`}. Starting now, you’ll finish ${finA}.`) : tx(`现在开始，${fin} 全部做完。`, `Start now and you’ll finish everything ${finA.replace(/^at /, 'by ')}.`));
    let b = tn.items.length ? `<p class="p">${tx(`一共约 ${C.durText(tn.total)}。`, `About ${C.durText(tn.total)} total. `)}${say}${tn.items.some(x => !x.rev && x.h.ext) ? tx('学校的作业先在 Classroom 里交了再点圆圈。', ' Turn in school assignments in Classroom first, then tap the circle.') : ''}</p>${tn.items.map(x => `<div class="mini pl"><button class="ck" data-a="${x.rev ? 'rev' : 'done'}" data-set="1" data-id="${x.h.id}" aria-label="${tx(`${x.rev ? '今天复习过了' : '交了'}：${esc(x.h.title)}`, `Mark ${esc(x.h.title)} as ${x.rev ? 'studied today' : 'turned in'}`)}"></button><i>${C.when(x.at, n)}</i><button class="t" data-a="sheet" data-s="hw" data-id="${x.h.id}">${x.rev ? '' + tx('<i class="tag">复习</i>', '<i class="tag">Study</i>') + '' : x.over ? '' + tx('<i class="tag">过期</i>', '<i class="tag">Overdue</i>') + '' : ''}${esc(x.h.title)}${x.due != null && (x.h.time || x.miss) ? `<small class="${x.miss ? 'bad' : ''}">${tx(`${C.when(x.due, n)} 截止</small>`, `due ${C.when(x.due, n)}</small>`)}` : ''}</button><b>${x.guess ? tx('约 ', '~') : ''}${C.durText(x.mins)}</b></div>`).join('')}<p class="hint">${tx('做完一件点一下圆圈，后面的时间会重新排。', 'Tap the circle as you finish each task, and the rest gets rescheduled.')}${tn.guess ? tx(`有 ${tn.guess} 件没填要多久，先按每件 ${C.GUESS} 分钟算，点名字进去可以填。`, ` ${P(tn.guess, 'task')} ${tn.guess === 1 ? 'has' : 'have'} no time estimate, so we’ve allowed ${C.GUESS} minutes each. Tap a name to set one.`) : ''}</p>` : '<p class="p">' + tx('今晚没有一定要做的。', 'You’re all set for tonight.') + '</p>';
    b += `<form data-f="endat">${field(tx('每天几点前做完', 'Daily finish time'), `<input type="time" name="endAt" required value="${E}">`)}<div class="acts"><button class="btn"${tx(`>保存</button>`, `>Save</button>`)}</div></form>`;
    return [tx('今晚做什么', 'Tonight’s plan'), b];
  },
  // 加到手机日历
  cal() { const r = C.toIcs(S, now()); return [tx('加到手机日历', 'Add to calendar'), r.n ? `<p class="p">${tx(`把还没到期的 ${r.n} 项作业和考试做成一个日历文件。下载后用日历打开，确认加进去了，再看一眼提醒在不在。`, `This creates a calendar file with ${P(r.n, 'upcoming event')}. Open it in your calendar app, make sure everything was added, and check that the reminders are there.`)}</p><details><summary>${tx(`几点提醒、要注意什么`, `How reminders work`)}</summary><p class="hint">${tx(`每一项前一晚 8 点提醒。写了钟点的，提前 2 小时再提醒；没写钟点的，当天早上 7 点再提醒。`, `You’ll get a reminder at 8 PM the night before. If it has a set time, you also get a reminder 2 hours before; if not, another at 7 AM that day.`)}</p><p class="hint">${tx(`文件在这台设备上生成，不传到网上。里面有课名、作业标题和备注；你的日历要是会同步到云端，这些也会跟着去。`, `The file is made on this device and never uploaded. It includes class names, titles, and notes. If your calendar syncs to the cloud, those go with it.`)}</p><p class="hint">${tx(`作业改了日期、交了以后，日历里那条不会跟着变。重复导入可能出现重复的。`, `Calendar entries won’t update when you change a date or turn something in. Importing again may create duplicates.`)}</p></details><div class="acts"><button class="btn big" data-a="ics">${tx(`生成日历文件`, `Create calendar file`)}</button></div>` : '<p class="p">' + tx('现在没有还没到期的作业或考试。', 'No upcoming assignments or exams right now.') + '</p>']; },
  late(d) { const h = S.homework.find(x => x.id === d.id); return h ? [tx('是按时交的吗？', 'Was it on time?'), `<p class="p">${tx(`“${esc(h.title)}”的截止时间已经过了。`, `The deadline for “${esc(h.title)}” has passed.`)}</p><div class="acts"><button class="btn big" data-a="late" data-id="${h.id}" data-v="0">${tx(`按时交了，现在才点`, `I turned it in on time`)}</button><button class="btn big ghost" data-a="late" data-id="${h.id}" data-v="1">${tx(`迟交了</button>`, `I turned it in late</button>`)}</div>`] : null; },
  score(d) {
    const h = d.id ? S.homework.find(x => x.id === d.id) : null, cid = h ? h.courseId : d.cid || '', fixed = course(cid);
    if (d.id && (!h || C.itemOfHw(S, h.id))) return null;
    return [tx('记分数', 'Add score'), `<form data-f="score"><input type="hidden" name="hwId" value="${h ? h.id : ''}">
      ${field(tx('是什么', 'Name'), `<input name="name" maxlength="40" required autocomplete="off" value="${h ? esc(h.title) : ''}" placeholder="${tx(`比如：第三章小测`, `e.g. Chapter 3 quiz`)}" ${h || fixed ? '' : 'autofocus'}>`)}
      ${fixed ? `<input type="hidden" name="course" value="${fixed.id}"><p class="p">${tx(`记到“${esc(fixed.name)}”里。`, `Class: ${esc(fixed.name)}`)}</p>` : `<div class="f">${tx(`<span>哪门课</span>`, `<span>Class</span>`)}<div class="chips">${S.courses.map((c, i) => chip('course', c.id, c.name, !i)).join('')}</div>${S.courses.length ? '' : '<input name="newCourse" maxlength="24" autocomplete="off" required ' + tx('placeholder="写课的名字"', 'placeholder="Class name"') + '>'}</div>`}
      <div class="two">${field(tx('得分', 'Score'), `<input name="score" inputmode="decimal" required autocomplete="off" ${h ? 'autofocus' : ''}>`)}${field(tx('满分', 'Out of'), `<input name="full" inputmode="decimal" value="100" required autocomplete="off">`)}</div>
      <div class="acts"><button class="btn big"${tx(`>保存</button>`, `>Save</button>`)}</div></form>`];
  },
  course(d) {
    const c = d.id ? course(d.id) : null; if (d.id && !c) return null;
    const auto = c ? C.coursePct(c, true) : null;
    const FNAME = field(tx('课名', 'Class name'), `<input name="name" maxlength="24" required autocomplete="off" value="${c ? esc(c.name) : ''}" ${c ? '' : 'autofocus'} ${tx(`placeholder="比如：数学">`, `placeholder="e.g. Algebra II">`)}`), FCRED = field(tx('学分', 'Credits'), `<input name="credits" inputmode="decimal" value="${c ? c.credits : 1}" autocomplete="off">`), FGRADE = field(tx('学校显示的总评', 'Overall grade (%)'), `<input name="grade" inputmode="decimal" autocomplete="off" value="${c && c.grade != null ? c.grade : ''}" placeholder="${c && C.onlyLetter(S, c) ? tx('学校：', 'School: ') + esc(c.sl) : c && c.sg != null ? tx('学校：', 'School: ') + C.showPct(c.sg) : auto != null ? tx('自动算：', 'Calculated: ') + C.showPct(auto) : tx('比如 88', 'e.g. 88')}">`), HINT = c && C.onlyLetter(S, c) ? tx(`现在用的是从学校读到的等级 ${esc(c.sl)}（学校只给等级，不给百分数）。${auto != null ? `你自己记的分数算出来是 ${C.showPct(auto)}，只作参考。` : ''}上面填了百分数，就改用你填的。`, `Using the letter grade from school: ${esc(c.sl)} (the school reports letters only, no percentage). ${auto != null ? `Your logged scores come to ${C.showPct(auto)}%, for reference only. ` : ''}Enter a percentage above to override it.`) : c && c.grade == null && c.sg != null ? tx(`现在用的是从学校读到的总评 ${C.showPct(c.sg)}。${auto != null ? `你自己记的分数算出来是 ${C.showPct(auto)}，只作参考。` : ''}上面填了数，就改用你填的。`, `Using your school’s grade: ${C.showPct(c.sg)}%. ${auto != null ? `Your logged scores come to ${C.showPct(auto)}%, for reference only. ` : ''}Enter a number above to use yours instead.`) : c && c.grade != null && c.sl && C.onlyLetter(S, Object.assign({}, c, { grade: null })) ? `${tx(`现在用的是你填的总评。清空的话，改用学校给的等级 ${esc(c.sl)}，自己记的分数只作参考。`, `Using the grade you entered. Clear it to go back to the school’s letter grade, ${esc(c.sl)}. Your own scores are for reference only.`)}` : c && c.grade != null && c.sg != null ? `${tx(`现在用的是你填的总评。清空的话，改用从学校读到的 ${C.showPct(c.sg)}。`, `Using the grade you entered. Clear this field to use your school’s grade of ${C.showPct(c.sg)}%.`)}` : c && c.grade != null && c.items.length ? '' + tx('现在用的是你填的总评，新记的分数不会改变它。想让它自动算，就把总评清空。', 'Using the grade you entered, so new scores won’t change it. Clear it to have the grade calculated automatically.') + '' : '' + tx('总评照学校系统填最准（百分制）。还没出分就先空着。不填的话，用下面记的分数算：得分加起来 ÷ 满分加起来。', 'Copying the percentage from your school’s system is most accurate. Leave it blank if there’s no grade yet, and it’s calculated from the scores below: total points earned ÷ total points possible.') + '', FLEVEL = `<div class="f"><span>${tx('类型', 'Type')}</span><div class="chips">${Object.keys(C.LEVELS).map(k => chip('level', k, C.levelName(k), (c ? c.level : 'n') === k)).join('')}</div></div>`;
    let b = `<form data-f="course"><input type="hidden" name="id" value="${c ? c.id : ''}">
      ${c ? `${FGRADE}<p class="hint">${HINT}</p><details${d.draft ? ' open' : ''}><summary>${tx(`改课名、学分、类型`, `Edit name, credits, type`)}</summary>${FNAME}${FCRED}${FLEVEL}</details>` : `${FNAME}<div class="two">${FCRED}${FGRADE}</div><p class="hint">${HINT}</p>${FLEVEL}`}
      <div class="acts"><button class="btn big"${tx(`>保存</button>`, `>Save</button>`)}</div></form>`;
    if (c) {
      const todo = todoOf(c.id);
      if (todo.length) b += `${tx(`<h3>这门还没完成的</h3>`, `<h3>Still to do in this class</h3>`)}${todo.slice(0, 5).map(x => `<button class="mini" data-a="sheet" data-s="hw" data-id="${x.id}"><span>${x.kind === 'exam' ? '<i class="tag">' + tx('考试</i>', 'Exam</i>') + '' : ''}${esc(x.title)}</span><b>${dueLabel(x, now())}</b><i>›</i></button>`).join('')}`;
      { const u = [50, 100].map(f => [f, C.upNeed(S, c, f)]).filter(x => x[1]); if (u.length) b += `<h3>${tx(`想升到 ${esc(u[0][1].letter)}`, `To get ${art(u[0][1].letter)} ${esc(u[0][1].letter)}`)}</h3>${u.map(([f, x]) => `<div class="mini"><span>${tx(`下一次满分 ${f}`, `Next assignment worth ${f} points`)}</span><b>${x.can ? tx(`至少 ${f1(x.need)} 分`, `at least ${f1(x.need)}`) : tx('一次够不着', 'not possible in one go')}</b></div>`).join('')}<p class="hint top">${tx(`按你记的分数算（得分加起来 ÷ 满分加起来）。学校要是分类别加权，会有出入。`, `Based on the scores you logged (total earned ÷ total possible). If your school weights categories, the real number may differ.`)}</p>`; }
      b += `<h3>${tx('记过的分数', 'Scores')}${auto != null ? tx(`（合起来 ${C.showPct(auto)}）`, ` (${C.showPct(auto)} overall)`) : ''}</h3>${c.items.length ? c.items.slice().reverse().map(i => `<div class="mini"><span>${esc(i.name)}</span><b>${f1(i.score)}/${f1(i.full)}</b><button data-a="del-item" data-id="${i.id}" data-c="${c.id}" ${tx(`aria-label="删掉分数：${esc(i.name)}"`, `aria-label="Delete score: ${esc(i.name)}"`)}>×</button></div>`).join('') : '' + tx('<p class="muted">还没有。</p>', '<p class="muted">None yet.</p>') + ''}
      <div class="acts sub"><button class="btn ghost" data-a="sheet" data-s="score" data-cid="${c.id}">${tx(`＋ 记一个分数`, `＋ Add a score`)}</button><button class="btn ghost bad" data-a="del-course" data-id="${c.id}">${tx(`删掉这门课</button>`, `Delete this class</button>`)}</div>`;
    }
    return [c ? esc(c.name) : tx('加一门课', 'Add a class'), b];
  },
  gpaset() {
    const T = S.settings, text = (T.bands || C.bands(S)).map(r => r.join(' ')).join('\n'); // 以前自己定过的，换走再换回来还在
    return [tx('GPA 怎么算', 'GPA settings'), `<form data-f="gpaset">
      <div class="f">${tx(`<span>分数换绩点</span>`, `<span>Grading scale</span>`)}<div class="chips col">${chip('scale', 'std', '' + tx('A、A-、B+ 带加减（93 A，90 A-，87 B+ …）', 'Plus/minus (93 A, 90 A-, 87 B+ …)') + '', T.scale === 'std')}${chip('scale', 'simple', '' + tx('A、B、C 整档（90 A，80 B，70 C，60 D）', 'Whole letters only (90 A, 80 B, 70 C, 60 D)') + '', T.scale === 'simple')}${chip('scale', 'custom', '' + tx('自己定（学校不一样时用）', 'Custom (if your school’s scale is different)') + '', T.scale === 'custom')}</div></div>
      <div class="f" id="custom" ${T.scale === 'custom' ? '' : 'hidden'}><span>${tx(`每行写：最低分 等级 绩点（最多 ${C.MAX.bands} 行）`, `One per line: minimum score, letter, grade points (up to ${C.MAX.bands} lines)`)}</span><textarea name="bands" rows="7" spellcheck="false">${esc(text)}</textarea></div>
      <label class="check"><input type="checkbox" name="weighted" ${T.weighted ? 'checked' : ''}><span>${tx(`目标和走势按加权算（AP / IB +1，荣誉 +0.5）`, `Use weighted GPA for your goal and chart (AP/IB +1, honors +0.5)`)}</span></label>
      ${field(tx('目标 GPA（可不填）', 'GPA goal (optional)'), `<input name="target" inputmode="decimal" autocomplete="off" value="${T.target != null ? T.target : ''}" ${tx(`placeholder="比如 3.7"`, `placeholder="e.g. 3.7"`)}>`)}
      <p class="hint">${tx(`换算法或加减课以后，GPA 会从新的数重新算起，不算进步也不算退步。`, `After you change the scale or add or drop a class, your GPA chart starts over from the new number. It won’t count as a gain or a drop.`)}</p>
      <div class="acts"><button class="btn big"${tx(`>保存</button>`, `>Save</button>`)}</div></form>`];
  },
  workout(d) {
    const w = d.id ? S.workouts.find(x => x.id === d.id) : null, t = today(); if (d.id && !w) return null;
    const types = [...new Set([S.settings.plan[C.dow(t)], ...S.settings.plan, ...S.workouts.slice(-12).reverse().map(x => x.type), '力量', '跑步', '打球', '拉伸'].filter(Boolean) /* 存的是这几个固定的词，英文界面上显示成英文 */)].slice(0, 8), cur = w ? w.type : types[0];
    if (w && !types.includes(cur)) types.unshift(cur);
    const picked = d.draft && d.draft.type; if (picked && !types.includes(picked)) types.unshift(picked); // 表单重画时，刚才选着的那个快捷项要是已经不在前八个里，也给它留个位置
    return [w ? tx('改训练', 'Edit workout') : tx('练了什么', 'Log a workout'), `<form data-f="workout"><input type="hidden" name="id" value="${w ? w.id : ''}">
      <div class="f"><span>${tx('练的', 'Type')}</span><div class="chips">${types.map(x => chip('type', x, C.tr(x), x === cur)).join('')}</div><input name="type2" maxlength="24" autocomplete="off" ${tx(`placeholder="或者自己写"`, `placeholder="Or type your own"`)}></div>
      <div class="f"><span>${tx('多久（可不填）', 'Duration (optional)')}</span><div class="chips">${[20, 30, 45, 60, 90].map(m => chip('minq', m, m + tx(' 分钟', ' min'), w && w.minutes === m)).join('')}</div><input name="minutes" inputmode="numeric" autocomplete="off" ${tx(`placeholder="其他分钟数"`, `placeholder="Other (minutes)"`)} value="${w && w.minutes && ![20, 30, 45, 60, 90].includes(w.minutes) ? w.minutes : ''}"></div>
      ${field(tx('备注（可不填）', 'Notes (optional)'), `<input name="note" maxlength="200" autocomplete="off" value="${w ? esc(w.note) : ''}" placeholder="${tx(`比如：深蹲 60kg 5×5`, `e.g. Squat 135 lb 5×5`)}">`)}
      ${field(tx('哪天', 'Date'), `<input type="date" name="date" value="${w ? w.date : t}" max="${t}">`)}
      <div class="acts"><button class="btn big"${tx(`>保存</button>`, `>Save</button>`)}</div></form>${w ? `<div class="acts sub"><button class="btn ghost bad" data-a="del-workout" data-id="${w.id}"${tx(`>删掉</button>`, `>Delete</button>`)}</div>` : ''}`];
  },
  // 每天一行，点开选部位（可以选几个，存成“胸+肩”）；选项里没有的，在下面自己写
  plan: () => [tx('每周练几次', 'Workout plan'), `<form data-f="plan"><p class="p">${tx(`点开哪天，选那天练什么，可以选几个。不练就不选。排了几天，每周目标就是几次。`, `Tap a day to plan it: pick one or more things to train, and leave rest days empty. Your planned workout days set your weekly goal.`)}</p>${WD.map((d, i) => `<details class="pday"><summary><span>${wd(i)}</span><b data-ps="${i}"></b><i>›</i></summary><div class="chipsrow">${PARTS.map(x => `<button type="button" data-a="ppick" data-i="${i}" data-v="${C.tr(x)}">${C.tr(x)}</button>`).join('')}<button type="button" class="add" data-a="ppick" data-i="${i}" data-v="">${tx('休息', 'Rest')}</button></div><label class="f"><span>${tx(`${d}练什么（可以直接改，几样用 + 隔开，最多 12 个字）`, `Or type your own (put + between items)`)}</span><input name="p${i}" maxlength="${tx(12, 60)}" autocomplete="off" value="${esc(C.tr(S.settings.plan[i]))}" placeholder="${tx('比如：攀岩', 'e.g. Climbing')}"></label></details>`).join('')}${field(tx('不想排具体哪天？只写每周想练几次（空着就是不定目标）', 'Don’t want to pick days? Just set workouts per week (blank = no goal)'), `<input name="goal" inputmode="numeric" autocomplete="off" value="${S.settings.goalOn ? S.settings.workoutGoal : ''}" ${tx(`placeholder="比如 3"`, `placeholder="e.g. 3"`)}>`)}<p class="hint">${tx(`周中改了目标，这一周就按新的算。以前的周按当时的目标，不会变。`, `Change your goal midweek and this week uses the new one. Past weeks keep the goal they had.`)}</p><div class="acts"><button class="btn big"${tx(`>保存</button>`, `>Save</button>`)}</div></form>`],
  weight() { const t = today(), l = S.weights[S.weights.length - 1]; return [tx('记体重', 'Log weight'), `<form data-f="weight">${field(tx('体重（kg）', 'Weight (kg)'), `<input name="kg" inputmode="decimal" required autofocus autocomplete="off" placeholder="${l ? tx('上次 ', 'Last: ') + l.kg : tx('比如 62.5', 'e.g. 62.5')}">`)}${field(tx('哪天', 'Date'), `<input type="date" name="date" value="${t}" max="${t}">`)}<div class="acts"><button class="btn big"${tx(`>保存</button>`, `>Save</button>`)}</div></form>`]; },
  food(data) { const hr = now().getHours(), m = C.MEALS.includes(data && data.m) ? data.m : hr < 10 ? '早餐' : hr < 15 ? '午餐' : hr < 21 ? '晚餐' : '加餐'; return [tx('吃了什么', 'What did you eat?'), `<form data-f="food"><div class="chips">${['早餐', '午餐', '晚餐', '加餐'].map(x => chip('meal', x, C.tr(x), x === m)).join('')}</div>${field(tx('内容', 'Food'), `<input name="text" maxlength="80" required autofocus autocomplete="off" enterkeyhint="done" placeholder="${tx(`比如：鸡胸饭、一杯牛奶`, `e.g. chicken and rice, a glass of milk`)}">`)}<div class="acts"><button class="btn big"${tx(`>保存</button>`, `>Save</button>`)}</div></form>`]; },
  routine: () => [tx('每天练哪些动作', 'Exercises by day'), `<form data-f="routine"><p class="p">${tx(`一行一个动作，名字后面空一格可以写组数，比如“深蹲 4组×8”。不练的那天空着。`, `One exercise per line. Add sets and reps after the name, like “Bench press 4×8”. Leave rest days blank.`)}</p>${WD.map((d, i) => `<label class="f"><span>${wd(i)}${S.settings.plan[i] ? ' · ' + esc(C.tr(S.settings.plan[i])) : ''}</span><textarea name="r${i}" rows="3" autocomplete="off" ${tx(`placeholder="空着就是没有安排"`, `placeholder="Blank = nothing planned"`)}>${esc(S.settings.routine[i].map(m => m.name + (m.sets ? ' ' + m.sets : '')).join('\n'))}</textarea></label>`).join('')}<div class="acts"><button class="btn big"${tx(`>保存</button>`, `>Save</button>`)}</div></form>`],
  menu: () => [tx('每一餐常吃的', 'Favorite foods'), `<form data-f="menu"><p class="p">${tx(`一行一样，每餐最多 12 样。填好以后，每天点一下就记上，不用再打字。`, `One per line, up to 12 per meal. Then log them with one tap.`)}</p>${C.MEALS.map((m, i) => `<label class="f"><span>${C.tr(m)}</span><textarea name="m${i}" rows="3" autocomplete="off">${esc(S.settings.menu[m].join('\n'))}</textarea></label>`).join('')}<div class="acts"><button class="btn big"${tx(`>保存</button>`, `>Save</button>`)}</div></form>`],
  sync: () => { const w = syncWhen(), n = S.homework.filter(h => h.ext).length, k = syncKey(); return [tx('学校作业', 'School sync'), `<p class="p">${w ? tx(`上次读进来：${w}。从学校系统来的作业现在有 ${n} 份。`, `Last synced ${w}. ${P(n, 'assignment')} synced from school.`) : tx('还没有读进来过。', 'Not synced yet.')}</p><p class="p">${tx(`每天有一个助手替你看几遍 Google Classroom，把新布置的作业、截止时间、交没交写到这里。你在 Classroom 里交了，这里会自动算交了。自己手记的作业不受影响。`, `Google Classroom is checked a few times a day for new assignments, due dates, and whether you’ve turned them in. Once you turn something in on Classroom, it’s marked as turned in here at the next sync. Assignments you added yourself aren’t touched.`)}</p><p class="p">${onLocal ? '' + tx('这是在自己电脑上（或家里 Wi-Fi 里）打开的，直接读电脑上那份。', 'You’re on your own computer (or home Wi-Fi), so this reads the copy on the computer directly.') + '' : k ? '' + tx('这台设备上存着密钥。网上那份学校作业是加密的，只有带着密钥的设备解得开。', 'This device has the key. The online copy of your school data is encrypted, and only devices with the key can read it.') + '' : '' + tx('这台设备上还没有密钥，所以读不了学校作业。用电脑上那个带密钥的链接打开一次，或者把密钥贴进来。', 'This device doesn’t have the key yet, so it can’t read school assignments. Open the key link from your computer once, or paste the key in.') + ''}</p><form data-f="since">${field(tx('从哪天起算（含当天）。更早到期的学校作业不收', 'Sync assignments due on or after'), `<input type="date" name="since" required value="${S.settings.since}">`)}<div class="acts"><button class="btn big"${tx(`>保存</button>`, `>Save</button>`)}<button type="button" class="btn big ghost" data-a="sync-now">${tx(`现在看一下有没有新的`, `Sync now`)}</button></div></form>${onLocal ? '' : `<div class="acts sub"><button class="btn ghost" data-a="sheet" data-s="key">${k ? tx('换密钥', 'Change key') : tx('贴密钥', 'Paste key')}</button>${k ? '<button class="btn ghost bad" data-a="drop-key">' + tx('删掉这台设备上的密钥</button>', 'Remove key</button>') + '' : ''}</div>`}`]; },
  key: () => [tx('密钥', 'Key'), `<form data-f="key"><p class="p">${tx(`把电脑上那串密钥（43 个字符）或者整个链接贴进来。密钥只存在这台设备上，不进记录，也不进备份。`, `Paste the key from your computer (43 characters) or the whole link. The key stays on this device only. It’s not part of your data or your backups.`)}</p>${field(tx('密钥或链接', 'Key or link'), `<input name="key" type="password" required autofocus autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="300">`)}<div class="acts"><button class="btn big"${tx(`>保存</button>`, `>Save</button>`)}</div></form>`],
  day: d => { if (!C.isDate(d.id)) return null; const x = S.diet[d.id] || { foods: [], checks: {} }, on = Object.keys(x.checks).filter(k => x.checks[k] === true); return [tx(`${fmtD(d.id)} ${wd(C.dow(d.id))} 吃了什么`, `What you ate on ${wd(C.dow(d.id))}, ${fmtD(d.id)}`), C.MEALS.map(m => { const l = x.foods.filter(f => f.meal === m); return `<div class="meal"><h3>${C.tr(m)}<span>${l.length ? esc(l.map(f => f.text).join(tx('、', ', '))) : tx('没记', 'Nothing logged')}</span></h3></div>`; }).join('') + (x.foods.some(f => !C.MEALS.includes(f.meal)) ? `<div class="meal"><h3>${tx('别的', 'Other')}<span>${esc(x.foods.filter(f => !C.MEALS.includes(f.meal)).map(f => f.text).join(tx('、', ', ')))}</span></h3></div>` : '') + `<p class="hint keep top">${on.length ? tx('做到的目标：', 'Goals met: ') + esc(on.map(C.tr).join(tx('、', ', '))) : tx('这天没有勾饮食目标。', 'No food goals checked that day.')}</p>`]; },
  lift: () => { const t = today(), rt = S.settings.routine[C.dow(t)], L = S.lifts[t] || {}; if (!rt.length) return null; return [tx('今天做了多少', 'Weights & reps'), `<form data-f="lift"><p class="p">${tx(`想记就记，比如“60kg 8 8 6”。下次练到这个动作，会显示上次做了多少。`, `Optional. Something like “135 lb · 8, 8, 6”. Next time this exercise comes up, you’ll see what you did last time.`)}</p>${rt.map(m => { const last = C.lastLift(S, m.name, t); return field(esc(m.name) + (m.sets ? ' · ' + esc(m.sets) : ''), `<input name="${liftKey(m.name)}" maxlength="20" autocomplete="off" value="${esc(L[m.name] || '')}" placeholder="${last ? tx('上次 ', 'Last: ') + esc(last.text) : tx('空着就不记', 'Leave blank to skip')}">`); }).join('')}<div class="acts"><button class="btn big"${tx(`>保存</button>`, `>Save</button>`)}</div></form>`]; },
  goals: () => [tx('每天的饮食目标', 'Daily food goals'), `<form data-f="goals"><p class="p">${tx('一行一个，最多 8 个。每天在“今天”那页点一下就算做到。', 'One per line, up to 8. Check them off on the Today tab.')}</p><textarea name="goals" rows="6" autocomplete="off">${esc(S.settings.goals.map(C.tr).join('\n'))}</textarea><div class="acts"><button class="btn big"${tx(`>保存</button>`, `>Save</button>`)}</div></form>`],
  win: () => [tx('写一条成果', 'Add a win'), `<form data-f="win"><p class="p">${tx(`做到了什么值得记的？会写进这周的更新记录，也可能成为这一版的标题。`, `Did something worth remembering? It goes into this week’s log and might become the week’s headline.`)}</p>${field(tx('内容', 'What happened'), `<input name="text" maxlength="80" required autofocus autocomplete="off" enterkeyhint="done" placeholder="${tx('比如：数学测验第一次上 90', 'e.g. First 90 on a math test')}">`)}<div class="acts"><button class="btn big"${tx(`>保存</button>`, `>Save</button>`)}</div></form>${S.wins.length ? `${tx(`<h3>写过的</h3>`, `<h3>Past wins</h3>`)}${S.wins.slice().reverse().slice(0, 20).map(w => `<div class="mini"><span>${esc(w.text)}</span><b>${fmtD(w.date)}</b><button data-a="del-win" data-id="${w.id}" aria-label="${tx('删掉：', 'Delete: ')}${esc(w.text)}">×</button></div>`).join('')}` : ''}`],
  settings: () => [tx('设置', 'Settings'), `<div class="f lang"><span>语言 · Language</span><div class="seg"><button class="${C.lang() === 'zh' ? 'on' : ''}" data-a="lang" data-l="zh">中文</button><button class="${C.lang() === 'en' ? 'on' : ''}" data-a="lang" data-l="en">English</button></div></div><button class="line" data-a="sheet" data-s="backup">${tx('备份和恢复', 'Backup & restore')}<i>›</i></button><button class="line" data-a="sheet" data-s="gpaset">${tx('GPA 怎么算', 'GPA settings')}<i>›</i></button><button class="line" data-a="sheet" data-s="plan">${tx('每周练几次', 'Workout plan')}<i>›</i></button><button class="line" data-a="sheet" data-s="goals">${tx('每天的饮食目标', 'Daily food goals')}<i>›</i></button>
    <p class="hint top">${tx(`记录只存在这台设备的这个浏览器里，不会上传。换手机、清浏览器数据之前，先备份。`, `Your data lives only in this browser on this device. Nothing is uploaded. Back up before switching phones or clearing browser data.`)}</p>
    <p class="hint top">${tx('没网也能打开：', 'Works offline: ')}${navigator.serviceWorker && navigator.serviceWorker.controller ? tx('可以', 'yes') : tx('现在还不行（要用 https 的网址打开过一次才行）', 'not yet (open it once from an HTTPS URL first)')}${tx('。', '.')}<br>${tx('系统答应长期保留记录：', 'Persistent storage: ')}${persisted === true ? tx('是', 'on') : persisted === false ? tx('没有，所以更要记得备份', 'off, so backups matter even more') : tx('不清楚，所以要记得备份', 'unknown, so remember to back up')}${tx('。', '.')}</p>`],
  backup() {
    const ks = keeps(), kept = ks.length || ks.failed || readRaw(KEY + '.bad') != null;
    return [tx('备份和恢复', 'Backup & restore'), `<p class="p">${tx('记录只在这台设备上，系统清理或换手机时会没有。存一份备份，就能找回来。', 'Your data is only on this device and can be lost if the system clears storage or you switch phones. A backup lets you get it back.')}${S.settings.lastBackup ? tx(`上次备份：${fmtD(S.settings.lastBackup)}。`, ` Last backup: ${fmtD(S.settings.lastBackup)}.`) : ''}</p>
    <p class="p">${tx(`备份里有你的全部记录，没有加密，存在自己的设备里。`, `A backup has all of your data and is not encrypted. Keep it on your own device.`)}</p><div class="acts"><button class="btn big" ${tx(`data-a="export">存成文件</button>`, `data-a="export">Download backup</button>`)}<button class="btn big ghost" ${tx(`data-a="copy">复制成文字</button>`, `data-a="copy">Copy as text</button>`)}</div>
    ${tx(`<h3>从备份恢复</h3>`, `<h3>Restore from a backup</h3>`)}<p class="p">${tx(`会用备份换掉现在的全部记录。换之前会先留一份现在的。`, `This replaces everything you have now with the backup. We’ll save a copy of your current data first.`)}</p><label class="btn ghost filebtn">${tx(`选备份文件<input`, `Choose backup file<input`)} type="file" id="file" accept=".json,application/json,text/plain"></label>
    <form data-f="import"><textarea name="text" rows="3" ${tx(`placeholder="或者把备份文字贴在这里"`, `placeholder="Or paste backup text here"`)} autocomplete="off" spellcheck="false"></textarea><div class="acts"><button class="btn ghost">${tx(`用贴的文字恢复`, `Restore from text`)}</button></div></form>
    ${ks.length ? `${tx(`<h3>清空或恢复之前留的</h3>`, `<h3>Previous copies</h3>`)}${ks.map(x => `<div class="mini"><span>${esc(keepInfo(x))}</span><button class="btn sm ghost" data-a="restore-prev" ${tx(`data-k="${x.k}">找回</button>`, `data-k="${x.k}">Restore</button>`)}<button class="btn sm ghost bad" data-a="del-keep" data-k="${x.k}"${tx(`>删掉</button>`, `>Delete</button>`)}</div>`).join('')}<p class="hint top">${tx(`一般最多留两份。留着的这些，程序不会自己删，只有你能删。`, `Usually at most two are kept. The app never deletes these on its own. Only you can.`)}</p>` : ''}${ks.failed ? '<p class="hint keep top bad">' + tx('有一份以前留的记录现在读不出来，过一会儿再来看。', 'One of your saved copies can’t be read right now. Check back in a bit.') + '</p>' : ''}
    <div class="acts sub">${kept ? '<button class="btn ghost bad" data-a="forget">' + tx('删掉留在这台设备上的全部旧记录', 'Delete old copies') + '</button>' : ''}<button class="btn ghost bad" data-a="wipe">${tx(`清空全部记录</button>`, `Erase all data</button>`)}</div>`];
  },
  saved: d => [tx('存好了吗？', 'Did it save?'), `<p class="p">${d.how === 'copy' ? tx('备份文字已经复制了。要贴到备忘录或发给自己，才算存好。', 'Backup text copied. It isn’t saved anywhere until you paste it into Notes or send it to yourself.') : tx('备份文件已经交给手机了。确认一下它真的存到了“文件”或别的地方。', 'Your backup file is ready. Check that it’s saved in Files or your downloads folder.')}</p><div class="acts"><button class="btn big" ${tx(`data-a="backup-ok">存好了</button>`, `data-a="backup-ok">Saved</button>`)}<button class="btn big ghost" ${tx(`data-a="close">还没</button>`, `data-a="close">Not yet</button>`)}</div>`],
  confirm: d => [esc(d.title), `<p class="p">${esc(d.text)}</p><div class="acts"><button class="btn big ${d.danger ? 'danger' : ''}" data-a="yes">${esc(d.yes)}</button><button class="btn big ghost" ${tx(`data-a="close">不了</button>`, `data-a="close">Cancel</button>`)}</div>`],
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
    toast(sheet && sheet.name === name ? (sheet.clash.length ? '' + tx('这条刚在别的页面改过。有一处你和那边改得不一样，上面选一下再保存', 'This was just changed in another tab. One field has conflicting changes. Pick one above, then save') + '' : '' + tx('这条刚在别的页面改过。你没动的地方已经换成最新的，你改的还在。看一眼，再点保存', 'This was just changed in another tab. Fields you didn’t touch are updated, and your edits are still here. Take a look, then save') + '') : '' + tx('这条在别的页面已经删掉或处理过了，这里不用再存', 'This was already deleted or handled in another tab. Nothing to save here') + ''); return true;
  }
  if (sheet.clash.length) { toast('' + tx('上面有一处要你选：用你写的，还是用别的页面刚改的', 'Pick one above: what you wrote, or the change from the other tab') + ''); $('#sheet .pb').scrollTop = 0; return true; }
  return false;
}
// 一组一组看表单：成对的控件算一组，别的每个字段自己一组
function unitsOf(d) { const seen = new Set(), out = []; PAIRS.forEach(p => { const u = p.filter(k => k in d); if (u.length) { out.push(u); u.forEach(k => seen.add(k)); } }); Object.keys(d).forEach(k => { if (!seen.has(k)) out.push([k]); }); return out; }
// 这一组现在在表单上显示成什么（给人看的）
function shown(u) { for (const k of u) { const els = [...document.querySelectorAll(`#sheet form [name="${k}"]`)]; for (const e of els) { if (e.type === 'radio') { if (e.checked) return e.nextElementSibling.textContent; } else if (e.type === 'checkbox') return e.checked ? tx('开', 'on') : tx('关', 'off'); else if (e.value) return e.value; } } return tx('空着', 'blank'); }
function labelOf(u) { const e = document.querySelector(`#sheet form [name="${u[0]}"]`), f = e && e.closest('.f'), c = e && e.closest('.check'); return f ? f.querySelector('span').textContent.replace(/\s*[（(].*$/, '') : c ? c.innerText.replace(/\s*[（(].*$/, '') : ({ kind: tx('作业还是考试', 'Homework or exam'), meal: tx('哪一餐', 'Meal') })[u[0]] || tx('这一项', 'This field'); }
const clashUnits = () => sheet && sheet.clash ? sheet.clash.map(c => Object.keys(c.theirs)) : [];
// 还没选的时候又改了那个输入框：提示里“你这里写的是”跟着变；改得和那边一样了，就不用选了
function refreshClash() { if (!sheet || !sheet.clash || !sheet.clash.length) return; const d = draftOf() || {}; sheet.clash = sheet.clash.filter(c => Object.keys(c.theirs).some(k => d[k] !== c.theirs[k])); const n = document.querySelectorAll('#sheet .clash').length; sheet.clash.forEach(c => { c.mineShown = shown(Object.keys(c.theirs)); });
  if (n !== sheet.clash.length) return drawClash(true); document.querySelectorAll('#sheet .clash b.mine').forEach((e, i) => { e.textContent = sheet.clash[i].mineShown; }); } // 条数没变就只改字，不重画：正要去点那两个按钮的时候，按钮不能被换掉
function drawClash(stay) { const pb = $('#sheet .pb'); if (!pb) return; pb.querySelectorAll('.clash').forEach(e => e.remove()); if (!sheet.clash.length) return; pb.insertAdjacentHTML('afterbegin', sheet.clash.map((c, i) => `<div class="clash"><p>${tx(`“${esc(c.label)}”刚在别的页面改成了 <b>${esc(c.theirsShown)}</b>，你这里写的是 <b class="mine">${esc(c.mineShown)}</b>。用哪个？`, `“${esc(c.label)}” was just changed to <b>${esc(c.theirsShown)}</b> in another tab. Yours says <b class="mine">${esc(c.mineShown)}</b>. Which should we keep?`)}</p><div class="acts"><button class="btn sm" data-a="clash" data-i="${i}" ${tx(`data-w="mine">用我写的</button>`, `data-w="mine">Keep mine</button>`)}<button class="btn sm ghost" data-a="clash" data-i="${i}" ${tx(`data-w="theirs">用那边的</button>`, `data-w="theirs">Use the other one</button>`)}</div></div>`).join('')); if (!stay) pb.scrollTop = 0; }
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
function planUi() { const f = $('#sheet form[data-f="plan"]'); if (!f) return; WD.forEach((_, i) => { const v = f.elements['p' + i].value.trim(), ps = partsOf(v), b = f.querySelector(`[data-ps="${i}"]`); const mv = !v && S.settings.routine[i].length > 0; b.textContent = v || (mv ? tx('已排动作', 'Exercises set') : tx('休息', 'Rest')); b.className = v || mv ? '' : 'off'; /* 没选部位但排了动作：这天还是训练日，不能写成休息 */ f.querySelectorAll(`[data-a="ppick"][data-i="${i}"]`).forEach(x => { const on = x.dataset.v ? ps.includes(x.dataset.v) : !v && !mv; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); }); }); }
function kindUi() { const f = $('#sheet form[data-f="hw"]'); if (!f) return; const ex = f.elements.kind.value === 'exam'; $('#duelab').textContent = ex ? tx('哪天考', 'Exam date') : tx('哪天交', 'Due date'); $('#minlab').textContent = ex ? tx('每天复习多久', 'Study time per day') : tx('大概要做多久', 'Estimated time'); $('#prepf').hidden = !ex; $('#prep2f').hidden = !ex; if (!f.elements.id.value) $('#sheet .ph h2').textContent = ex ? tx('记考试', 'Add exam') : tx('记作业', 'Add homework'); }
function openSheet(name, data = {}, keepToast) {
  const r = SH[name] && SH[name](data); if (!r) return closeSheet();
  sheet = { name, data: Object.assign({}, data, { draft: null, was: null, clash: null }), base: baseOf(name, data), clash: [] }; const el = $('#sheet'); if (!keepToast) { clearTimeout(toastT); $('#toast').className = ''; undoTok = null; } // 上一条提示收掉，免得挡住表单的按钮
  el.innerHTML = `<div class="back" data-a="close"></div><div class="panel" role="dialog" aria-modal="true" aria-label="${r[0]}"><div class="ph"><h2>${r[0]}</h2><button class="x" data-a="close" ${tx(`aria-label="关掉"`, `aria-label="Close"`)}>×</button></div><div class="pb">${r[1]}</div></div>`;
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
function leave(keepToast) { const b = sheet && sheet.data.from, k = sheet && sheet.data.back; if (k) return openSheet('tonight', { draft: k.draft, was: k.was, clash: k.clash }, keepToast); if (!b) return closeSheet(); openSheet('course', { id: b.id, draft: b.draft, was: b.was, clash: b.clash }, keepToast); if (sheet && sheet.clash.length) toast('' + tx('这门课刚在别的页面改过，有一处和你写的不一样，上面选一下', 'This class was just changed in another tab. One field has conflicting changes. Pick one above') + ''); }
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
function fold(root, key) { const ps = [...root.querySelectorAll('p.hint:not(.keep)')].filter(p => !p.closest('details')); /* 本来就收在某个折叠里的不搬 */ if (!ps.length) return; const d = document.createElement('details'); d.className = 'more'; d.dataset.k = key; d.open = foldOpen.has(key); d.innerHTML = '' + tx('<summary>说明</summary>', '<summary>More info</summary>') + ''; ps.forEach(p => { p.className = 'hint'; d.appendChild(p); }); root.appendChild(d); }
document.addEventListener('toggle', e => { const d = e.target; if (d.classList && d.classList.contains('more')) foldOpen[d.open ? 'add' : 'delete'](d.dataset.k); }, true);
function render() {
  lastTick = C.tick(S, now()); $('#app').classList.remove('enter'); // 重画（勾一下、倒计时变了）不放进场动效；只有换页会在这之后再加上
  $('#app').innerHTML = ({ today: vToday, hw: vHw, gpa: vGpa, body: vBody, log: vLog })[tab](); fold($('#app'), 'p:' + tab);
  const tb = TABS.map(([k, l, p]) => `<button class="${k === tab ? 'on' : ''}" data-a="tab" data-t="${k}" ${k === tab ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${p}"/></svg><span>${l}</span></button>`);
  tb.splice(2, 0, '<button id="add" data-a="quick" ' + tx('aria-label="记一笔"', 'aria-label="Quick add"') + '><i>＋</i></button>'); $('#tabs').innerHTML = tb.join(''); applyQ();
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
    if (readRaw() !== t.after) { syncFromStorage(); render(); return toast('' + tx('后来又改过别的，这一步撤销不了了', 'Something else changed since then, so this can’t be undone') + ''); }
    replaceAll(revive(t.before), '' + tx('撤销了', 'Undone') + '', false); planAgain();
  },
  yes() { const f = pendingFn; closeSheet(); if (f) f(); },
  reload() { location.reload(); },
  ppick(d) { const f = $('#sheet form[data-f="plan"]'), inp = f && f.elements['p' + d.i]; if (!inp) return; let ps = partsOf(inp.value); if (!d.v) { ps = []; if (S.settings.routine[d.i].length) toast('' + tx('这天排了动作，还是算训练日。真不练的话，到“改动作”里把这天清掉', 'This day has exercises planned, so it still counts as a workout day. To make it a rest day, clear it under Today’s exercises › Edit') + ''); } else if (ps.includes(d.v)) ps = ps.filter(x => x !== d.v); else ps.push(d.v); const v = ps.join('+'); if (tx(v.length > 12, C.untr(v, C.PARTW).length > 24)) return toast(tx('一天最多 12 个字，先去掉一个再选', 'That’s too long for one day. Remove something first')); /* 英文：按存下来的（部位存成原来的词）算长度 */ inp.value = v; inp.dispatchEvent(new Event('input', { bubbles: true })); },
  weekok(d) { mutate(() => C.setWeekSeen(S, d.w)); },
  lang(d) { const l = d.l === 'en' ? 'en' : 'zh'; if (l === C.lang()) return; try { localStorage.setItem(LANGK, l); } catch (e) { return toast(tx('没存上。可能是存储满了，或者开了无痕模式', 'Couldn’t save. Your storage may be full, or you may be in private browsing mode')); } location.reload(); }, // 换语言：记在这台设备上，整页重开
  'hide-start'() { mutate(() => { S.settings.hideStart = true; }); },
  'hide-note'() { syncFromStorage(); if (!holdSave) loadNote = ''; render(); }, // “知道了”只收起提醒，解除不了保护
  'drop-bad'(d) { syncFromStorage(); if (String(badGen) !== d.g) { render(); return toast('' + tx('读不出的记录又变了，再看一下上面的提醒', 'The unreadable data changed again. Check the notice at the top') + ''); } holdSave = false; loadNote = ''; render(); }, // “不要了”：只对按钮上写着的那一份有效
  'copy-bad'() { const text = badRaw || readRaw(KEY + '.bad'), gen = badGen; if (!text) return toast('' + tx('没有可以复制的，读不出的那份已经不在了', 'Nothing to copy. The unreadable copy is gone') + ''); copyText(text, () => { syncFromStorage(); if (badGen !== gen) { render(); return toast('' + tx('读不出的记录又变了，请重新复制现在这份', 'The unreadable data changed again. Please copy the current one') + ''); } holdSave = false; render(); toast('' + tx('复制好了。贴到备忘录里留着，可以找人帮你修', 'Copied. Paste it into Notes and keep it. Someone can help you fix it') + ''); }); }, // 复制是要等一下才完成的：完成时要还是同一份，才解除
  done(d) {
    const h = S.homework.find(x => x.id === d.id), t = Date.now(); if (!h || h.done || t - lastDone < 300) return; // 连点两下时列表会挪位置，第二下不算，免得误交下一份
    if (h.kind !== 'exam' && now().getTime() > C.dueTs(h)) return openSheet('late', { id: h.id, back: planBack() });
    lastDone = t; if (mutate(() => C.completeHw(S, h.id, now()), h.kind === 'exam' ? '' + tx('考完了，辛苦', 'Exam done. Nice work') + '' : '' + tx('按时交了 ✓', 'Turned in on time ✓') + '')) planAgain();
  },
  late(d) { if (mutate(() => C.completeHw(S, d.id, now(), d.v === '1'), d.v === '1' ? '' + tx('已记为迟交', 'Marked late') + '' : '' + tx('按时交了 ✓', 'Turned in on time ✓') + '')) leave(true); },
  reopen(d) { if (mutate(() => C.reopenHw(S, d.id), '' + tx('改回没交', 'Marked as not turned in') + '')) leave(true); },
  'del-hw'(d) { if (mutate(() => C.delHw(S, d.id), '' + tx('删掉了', 'Deleted') + '')) leave(true); },
  'del-course'(d) { const c = course(d.id), keep = { id: d.id, draft: draftOf(), was: sheet && sheet.orig, clash: clashUnits() }; if (c) confirmDo('' + tx('删掉这门课？', 'Delete this class?') + '', `${tx(`“${c.name}”和里面记的 ${c.items.length} 个分数都会删掉。作业会留着。`, `“${c.name}” and its ${P(c.items.length, 'score')} will be deleted. Homework stays.`)}`, tx('删掉', 'Delete'), () => { if (!mutate(() => C.delCourse(S, d.id), '' + tx('删掉了', 'Deleted') + '')) openSheet('course', keep, true); }); }, // 没删成就回到这门课的表单
  'del-item'(d) { if (mutate(() => C.delItem(S, d.c, d.id), '' + tx('删掉了', 'Deleted') + '')) redraw(); },
  'del-workout'(d) { if (mutate(() => C.delWorkout(S, d.id), '' + tx('删掉了', 'Deleted') + '')) closeSheet(); },
  'del-weight'(d) { mutate(() => C.delWeight(S, d.d), '' + tx('删掉了', 'Deleted') + ''); },
  'del-food'(d) { mutate(() => C.delFood(S, today(), d.id), '' + tx('删掉了', 'Deleted') + ''); },
  'del-win'(d) { if (mutate(() => C.delWin(S, d.id), '' + tx('删掉了', 'Deleted') + '')) redraw(); },
  goal(d) { mutate(() => C.toggleGoal(S, today(), d.n)); },
  ack(d) { mutate(() => C.ackHw(S, d.id), '' + tx('好，这份不再提醒', 'OK, no more reminders for this one') + ''); },
  unsubmit(d) { mutate(() => C.reopenHw(S, d.id), '' + tx('改回没交了', 'Marked as not turned in') + ''); },
  sure(d) { mutate(() => C.confirmHw(S, d.id, d.l === '1'), d.l === '1' ? '' + tx('记成迟交', 'Marked late') + '' : '' + tx('记成按时交', 'Marked on time') + ''); },
  // 按钮上写着想“记上”还是“取消”（want）。点之前先拿最新的：别的页面已经做过同一件事，这边就只重画，不会把人家刚记的又翻回去
  rev(d) { if (syncFromStorage()) render(); const h = S.homework.find(x => x.id === d.id), want = !!d.set || d.want === '1', on = h && C.reviewed(h, today()); if (h && (d.set || d.want != null) && on === want) { render(); return planAgain(); } if (h && mutate(() => C.markReview(S, d.id, today()), on ? `${tx(`${h.title}：改回今天没复习`, `${h.title}: study session removed`)}` : `${tx(`${h.title}：今天复习过了 ✓`, `${h.title}: studied today ✓`)}`)) planAgain(); },
  ics() {
    const r = C.toIcs(S, now()); if (!r.n) return toast('' + tx('没有要加的', 'Nothing to add') + '');
    try { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([r.text], { type: 'text/calendar;charset=utf-8' })); a.download = `${tx(`日更作业-${today()}.ics`, `homework-${today()}.ics`)}`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); closeSheet(); toast(`${tx(`日历文件好了（${r.n} 项）。用日历打开，确认加进去了`, `Calendar file ready (${P(r.n, 'item')}). Open it in your calendar and make sure it was added`)}`); } catch (e) { toast('' + tx('这个浏览器存不了文件', 'This browser can’t save files') + ''); }
  },
  move(d) { const t = today(), had = S.workouts.some(w => w.date === t); if (mutate(() => C.toggleMove(S, t, d.n)) && !had && S.workouts.some(w => w.date === t)) toast('' + tx('今天的动作全做完了 ✓', 'All of today’s exercises done ✓') + ''); },
  eat(d) { const t = today(), x = (S.diet[t] || { foods: [] }).foods.find(f => f.meal === d.m && f.text === d.x); mutate(() => x ? C.delFood(S, t, x.id) : C.addFood(S, t, { text: d.x, meal: d.m }, now()), '', { fail: '' + tx('今天已经记满 40 条了', 'You’ve hit today’s limit of 40 entries') + '' }); },
  'sync-now'() { pullSync(true); },
  'drop-key'() { confirmDo('' + tx('删掉这台设备上的密钥？', 'Remove this device’s key?') + '', '' + tx('删掉以后这台设备读不到新的学校作业，已经读进来的都还在。要再读，重新打开那个带密钥的链接。', 'After that, this device won’t get new school assignments. What’s already here stays. To sync again, reopen the key link.') + '', tx('删掉', 'Delete'), () => { try { localStorage.removeItem(KEYK); } catch (e) { } closeSheet(); toast(readRaw(KEYK) == null ? '' + tx('密钥删掉了', 'Key removed') + '' : '' + tx('没删掉，再试一次', 'Couldn’t delete it. Try again') + ''); }); },
  'workout-quick'() { const t = today(), p = C.planOf(S, C.dow(t)); if (!p || S.workouts.some(w => w.date === t)) return; mutate(() => C.addWorkout(S, { type: p }, t), tx(`练完${p} ✓`, `${C.tr(p)} done ✓`)); },
  export() {
    const text = backupText(), name = `${tx(`日更备份-${today()}.json`, `rigeng-backup-${today()}.json`)}`, ask = () => openSheet('saved', { how: 'file' });
    try {
      const file = new File([text], name, { type: 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [file] }) && /iPhone|iPad|Android/i.test(navigator.userAgent)) return navigator.share({ files: [file] }).then(ask, () => toast('' + tx('没有存。可以再试一次，或者用“复制成文字”', 'Not saved. Try again, or use “Copy as text”') + ''));
    } catch (e) { }
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); ask();
  },
  copy() { copyText(backupText(), () => openSheet('saved', { how: 'copy' })); },
  'backup-ok'() { closeSheet(); mutate(() => { S.settings.lastBackup = today(); }, '' + tx('好，记下今天备份过了', 'Got it. Backed up today') + '', { undo: false }); },
  wipe() { confirmDo('' + tx('清空全部记录？', 'Erase all data?') + '', '' + tx('作业、分数、训练、饮食、体重都会清掉。清之前会在这台设备上留一份，可以在“备份和恢复”最下面找回或删掉。', 'Homework, scores, workouts, food, and weight will all be erased. A copy is kept on this device first. You can restore or delete it at the bottom of “Backup & restore”.') + '', tx('全部清空', 'Erase everything'), () => doSwap(C.blank(now()), tx('清空了', 'Erased'), '清空')); },
  'restore-prev'(d) { const x = keeps().find(y => y.k === d.k); if (x) restore(x.raw); },
  clash(d) { const c = sheet && sheet.clash[+d.i]; if (!c) return; if (d.w === 'theirs') applyDraft(c.theirs); sheet.clash.splice(+d.i, 1); drawClash(true); }, // “用我写的”：就是表单里现在写着的（提示里显示的也是它）
  // 删留底：确认框打开时看到的是哪几份，真删的时候得还是那几份；中间变了就不删，让人重新看
  forget() { if (keeps().failed) return toast('' + tx('有一份以前留的记录现在读不出来，先不删。过一会儿再试', 'One of your saved copies can’t be read right now, so nothing was deleted. Try again in a bit') + ''); const snap = () => JSON.stringify(SLOTS.concat(OLD_SLOTS, ['.bad']).map(k => readRaw(KEY + k))), seen = snap(), n = keeps().length, bad = readRaw(KEY + '.bad') != null; confirmDo('' + tx('删掉留在这台设备上的旧记录？', 'Delete the old copies on this device?') + '', tx(`会删掉清空或恢复之前留的 ${n} 份${bad ? '，还有读不出来时另存的那份' : ''}。删了就找不回来了。现在的记录不受影响。`, `This permanently deletes ${[n ? `${P(n, 'saved copy', 'saved copies')} from before you erased or restored` : '', bad ? 'the unreadable copy that was set aside' : ''].filter(Boolean).join(' and ')}. Your current data isn’t affected.`), '' + tx('全部删掉', 'Delete all') + '', () => { if (keeps().failed) return toast('' + tx('有一份以前留的记录现在读不出来，先不删。过一会儿再试', 'One of your saved copies can’t be read right now, so nothing was deleted. Try again in a bit') + ''); if (snap() !== seen) return toast('' + tx('留着的记录刚刚变了，重新看一下再删', 'Your saved copies just changed. Take another look before deleting') + ''); SLOTS.concat(OLD_SLOTS).forEach(drop); drop('.bad'); toast(!keeps().length && readRaw(KEY + '.bad') == null ? '' + tx('删掉了', 'Deleted') + '' : '' + tx('没删掉，再试一次', 'Couldn’t delete it. Try again') + ''); }); }, // 页面顶上要是还提醒着“读不出的那份”，它在内存里那份不动，照样能复制
  'del-keep'(d) { const x = keeps().find(y => y.k === d.k); if (!x) return; confirmDo('' + tx('删掉这一份？', 'Delete this copy?') + '', `${tx(`${keepInfo(x)}。删了就找不回来了。现在的记录不受影响。`, `${keepInfo(x)}. It can’t be recovered. Your current data isn’t affected.`)}`, '' + tx('删掉这一份', 'Delete this copy') + '', () => { if (readRaw(KEY + x.k) !== x.all) { openSheet('backup'); return toast('' + tx('留着的记录刚刚变了，重新看一下再删', 'Your saved copies just changed. Take another look before deleting') + ''); } drop(x.k); openSheet('backup'); toast(readRaw(KEY + x.k) == null ? '' + tx('删掉了', 'Deleted') + '' : '' + tx('没删掉，再试一次', 'Couldn’t delete it. Try again') + ''); }); },
};
// 一行动作拆成名字和组数。只看这一行本身，不看界面语言：第一个词是中文的，第一个空格前是名字（深蹲 4组×8）；否则名字里可以有空格，从第一个数字前面分开（Bench press 4×8）；都没有就整行是名字
function parseMove(l) { const cjk = /^[^\s]*[\u3400-\u9fff]/.test(l), k = cjk ? l.search(/\s/) : l.search(/\s+(?=\d)/); return k < 0 ? { name: l, sets: '' } : { name: l.slice(0, k), sets: l.slice(k).trim() }; }
function copyText(text, ok) {
  const old = () => { const t = document.createElement('textarea'); t.value = text; document.body.appendChild(t); t.select(); let r = false; try { r = document.execCommand('copy'); } catch (e) { } t.remove(); r ? ok() : toast('' + tx('复制不了，改用“存成文件”', 'Couldn’t copy. Use “Download backup” instead') + ''); };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(ok, old); else old();
}
// 留着的一份是什么时候留的、里面有多少。只说不是 0 的，最多三样，免得一份全是训练和饮食的被看成“空的”删掉
function keepInfo(x) {
  let what;
  try { const o = JSON.parse(x.raw), n = a => Array.isArray(a) ? a.length : 0, parts = [[n(o.homework), '份作业', 'assignment'], [n(o.courses), '门课', 'class', 'classes'], [n(o.workouts), '次训练', 'workout'], [Object.keys(o.diet && typeof o.diet === 'object' ? o.diet : {}).length, '天饮食', 'day of food', 'days of food'], [n(o.weights), '次体重', 'weigh-in'], [n(o.wins), '条成果', 'win'], [n(o.gpaLog), '条 GPA 记录', 'GPA entry', 'GPA entries'], [n(o.targets), '条训练目标记录', 'workout goal change']].filter(p => p[0] > 0).slice(0, 3); what = parts.length ? parts.map(p => tx(p[0] + ' ' + p[1], P(p[0], p[2], p[3]))).join(tx('、', ', ')) : tx('没有记录，只有设置', 'no entries, settings only'); } catch (e) { what = tx('看不出里面有什么', 'can’t tell what’s inside'); }
  if (!x.t) return tx(`更早留的：${what}`, `Kept earlier: ${what}`); const d = new Date(x.t), hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; return tx(`${d.getMonth() + 1}月${d.getDate()}日 ${hm} 留的：${what}`, `Kept ${MON[d.getMonth()]} ${d.getDate()}, ${C.tm(hm)}: ${what}`);
}
const backupText = () => JSON.stringify({ app: '日更', exported: new Date().toISOString(), data: S });
function restore(text) {
  let o; try { o = JSON.parse(text); } catch (e) { return toast('' + tx('看不懂这份备份，可能没复制全', 'Can’t read this backup. It may not have been copied completely') + ''); }
  const d = o && typeof o === 'object' && o.app === '日更' ? o.data : o;
  if (!C.looksValid(d)) return toast('' + tx('这不是日更的备份，或者已经坏了', 'This isn’t a backup from this app, or it’s damaged') + '');
  const rep = {}, st = C.sanitize(d, now(), rep);
  confirmDo('' + tx('用这份备份恢复？', 'Restore from this backup?') + '', tx(`备份里有 ${st.homework.length} 份作业、${st.courses.length} 门课、${st.workouts.length} 次训练。${rep.lost ? `另有 ${rep.lost} 条读不出来，会丢掉。` : ''}现在的记录会被换掉，换之前会留一份。`, `The backup has ${P(st.homework.length, 'assignment')}, ${P(st.courses.length, 'class', 'classes')}, and ${P(st.workouts.length, 'workout')}. ${rep.lost ? `${P(rep.lost, 'item')} couldn’t be read and will be dropped. ` : ''}We’ll save a copy of your current data before restoring.`), tx('恢复', 'Restore'), () => doSwap(st, tx('恢复好了', 'Restored'), '恢复'), false);
}

// ---------- 提交表单：存成功了才关 ----------
const planVals = fd => WD.map((_, i) => { const v = fd.get('p' + i), old = S.settings.plan[i]; return v === C.tr(old) ? old : C.untr(v, C.PARTW); }); // 这天没动：存的还是原来那样
// 饮食目标表单里的每一行对回存着的词：先找显示出来正好是这一行的原目标（一个只用一次），找不到再看是不是那四个默认目标的英文
function goalVals(text) { const left = S.settings.goals.slice(); return text.split('\n').map(l => { const v = l.trim(), k = left.findIndex(g => C.tr(g) === v); return k >= 0 ? left.splice(k, 1)[0] : C.untr(v, C.DEFAULT_GOALS); }); }
const tooMany = () => toast('' + tx('课太多了，先删掉不用的', 'Too many classes. Remove one you no longer use first') + '');
const F = {
  hw(fd, sub) {
    const title = fd.get('title').trim(), nc = (fd.get('newCourse') || '').trim(), due = fd.get('due') || fd.get('dueq'), id = fd.get('id');
    if (!title) return toast('' + tx('写一下内容', 'Type something first') + ''); if (!C.isDate(due)) return toast('' + tx('选一下哪天', 'Pick a date') + '');
    const m2 = (fd.get('mins2') || '').trim(), p2 = (fd.get('prep2') || '').trim(), isEx = fd.get('kind') === 'exam';
    if (m2 && !(C.num(m2, 1, 600) != null && Number.isInteger(Number(m2)))) return toast('' + tx('要多久：写 1 到 600 的整数（分钟）', 'Duration: a whole number from 1 to 600 (minutes)') + ''); if (isEx && p2 && !(C.num(p2, 0, 14) != null && Number.isInteger(Number(p2)))) return toast('' + tx('提前几天：写 0 到 14 的整数', 'Days ahead: a whole number from 0 to 14') + '');
    if (stale()) return;
    let cid = fd.get('course') || '';
    if (nc && !S.courses.some(c => c.name === nc) && S.courses.length >= C.MAX.courses) return tooMany();
    const r = mutate(() => { if (nc) cid = (S.courses.find(c => c.name === nc) || C.addCourse(S, { name: nc })).id; const d = { title, courseId: cid, due, time: fd.get('time'), kind: fd.get('kind'), note: fd.get('note'), mins: m2 || fd.get('mins'), prep: p2 || fd.get('prep') }; return id ? C.editHw(S, id, d) : C.addHw(S, d, now()); }, id ? '' + tx('改好了', 'Saved') + '' : '' + tx('记下了', 'Added') + '');
    if (!r) return; if (sub === 'more') openSheet('hw', { kind: r.kind, keep: { courseId: cid, due } }); else leave(true);
  },
  score(fd) {
    const score = C.num(fd.get('score'), 0, 10000), full = C.num(fd.get('full'), 0.01, 10000), nc = (fd.get('newCourse') || '').trim();
    if (score == null || full == null) return toast('' + tx('得分和满分要写数字', 'Score and “out of” both need to be numbers') + ''); let cid = fd.get('course');
    if (!cid && !nc) return toast('' + tx('选一门课', 'Pick a class') + ''); if (stale()) return;
    if (!cid && !S.courses.some(c => c.name === nc) && S.courses.length >= C.MAX.courses) return tooMany();
    const r = mutate(() => { if (!cid) cid = (S.courses.find(c => c.name === nc) || C.addCourse(S, { name: nc })).id; return C.addItem(S, cid, { name: fd.get('name'), score, full, hwId: fd.get('hwId') }, today()); }, '' + tx('分数记下了', 'Score added') + '', { fail: '' + tx('没记上。可能是这份作业换了课、已经记过分数，或者这门课记满 400 个了。关掉重开再试', 'Couldn’t add that score. Close this and try again') + '' });
    if (r) leave(true);
  },
  course(fd) {
    const g = fd.get('grade').trim(), cr = fd.get('credits').trim(), d = { name: fd.get('name'), credits: cr, level: fd.get('level'), grade: g }, id = fd.get('id');
    if (g !== '' && C.num(g, 0, 150) == null) return toast('' + tx('总评写 0 到 150 之间的数字，或者空着', 'Grade: a number from 0 to 150, or leave it blank') + '');
    if (cr !== '' && C.num(cr, 0.1, 30) == null) return toast('' + tx('学分写 0.1 到 30 之间的数字', 'Credits: a number from 0.1 to 30') + ''); if (stale()) return;
    if (!id && S.courses.length >= C.MAX.courses) return tooMany();
    if (mutate(() => { S.settings.lvAuto = true; /* 自己动过课了：以后读学校数据不再替你猜类型、开加权 */ return id ? C.editCourse(S, id, d) : C.addCourse(S, d); }, id ? '' + tx('改好了', 'Saved') + '' : '' + tx('加上了', 'Added') + '')) closeSheet();
  },
  gpaset(fd) {
    const scale = fd.get('scale'), t = fd.get('target').trim(); let b = S.settings.bands;
    if (scale === 'custom') { b = C.parseBands(fd.get('bands')); if (typeof b === 'string') return toast(b); }
    if (t !== '' && C.num(t, 0, C.MAX.gpa) == null) return toast(`${tx(`目标写 0 到 ${C.MAX.gpa} 之间的数字，或者空着`, `Goal: a number from 0 to ${C.MAX.gpa}, or leave it blank`)}`); if (stale()) return;
    if (mutate(() => { Object.assign(S.settings, { scale, bands: b, lvAuto: true, weighted: fd.get('weighted') === 'on', target: C.num(t, 0, C.MAX.gpa) }); }, '' + tx('改好了', 'Saved') + '')) closeSheet();
  },
  workout(fd) {
    const m = fd.get('minutes').trim(), id = fd.get('id'), d = { type: C.untr(fd.get('type2').trim(), C.TYPEW) || fd.get('type'), minutes: m || fd.get('minq'), note: fd.get('note'), date: fd.get('date') };
    if (m !== '' && C.num(m, 1, 1440) == null) return toast('' + tx('分钟数写 1 到 1440 之间的数字', 'Enter minutes from 1 to 1,440') + '');
    if (d.date > today()) return toast('' + tx('还没到那一天', 'Choose today or an earlier date') + ''); if (stale()) return;
    if (mutate(() => id ? C.editWorkout(S, id, d) : C.addWorkout(S, d, today()), id ? '' + tx('改好了', 'Saved') + '' : '' + tx('记下了 ✓', 'Logged ✓') + '', { fail: id ? '' : '' + tx('训练记满 5000 次了，这一天又比哪条都早，没能记进去。先备份，再删掉一些旧的', 'You’ve hit 5,000 workouts and this one is older than all of them, so it wasn’t added. Back up, then delete some old ones') + '' })) closeSheet();
  },
  routine(fd) {
    const lines = i => fd.get('r' + i).split('\n').map(l => l.trim()).filter(Boolean).map(l => { const same = S.settings.routine[i].find(m => m.name + (m.sets ? ' ' + m.sets : '') === l); if (same) return { name: same.name, sets: same.sets }; /* 这一行没改：原来怎么分的名字和组数就还怎么分，换了语言再保存也不会变 */ return parseMove(l); }), all = WD.map((_, i) => lines(i));
    const over = all.findIndex(l => l.length > C.MAX.moves), dup = all.findIndex(l => new Set(l.map(m => m.name)).size !== l.length), long = all.findIndex(l => l.some(m => [...m.name].length > 20 || [...m.sets].length > 20));
    if (over >= 0) return toast(`${tx(`${wd(over)}写了 ${all[over].length} 个，一天最多 ${C.MAX.moves} 个`, `${wd(over)}: ${all[over].length} exercises, but the limit is ${C.MAX.moves} a day`)}`); if (dup >= 0) return toast(`${tx(`${wd(dup)}有两个动作同名，改个名字区分开`, `${wd(dup)}: two exercises have the same name. Rename one`)}`); if (long >= 0) return toast(`${tx(`${wd(long)}有一行太长了：动作名和组数各不超过 20 个字`, `${wd(long)}: one line is too long. Name and sets can be up to 20 characters each`)}`);
    if (stale()) return; if (mutate(() => { const t = today(), w = C.dow(t), was = JSON.stringify(S.settings.routine[w]), names = S.settings.routine[w].map(m => m.name), on = S.moves[t] || [], allWas = names.length > 0 && names.every(x => on.includes(x)); if (!all.every((l, i) => C.setRoutine(S, i, l))) return null; C.fixAuto(S, t, JSON.stringify(S.settings.routine[w]) !== was && !allWas); return true; }, '' + tx('动作改好了', 'Exercises saved') + '')) closeSheet(); // 今天的清单确实变了、而且原来没全做完：才可能补记一次训练
  },
  lift(fd) { const t = today(); if (stale()) return; const rt = S.settings.routine[C.dow(t)].filter(m => fd.has(liftKey(m.name))); if (mutate(() => rt.every(m => C.setLift(S, t, m.name, fd.get(liftKey(m.name)) || '')) || null, '' + tx('记下了', 'Added') + '', { fail: '' + tx('没记上：今天记的动作太多了', 'Couldn’t save: too many exercises logged today') + '' })) closeSheet(); }, // 只存表单里有的那些动作，按名字对，不按第几个
  menu(fd) {
    const all = C.MEALS.map((_, i) => [...new Set(fd.get('m' + i).split('\n').map(x => x.trim()).filter(Boolean))]), over = all.findIndex(l => l.length > C.MAX.moves), long = all.findIndex(l => l.some(x => [...x].length > 20));
    if (over >= 0) return toast(`${tx(`${C.MEALS[over]}写了 ${all[over].length} 样，每餐最多 ${C.MAX.moves} 样`, `${C.tr(C.MEALS[over])}: ${all[over].length} items, but the limit is ${C.MAX.moves} per meal`)}`); if (long >= 0) return toast(`${tx(`${C.MEALS[long]}有一样太长了，每样不超过 20 个字`, `${C.tr(C.MEALS[long])}: one item is too long. Use up to 20 characters per item`)}`);
    if (stale()) return; if (mutate(() => all.every((l, i) => C.setMenu(S, C.MEALS[i], l)) || null, '' + tx('改好了', 'Saved') + '')) closeSheet();
  },
  key(fd) { const raw = fd.get('key').trim(), m = /(?:^|#k=)([A-Za-z0-9_-]{43})$/.exec(raw); if (!m) return toast('' + tx('这不像密钥：应该是 43 个字符，或者以 #k= 加 43 个字符结尾的链接', 'That doesn’t look like a key. It should be 43 characters, or a link ending in #k= plus 43 characters') + ''); adoptKey(m[1], r => { toast(KEYMSG[r]); if (r === 'ok' || r === 'same') { closeSheet(); toast(KEYMSG[r]); pullSync(true); } }); },
  endat(fd) { const v = fd.get('endAt'); if (!C.isTime(v)) return toast('' + tx('选一个时间', 'Pick a time') + ''); if (stale()) return; if (mutate(() => C.setEndAt(S, v), `${tx(`改好了：每天 ${v} 前做完`, `Saved: finish by ${C.tm(v)} every day`)}`)) redraw(); },
  since(fd) { const d = fd.get('since'); if (!C.isDate(d)) return toast('' + tx('选一个日期', 'Pick a date') + ''); if (stale()) return; let r = null; if (mutate(() => (r = C.setSince(S, d)), `${tx(`改好了：从 ${fmtD(d)} 起算`, `Saved: starting ${fmtD(d)}`)}`, { fail: '' + tx('放在一边的太多了，没改成', 'That would hide too many assignments, so nothing was changed') + '' })) { closeSheet(); if (r.out || r.back) toast(`${tx(`改好了：从 ${fmtD(d)} 起算`, `Saved: starting ${fmtD(d)}`)}${r.out ? `${tx(`，${r.out} 份更早的先放一边`, `, ${P(r.out, 'earlier assignment')} hidden`)}` : ''}${r.back ? `${tx(`，${r.back} 份拿回来了`, `, ${r.back} brought back`)}` : ''}`, undoTok && undoTok.before); pullSync(false, true); } },
  plan(fd) {
    if (planVals(fd).some(v => v.trim().length > 24)) return toast(tx('一天最多 24 个字', 'That’s too long for one day. Shorten it a bit'));
    const g = fd.get('goal').trim(); if (g !== '' && C.num(g, 1, 14) == null) return toast('' + tx('每周次数写 1 到 14，或者空着', 'Workouts per week: 1 to 14, or leave it blank') + ''); if (stale()) return;
    const n = (() => { const x = revive(JSON.stringify(S)); C.setPlan(x, planVals(fd), g); return C.workoutTarget(x); })(); // 排了动作的天也算，和页面上显示的目标是同一个数
    if (mutate(() => C.setPlan(S, planVals(fd), g), n ? `${tx(`改好了：每周目标 ${n} 次`, `Saved: weekly goal is ${n}`)}` : '' + tx('改好了：现在没有定每周目标', 'Saved: no weekly goal set') + '')) closeSheet();
  },
  weight(fd) { const d = fd.get('date') || today(); if (d > today()) return toast('' + tx('还没到那一天', 'Choose today or an earlier date') + ''); if (C.num(fd.get('kg'), 20, 400) == null) return toast('' + tx('体重写 20 到 400 之间的数字', 'Enter a weight from 20 to 400') + ''); if (mutate(() => C.setWeight(S, d, fd.get('kg')), '' + tx('记下了', 'Added') + '', { fail: '' + tx('体重记满 3000 天了，这一天又比哪条都早，没能记进去', 'You’ve hit 3,000 weight entries and this one is older than all of them, so it wasn’t added') + '' })) closeSheet(); },
  food(fd) { if (!fd.get('text').trim()) return toast('' + tx('写一下吃了什么', 'Type what you ate') + ''); if (mutate(() => C.addFood(S, today(), { text: fd.get('text'), meal: fd.get('meal') }, now()), '' + tx('记下了', 'Added') + '', { fail: '' + tx('今天已经记满 40 条了', 'You’ve hit today’s limit of 40 entries') + '' })) closeSheet(); },
  goals(fd) { if (stale()) return; if (mutate(() => C.setGoals(S, goalVals(fd.get('goals')), today()), '' + tx('改好了', 'Saved') + '')) closeSheet(); },
  win(fd) { if (!fd.get('text').trim()) return toast('' + tx('写一下内容', 'Type something first') + ''); if (mutate(() => C.addWin(S, fd.get('text'), today()), '' + tx('写进这周的更新记录了', 'Added to this week’s log') + '')) closeSheet(); },
  import(fd) { const t = fd.get('text').trim(); t ? restore(t) : toast('' + tx('先把备份文字贴进来', 'Paste the backup text first') + ''); },
};

// ---------- 事件 ----------
document.addEventListener('click', e => { const el = e.target.closest('[data-a]'); if (el && A[el.dataset.a]) A[el.dataset.a](el.dataset, el); });
document.addEventListener('submit', e => { e.preventDefault(); const f = F[e.target.dataset.f]; if (f) f(new FormData(e.target), e.submitter ? e.submitter.value : '', e.target); });
document.addEventListener('change', e => {
  const t = e.target, form = t.form;
  if (t.id === 'file' && t.files[0]) { if (t.files[0].size > 2e7) return toast('' + tx('文件太大，不像是日更的备份', 'That file is too big to be a backup from this app') + ''); const r = new FileReader(); r.onload = () => restore(String(r.result)); r.onerror = () => toast('' + tx('读不了这个文件', 'Can’t read that file') + ''); r.readAsText(t.files[0]); return; }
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
const KEYMSG = { ok: '' + tx('密钥存好了，这台设备以后能读学校作业了', 'Key saved. This device can now read school assignments') + '', same: '' + tx('这把密钥已经在这台设备上了', 'This key is already on this device') + '', fail: '' + tx('密钥没存上：关掉无痕模式再试一次', 'Couldn’t save the key. Turn off private browsing and try again') + '', wrong: '' + tx('这把密钥解不开学校作业，没有存', 'This key can’t unlock your school data, so it wasn’t saved') + '', keep: '' + tx('现在没法验这把新密钥，原来那把先留着没换', 'Can’t verify the new key right now. Your existing key is still in use') + '', nocrypto: '' + tx('这个浏览器解不开加密的内容', 'This browser can’t decrypt the data') + '' };
// 网上那份加密的文件。太大的不要（正常只有几十 KB）
const getEnc = () => fetch('sync.enc', { cache: 'no-store' }).then(r => r.ok ? r.text() : null).then(t => { if (t == null) return null; if (t.length > 5e6) throw new Error('too big'); return JSON.parse(t); });
let syncBusy = false, syncLater = 0;
function pullSync(say, quiet) {
  if (syncBusy || !/^https?:$/.test(location.protocol)) { if (say) toast('' + tx('现在读不了', 'Can’t sync right now') + ''); return; }
  const key = syncKey(); if (!onLocal && !key) { if (say) toast('' + tx('这台设备上还没有密钥，读不了学校作业', 'This device doesn’t have the key yet, so it can’t read school assignments') + ''); return; }
  if (!onLocal && !(window.crypto && crypto.subtle)) { if (say) toast('' + tx('这个浏览器解不开加密的内容', 'This browser can’t decrypt the data') + ''); return; }
  if (undoTok && !say) { clearTimeout(syncLater); syncLater = setTimeout(() => pullSync(false, quiet), 7000); return; } // 刚做完一件事、“撤销”还亮着：等它过去再并，不把撤销的机会顶掉
  syncBusy = true; let stage = 'net';
  const get = onLocal ? fetch('sync.json', { cache: 'no-store' }).then(r => r.ok ? r.json() : null) : getEnc().then(b => { if (!b) return null; stage = 'key'; return C.openSealed(b, key); });
  get.then(d => {
    syncBusy = false; if (!d || typeof d.at !== 'string') { if (say) toast('' + tx('助手还没有读过学校作业', 'No school data has been synced yet') + ''); return; }
    if (undoTok && !say) { clearTimeout(syncLater); syncLater = setTimeout(() => pullSync(false, quiet), 7000); return; } // 等回音的这一会儿里刚做了一件事：也先不并
    syncFromStorage();
    const probe = C.applySync(revive(JSON.stringify(S)), d, now()); // 先在一份副本上试：不对的、旧的，就不去动真的记录
    if (!probe) { if (say) toast('' + tx('读到的内容不对，没有用', 'The synced data looked wrong, so it wasn’t used') + ''); return; } if (probe.old) { if (say) toast('' + tx('没有新的', 'Nothing new') + ''); return; }
    let r = null; if (!mutate(() => (r = C.applySync(S, d, now())), '') || !r) return; planAgain();
    const bits = []; if (r.added) bits.push(`${tx(`新作业 ${r.added} 份`, `${P(r.added, 'new assignment')}`)}`); if (r.done) bits.push(`${tx(`${r.done} 份已交`, `${r.done} turned in`)}`); if (r.courses) bits.push(`${tx(`新课 ${r.courses} 门`, `${P(r.courses, 'new class', 'new classes')}`)}`); if (r.changed) bits.push(`${tx(`${r.changed} 处有改动`, `${P(r.changed, 'change')}`)}`); if (r.wOn) bits.push('' + tx('认出 AP、IB 或荣誉课，GPA 主数改按加权，在“怎么算”里能改回', 'weighted GPA is now on (change it in GPA settings)') + ''); else if (r.lv) bits.push(`${tx(`${r.lv} 门课认成了 AP、IB 或荣誉课，GPA 重新算了`, `${P(r.lv, 'class', 'classes')} recognized as AP, IB, or honors, GPA recalculated`)}`); if (r.unsure) bits.push(`${tx(`${r.unsure} 份学校说交了，迟没迟要你确认`, `${P(r.unsure, 'submission')} to confirm`)}`);
    if ((bits.length && !quiet) || say || r.unsure || r.wOn || r.lv) toast(bits.length ? tx('学校作业：', 'Synced: ') + bits.join(tx('，', ', ')) : tx('没有新的', 'Nothing new')); if (sheet && sheet.name === 'sync') redraw(); // 表单里写了一半的日期留着
  }, () => { syncBusy = false; if (say || stage === 'key') toast(stage === 'key' ? '' + tx('解不开学校作业：这台设备上的密钥不对，或者文件坏了', 'Can’t unlock school data: this device’s key is wrong, or the file is damaged') + '' : '' + tx('现在读不了', 'Can’t sync right now') + ''); });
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
