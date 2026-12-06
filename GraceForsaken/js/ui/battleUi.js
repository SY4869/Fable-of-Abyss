// ===================================================================
// 戦闘準備（配置）→ 戦闘画面
//
// 戦場は必ず 6 マスを横一列で表示する:  自3 | 自2 | 自1 | 敵1 | 敵2 | 敵3
// 1マスに何体いても、マスの幅は変えずにマス内でトークンを縮小して収める。
//
// 戦闘画面は「表示（BattleView）」と「進行役（ドライバー）」に分かれている。
//   ・ストーリー／ゴースト対戦 … 手元の戦闘エンジンを動かす（BattleFlow.battleScreen）
//   ・リアルタイム対戦       … サーバーから届いた結果を再生する（js/ui/pvpScreens.js）
// どちらも BattleActions（js/core/actions.js）の同じ形式のデータで BattleView を動かす。
// ===================================================================

/** 戦場の6マス（左から 自3 自2 自1 敵1 敵2 敵3） */
const FIELD_CELLS = [
  { side: 'ALLY', area: 3 }, { side: 'ALLY', area: 2 }, { side: 'ALLY', area: 1 },
  { side: 'ENEMY', area: 1 }, { side: 'ENEMY', area: 2 }, { side: 'ENEMY', area: 3 },
];

function cellKey(side, area) { return side + ':' + area; }

/**
 * 6マスの戦場を組み立てる。
 * fill(cell, cellNode, unitsBox) で各マスの中身を詰める。
 */
function buildFieldRow(fill) {
  const row = el('div', { class: 'field-row' });
  FIELD_CELLS.forEach(c => {
    const units = el('div', { class: 'cell-units' });
    const cell = el('div', { class: 'cell ' + (c.side === 'ALLY' ? 'ally' : 'enemy') + ' area-' + c.area, 'data-cell': cellKey(c.side, c.area) }, [
      el('div', { class: 'cell-label' }, [
        el('b', { text: (c.side === 'ALLY' ? '自' : '敵') + c.area }),
        el('small', { text: AREA_LABEL[c.area] }),
      ]),
      units,
    ]);
    fill(c, cell, units);
    units.setAttribute('data-count', String(units.children.length));
    row.appendChild(cell);
  });
  return row;
}

/** 配置画面用：戦闘前のユニットから表示用データを作る */
function prepView(u) {
  return {
    uid: u.uid, side: u.side, displayName: u.displayName, portrait: u.portrait, element: u.element,
    range: u.range, area: u.area, alive: true, hp: u.maxHp, maxHp: u.maxHp, mp: u.maxMp, maxMp: u.maxMp,
    shield: 0, isBoss: u.isBoss, isGuest: u.isGuest, buffs: [], skills: u.skills,
  };
}

/** 戦場上のユニット表示（v は BattleActions.unitView の形式） */
function unitToken(v, opt) {
  opt = opt || {};
  const badges = [];
  if (v.stealth) badges.push(['隠', 'good', '隠密']);
  if (v.brainwashed) badges.push(['洗', 'bad', '洗脳']);
  if (v.doom) badges.push(['死' + v.doom, 'bad', 'リーサルカウント 残り' + v.doom]);
  if (v.shield > 0) badges.push(['盾', 'good', 'シールド ' + v.shield]);
  (v.buffs || []).forEach(b => { if (!b.stealth) badges.push([b.name.slice(0, 1), '', b.name]); });
  const hpRate = v.maxHp ? Math.max(0, v.hp) / v.maxHp : 0;
  return el('div', {
    class: 'token ' + (v.side === 'ALLY' ? 'ally' : 'enemy') + (opt.cls ? ' ' + opt.cls : ''),
    'data-uid': v.uid,
    title: v.displayName + (v.isBoss ? '（ボス）' : '') + (v.isGuest ? '（ゲスト）' : '') +
      '\n' + ELEMENTS[v.element].name + '属性 / 射程' + v.range +
      '\nHP ' + Math.max(0, v.hp) + '/' + v.maxHp + '  MP ' + v.mp + '/' + v.maxMp,
  }, [
    el('div', { class: 'tk-face' }, [
      faceIcon(v),
      elementIcon(v.element),
      v.isBoss ? el('span', { class: 'tk-boss', text: 'BOSS' }) : null,
      v.isGuest ? el('span', { class: 'tk-guest', text: 'GUEST' }) : null,
    ]),
    el('div', { class: 'tk-name', text: v.displayName }),
    el('div', { class: 'tk-bars' }, [
      el('div', { class: 'bar hp' }, [el('i', { style: 'width:' + hpRate * 100 + '%' })]),
      el('div', { class: 'bar mp' }, [el('i', { style: 'width:' + (v.maxMp ? (v.mp / v.maxMp * 100) : 0) + '%' })]),
    ]),
    el('div', { class: 'tk-hp', text: Math.max(0, v.hp) + '/' + v.maxHp + (v.shield > 0 ? ' +' + v.shield : '') }),
    badges.length ? el('div', { class: 'tk-badges' },
      badges.slice(0, 4).map(([t, c, full]) => el('span', { class: 'bdg ' + c, title: full, text: t }))) : null,
  ]);
}

function fieldInfo(field) {
  return el('div', { class: 'field-info frame' }, [
    el('div', { class: 'fi-name' }, [
      el('b', { text: FIELD_TIME[field.time].name + ' × ' + FIELD_LOCATION[field.location].name }),
    ]),
    el('div', { class: 'fi-label', text: 'FIELD EFFECT' }),
    el('div', { class: 'fi-desc', text: FIELD_TIME[field.time].desc }),
    el('div', { class: 'fi-desc', text: FIELD_LOCATION[field.location].desc }),
  ]);
}

// ===================================================================
// 戦闘後の「ログ確認」と、勝敗の演出
// ===================================================================
const BattleLog = {
  source: null,     // 直近の戦闘画面のログ欄（createBattleView が設定する）

  /** 直近の戦闘のログをモーダルで開く（結果の小窓の上に重ねて出す） */
  open() {
    const lines = this.source ? Array.from(this.source.children) : [];
    App.modal(close => {
      const box = el('div', { class: 'log battle-log-view' }, lines.length
        ? lines.map(n => el('div', { class: n.className, text: n.textContent }))
        : [el('div', { class: 'faint', text: 'ログはありません。' })]);
      // 最後（決着）が見えるように一番下から表示する
      setTimeout(() => { box.scrollTop = box.scrollHeight; }, 0);
      return el('div', {}, [
        el('h2', { text: '戦闘ログ' }),
        el('div', { class: 'sub-en', text: 'BATTLE LOG' }),
        box,
        el('div', { class: 'row end', style: 'margin-top:14px' }, [
          el('button', { class: 'btn', 'data-se': 'cancel', text: '閉じる', onclick: close }),
        ]),
      ]);
    }, { wide: true });
  },

  /** 結果の小窓に置く「ログ確認」ボタン（押しても結果の小窓は閉じない） */
  button() {
    return el('button', { class: 'btn', 'data-keep': '1', text: 'ログ確認', onclick: () => BattleLog.open() });
  },
};

/**
 * 勝敗の演出（盤面の上に VICTORY / DEFEAT を出す）。終わったら done()
 * result: 'win' | 'lose' | 'draw'
 */
function playBattleEnding(result, done) {
  const label = { win: ['VICTORY', '勝利'], lose: ['DEFEAT', '敗北'], draw: ['DRAW', '引き分け'] }[result] || ['DRAW', '引き分け'];
  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const node = el('div', { class: 'battle-ending ' + (result in { win: 1, lose: 1 } ? result : 'draw') }, [
    el('div', { class: 'be-band' }, [
      el('div', { class: 'be-title', text: label[0] }),
      el('div', { class: 'be-sub', text: label[1] }),
    ]),
  ]);
  document.body.appendChild(node);
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    node.classList.add('out');
    setTimeout(() => node.remove(), 400);
    done();
  };
  // タップで演出を飛ばせる
  node.addEventListener('click', finish);
  setTimeout(finish, reduce ? 900 : 2600);
}

// ===================================================================
// BattleView … 戦闘画面の表示と操作（進行役から state を受け取って描画する）
//
// cfg: { title, en, bgm, field, onBack, extra:[node], onAction(action),
//        headRight: node（相手の名前など）, timer: true（手番タイマーを表示） }
// state:
//   field, round, units:[unitView], order:[uid], actorUid,
//   mine（自分が操作する手番か）, legal:[BattleActions.legal の項目] | null,
//   waitText（相手の手番中の表示）, finished
// ===================================================================
function createBattleView(cfg) {
  const state = {
    field: cfg.field, round: 0, units: [], order: [], actorUid: null,
    mine: false, legal: null, waitText: '', finished: false,
  };
  const POPUP_MS = 2200;             // css の .popup のアニメーション時間と合わせる
  const DYING_MS = 900;              // css の .token.dying のアニメーション時間と合わせる
  const FAIL_SE_DELAY_MS = 600;      // 戦闘不能のSEを攻撃のSEから遅らせる時間
  const popups = [];                 // 次の描画で貼るダメージ数値
  const activePopups = [];           // 表示中のダメージ数値
  const sounds = [];                 // 次の描画で鳴らす効果音
  let bgField = cfg.field.time + cfg.field.location;
  let busy = false;                  // 演出中（入力を受け付けない）
  let timerEnd = null, timerHandle = null;

  App.setBackground('battle', fieldScene(cfg.field));
  if (cfg.bgm) Sound.playBgm(cfg.bgm);

  const cutinLayer = el('div', { class: 'cutin-layer' });
  const hud = el('div', { class: 'battle-hud' });
  const fieldBox = el('div', { class: 'battle-field' });
  const targetBar = el('div', { class: 'target-bar' });
  const banner = el('div', { class: 'battle-banner' });
  const actorBox = el('div', { class: 'actor-panel panel frame' });
  const cmdBox = el('div', { class: 'cmd-panel panel frame' });
  const timerBox = el('div', { class: 'turn-timer' });
  const logBox = el('div', { class: 'log' });
  // スマホ（css の「スマホの戦闘画面」と同じ条件）では、ログは盤面に重ねて出すので最初は閉じておく
  const COMPACT_BATTLE_QUERY = '(max-height: 500px), (max-width: 720px)';
  const compact = window.matchMedia && window.matchMedia(COMPACT_BATTLE_QUERY).matches;
  const logWrap = el('div', { class: 'log-wrap' + (compact ? ' closed' : '') }, [logBox]);
  BattleLog.source = logBox;

  const ui = {
    mode: 'IDLE',          // 'IDLE' | 'TARGET_UNIT' | 'TARGET_AREA' | 'CONFIRM'
    entry: null,           // 選択中の行動（legal の項目）
    units: [], areas: [], targetSide: null,
    healFor: null,         // 反魂: 選んだ攻撃対象の uid（この後、回復する味方を選ぶ）
    inspect: null,         // タップで確認中のユニット uid
  };

  const logToggle = el('button', {
    class: 'btn small ghost', text: 'ログ',
    onclick: () => { logWrap.classList.toggle('closed'); },
  });

  const helpBtn = el('button', {
    class: 'btn small ghost help-btn', text: '相性・状態',
    onclick: () => BattleHelp.openGuide(),
  });

  const root = el('div', { class: 'screen battle' }, [
    topbar(cfg.title, {
      en: cfg.en || 'BATTLE', wallet: false, extra: [cfg.headRight || null, helpBtn, logToggle].concat(cfg.extra || []).filter(Boolean),
      onBack: cfg.onBack,
    }),
    hud, banner, fieldBox, targetBar, cutinLayer,
    el('div', { class: 'battle-bottom' }, [actorBox, el('div', { class: 'cmd-col' }, [timerBox, cmdBox])]),
    logWrap,
  ]);

  const unitOf = (uid) => state.units.find(u => u.uid === uid) || null;

  // ---------- ログ ----------
  const appendLog = (text, kind) => {
    logBox.appendChild(el('div', { class: kind || 'info', text: text }));
    while (logBox.children.length > 300) logBox.removeChild(logBox.firstChild);
    logBox.scrollTop = logBox.scrollHeight;
  };

  // ---------- 描画 ----------
  const renderHud = () => {
    clear(hud);
    hud.appendChild(el('div', { class: 'turn-box frame' }, [
      el('small', { text: 'TURN' }),
      el('b', { text: String(Math.max(1, state.round)).padStart(2, '0') }),
    ]));
    hud.appendChild(el('div', { class: 'order-box frame' }, [
      el('small', { text: 'TURN ORDER' }),
      el('div', { class: 'order-strip' }, state.order.map((uid, i) => {
        const u = unitOf(uid);
        if (!u) return null;
        return el('div', {
          class: 'order-unit ' + (u.side === 'ALLY' ? 'ally' : 'enemy') + (i === 0 && uid === state.actorUid ? ' now' : ''),
          title: u.displayName,
        }, [faceIcon(u, { class: 'mini' })]);
      })),
    ]));
    hud.appendChild(fieldInfo(state.field));
  };

  const renderField = () => {
    // カットインで遅れないよう、戦場にいるキャラクターの立ち絵を先に読んでおく（読み込み済みなら何もしない）
    ArtStore.preload(state.units);
    clear(fieldBox);
    let rangeCells = [];
    if (ui.mode === 'TARGET_AREA') rangeCells = ui.areas.map(a => cellKey(ui.targetSide, a));
    else if (ui.mode !== 'IDLE') rangeCells = ui.units.map(uid => { const u = unitOf(uid); return u ? cellKey(u.side, u.area) : ''; });

    fieldBox.appendChild(buildFieldRow((c, cell, units) => {
      const key = cellKey(c.side, c.area);
      if (rangeCells.indexOf(key) >= 0) cell.classList.add('in-range');
      if (ui.mode === 'TARGET_AREA' && rangeCells.indexOf(key) >= 0) {
        cell.classList.add('selectable');
        cell.addEventListener('click', () => commit({ area: c.area }));
      }
      const nowMs = Date.now();
      const isDying = u => !u.alive && dying[u.uid] && nowMs - dying[u.uid] < DYING_MS;
      state.units.filter(u => (u.alive || isDying(u)) && u.side === c.side && u.area === c.area).forEach(u => {
        if (isDying(u)) {
          // 倒れたキャラはその場でフェードアウトしてから消える（再描画しても続きから）
          const t = unitToken(u, { cls: 'dying' });
          t.style.animationDelay = -(nowMs - dying[u.uid]) + 'ms';
          units.appendChild(t);
          return;
        }
        const cls = [];
        if (u.uid === state.actorUid) cls.push('active');
        if (ui.mode === 'TARGET_UNIT' && ui.units.indexOf(u.uid) >= 0) cls.push('targetable');
        if (ui.mode === 'CONFIRM' && ui.units.indexOf(u.uid) >= 0) cls.push('affected');
        if (u.uid === ui.inspect) cls.push('selected');
        const t = unitToken(u, { cls: cls.join(' ') });
        t.addEventListener('click', (e) => {
          e.stopPropagation();
          if (ui.mode === 'TARGET_UNIT') {
            if (ui.units.indexOf(u.uid) >= 0) commit({ targetId: u.uid });
            return;
          }
          if (ui.mode === 'TARGET_AREA') {
            if (ui.areas.indexOf(u.area) >= 0 && ui.targetSide === u.side) commit({ area: u.area });
            return;
          }
          ui.inspect = ui.inspect === u.uid ? null : u.uid;
          render();
        });
        units.appendChild(t);
      });
    }));

    // ダメージ数値（アイコンの右上。多段ヒットは縦に積む）
    // 盤面は頻繁に作り直されるので、表示中の数値は時刻つきで保持し、描画のたびに貼り直す。
    const now = Date.now();
    const perUnit = {};
    popups.splice(0).forEach(p => {
      const n = perUnit[p.uid] = (perUnit[p.uid] || 0) + 1;
      activePopups.push(Object.assign({ t0: now + (n - 1) * 120 }, p));
    });
    for (let i = activePopups.length - 1; i >= 0; i--) {
      if (now - activePopups[i].t0 > POPUP_MS) activePopups.splice(i, 1);
    }
    const stacks = {};
    activePopups.forEach(p => {
      const face = fieldBox.querySelector('[data-uid="' + p.uid + '"] .tk-face');
      if (!face) return;
      let stack = stacks[p.uid];
      if (!stack) { stack = stacks[p.uid] = el('div', { class: 'dmg-stack' }); face.appendChild(stack); }
      stack.appendChild(el('span', {
        class: 'popup ' + p.cls, text: p.text,
        style: 'animation-delay:' + (p.t0 - now) + 'ms',   // 途中から再開（負の値）
      }));
    });
    sounds.splice(0).forEach(fn => fn());
  };

  const renderActor = () => {
    clear(actorBox);
    const actor = unitOf(state.actorUid);
    const u = unitOf(ui.inspect) || actor;
    if (!u) return;
    const s = u.stats || {};
    const isActor = u === actor;
    actorBox.appendChild(el('div', { class: 'actor-head' }, [
      faceIcon(u, { class: 'medium' }),
      el('div', { class: 'actor-title' }, [
        el('small', { text: isActor ? (u.side === 'ALLY' ? (state.mine ? (u.isGuest ? 'YOUR TURN（GUEST）' : 'YOUR TURN') : 'ALLY TURN') : 'ENEMY TURN') : '確認中' }),
        el('b', { text: u.displayName }),
        el('div', { class: 'row' }, [
          elementChip(u.element),
          el('span', { class: 'tag', text: (u.side === 'ALLY' ? '自' : '敵') + u.area + ' ' + AREA_LABEL[u.area] }),
        ]),
      ]),
    ]));
    const bar = (label, cls, cur, max) => el('div', { class: 'gauge ' + cls }, [
      el('span', { class: 'g-label', text: label }),
      el('div', { class: 'bar ' + cls }, [el('i', { style: 'width:' + (max ? Math.max(0, cur) / max * 100 : 0) + '%' })]),
      el('span', { class: 'g-num', text: Math.max(0, cur) + ' / ' + max }),
    ]);
    actorBox.appendChild(bar('HP', 'hp', u.hp, u.maxHp));
    actorBox.appendChild(bar('MP', 'mp', u.mp, u.maxMp));
    actorBox.appendChild(el('div', { class: 'stat-list compact' }, [
      ['速度', s.speed], ['物理攻撃力', s.atkPhys], ['魔法攻撃力', s.atkMag],
      ['物理防御力', s.defPhys], ['魔法防御力', s.defMag], ['射程', u.range],
    ].map(([k, v]) => el('div', { class: 'stat' }, [el('span', { text: k }), el('b', { text: String(v) })]))));
    // [表示, 説明のキー]（タップで説明を表示）
    const effects = [];
    if (u.shield > 0) effects.push(['シールド ' + u.shield, 'シールド']);
    if (u.stealth) effects.push(['隠密', '隠密']);
    if (u.brainwashed) effects.push(['洗脳', '洗脳']);
    if (u.doom) effects.push(['リーサルカウント 残り' + u.doom, 'リーサルカウント']);
    (u.buffs || []).forEach(b => effects.push([b.name + (b.dur ? '（' + b.dur + 'R）' : ''), b.name]));
    if (effects.length) {
      actorBox.appendChild(el('div', { class: 'effects' }, effects.map(([t, key]) => el('button', {
        class: 'tag tappable', text: t + ' ⓘ', title: 'タップで説明',
        onclick: e => { e.stopPropagation(); BattleHelp.explain(key); },
      }))));
    }
    // 敵のスキルは確認できない（相手のスキルはサーバーからも送られてこない）
    if (!isActor && u.side === 'ALLY' && u.skills && u.skills.length) {
      actorBox.appendChild(el('div', { class: 'faint', style: 'margin-top:6px', text: 'スキル: ' + u.skills.join(' / ') }));
    }
  };

  const renderCommands = () => {
    clear(cmdBox);
    clear(targetBar);
    targetBar.classList.remove('on');
    if (state.finished) {
      cmdBox.appendChild(el('div', { class: 'cmd-wait', text: '戦闘終了' }));
      return;
    }
    const actor = unitOf(state.actorUid);
    if (!actor) return;

    if (!state.mine || !state.legal) {
      cmdBox.appendChild(el('div', { class: 'cmd-wait' }, [
        el('span', { class: 'spinner' }),
        el('span', { text: state.waitText || (actor.displayName + ' が行動中…') }),
      ]));
      return;
    }

    // --- 対象選択中: 対象（または決定）とキャンセルを選べる ---
    if (ui.mode !== 'IDLE' && ui.entry) {
      const e = ui.entry;
      const guide = ui.mode === 'CONFIRM' ? '効果範囲を確認して「決定」してください'
        : ui.mode === 'TARGET_AREA' ? (e.type === 'move' ? '移動先のマスを選んでください' : '対象のマスを選んでください')
        : ui.healFor ? '回復する味方を選んでください'
        : '対象を選んでください';
      targetBar.classList.add('on');
      targetBar.appendChild(el('div', { class: 'tb-text' }, [
        el('b', { text: e.name }),
        el('span', { text: guide }),
        e.desc ? el('small', { text: e.desc }) : null,
      ]));
      targetBar.appendChild(el('div', { class: 'spacer' }));
      if (ui.mode === 'CONFIRM') {
        targetBar.appendChild(el('button', { class: 'btn primary', text: '決定', onclick: () => commit({}) }));
      }
      targetBar.appendChild(el('button', {
        class: 'btn ghost', 'data-se': 'cancel', text: 'キャンセル',
        onclick: () => { ui.mode = 'IDLE'; ui.healFor = null; render(); },
      }));
    }

    const desc = el('div', { class: 'cmd-desc faint', text: 'コマンドを選択してください' });
    const describe = (t) => { desc.textContent = t; };
    // 対象選択中も別のコマンドを押せば、そのコマンドに切り替わる。選択中のコマンドをもう一度押すとキャンセル。
    const sameEntry = (a, b) => !!a && !!b && a.type === b.type && (a.skillId || null) === (b.skillId || null);
    const pick = (e) => () => {
      if (ui.mode !== 'IDLE' && sameEntry(ui.entry, e)) { ui.mode = 'IDLE'; ui.entry = null; ui.healFor = null; render(); return; }
      beginTargeting(e);
    };
    const mkBtn = (text, sub, cls, enabled, onClick, help, entry) => {
      const active = ui.mode !== 'IDLE' && sameEntry(ui.entry, entry);
      const b = el('button', {
        class: 'cmd-btn ' + cls + (active ? ' active' : ''), disabled: enabled ? null : 'disabled', onclick: onClick,
      }, [el('span', { class: 'cb-name', text: text }),
        typeof sub === 'string' ? el('span', { class: 'cb-sub', text: sub }) : sub]);
      if (help) {
        b.addEventListener('pointerenter', () => describe(help));
        b.addEventListener('focus', () => describe(help));
      }
      return b;
    };

    const main = el('div', { class: 'cmd-row' });
    const quick = el('div', { class: 'cmd-row' });
    const sub = el('div', { class: 'cmd-row sub' });
    state.legal.forEach(e => {
      switch (e.type) {
        case 'attack':
          main.appendChild(mkBtn('通常攻撃', e.disabled || '行動', 'attack', !e.disabled,
            pick(e), '射程内の敵1体を攻撃する（物攻・魔攻の高い方）。', e));
          break;
        case 'skill':
        case 'quick': {
          const costText = 'MP' + e.mpCost + (e.hpCost ? ' HP' + e.hpCost : '');
          (e.type === 'quick' ? quick : main).appendChild(mkBtn(e.name, skillSub(e, costText),
            e.type + ' el-' + (e.element || 'NONE'), !e.disabled, pick(e), e.desc, e));
          break;
        }
        case 'move':
          sub.appendChild(mkBtn('移動', e.disabled || '行動', 'util', !e.disabled,
            pick(e), '隣のマスへ1マス移動する（行動を消費）。最後の前衛は後ろへ下がれない。', e));
          break;
        case 'wait':
          sub.appendChild(mkBtn('待機', '行動', 'util', true, () => {
            if (busy) return;
            ui.inspect = null;
            ui.mode = 'IDLE'; ui.entry = null; ui.healFor = null;
            send({ type: 'wait' });
          }, '何もせずにターンを終える。'));
          break;
      }
    });

    cmdBox.appendChild(el('div', { class: 'cmd-label', text: 'COMMAND' }));
    cmdBox.appendChild(main);
    if (quick.children.length) {
      cmdBox.appendChild(el('div', { class: 'cmd-label quick', text: 'QUICK（行動を消費しない）' }));
      cmdBox.appendChild(quick);
    }
    cmdBox.appendChild(sub);
    cmdBox.appendChild(desc);
    // 対象選択中は選んだコマンドを強調し、他のコマンドは少し暗くする（押せば切り替え）
    cmdBox.classList.remove('dim');   // カットイン中に付けた半透明・操作不可を戻す
    cmdBox.classList.toggle('selecting', ui.mode !== 'IDLE');
  };

  /**
   * スキルボタンの2行目: 左に属性、右に MP（使えない時はその理由）。
   * 属性のない補助・回復スキルは「補助」「回復」と出す。
   */
  function skillSub(e, costText) {
    const sk = typeof getSkill === 'function' ? getSkill(e.skillId) : null;
    const typed = sk && sk.element;
    const left = typed
      ? el('span', { class: 'cb-el el-' + e.element }, [elementIcon(e.element), el('span', { text: ELEMENTS[e.element].name + '属性' })])
      : el('span', { class: 'cb-el kind', text: sk && sk.category === 'HEAL' ? '回復' : '補助' });
    return el('span', { class: 'cb-sub cb-split' }, [left, el('span', { class: 'cb-cost', text: e.disabled || costText })]);
  }

  const renderTimer = () => {
    clear(timerBox);
    if (timerEnd === null || !state.mine || state.finished) { timerBox.classList.remove('on'); return; }
    const left = Math.max(0, Math.ceil((timerEnd - Date.now()) / 1000));
    timerBox.classList.add('on');
    timerBox.classList.toggle('urgent', left <= 10);
    timerBox.appendChild(el('span', { class: 'tt-label', text: '残り時間' }));
    timerBox.appendChild(el('b', { text: String(left) }));
    timerBox.appendChild(el('span', { class: 'tt-unit', text: '秒' }));
  };

  const render = () => {
    const key = state.field.time + state.field.location;   // フェイブル・オブ・アビスで夜になる等
    if (key !== bgField) { bgField = key; App.setBackground('battle', fieldScene(state.field)); }
    renderHud(); renderField(); renderActor(); renderCommands(); renderTimer();
  };

  // ---------- 対象選択 ----------
  // 対象が1体・1マスしかない場合も自動では実行せず、必ず選択（またはキャンセル）させる
  const beginTargeting = (e) => {
    if (busy) return;
    ui.entry = e;
    ui.inspect = null;
    ui.units = [];
    ui.areas = [];
    ui.healFor = null;
    if (e.type === 'move') {
      ui.mode = 'TARGET_AREA';
      ui.targetSide = 'ALLY';
      ui.areas = e.to.slice();
    } else if (e.type === 'attack' || e.targetKind === 'UNIT') {
      ui.mode = 'TARGET_UNIT';
      ui.units = e.targets.slice();
    } else if (e.targetKind === 'AREA') {
      ui.mode = 'TARGET_AREA';
      ui.targetSide = e.areaSide;
      ui.areas = e.areas.slice();
    } else {
      // 自分自身・全体など対象指定が不要なスキルは、効果範囲を示して決定を待つ
      ui.mode = 'CONFIRM';
      ui.units = (e.affect || []).slice();
    }
    render();
  };

  const commit = (payload) => {
    if (busy || !ui.entry) return;
    const e = ui.entry;
    // 反魂: 攻撃対象を選んだら、続けて回復する味方を選ぶ
    if (e.healTargets && !ui.healFor) {
      ui.healFor = payload.targetId;
      ui.units = e.healTargets.slice();
      render();
      return;
    }
    ui.mode = 'IDLE';
    ui.entry = null;
    let action;
    if (e.type === 'attack') action = { type: 'attack', targetId: payload.targetId };
    else if (e.type === 'move') action = { type: 'move', to: payload.area };
    else if (ui.healFor) action = { type: e.type, skillId: e.skillId, targetId: ui.healFor, healId: payload.targetId };
    else action = { type: e.type, skillId: e.skillId, targetId: payload.targetId, area: payload.area };
    ui.healFor = null;
    send(action);
  };

  const send = (action) => {
    busy = true;          // 結果が返るまで二重送信しない
    render();
    cfg.onAction(action);
  };

  // ---------- 行動結果の再生 ----------
  /**
   * events: BattleActions の演出イベント列、apply(): 盤面の状態を最新にする処理。
   * カットイン → 盤面更新（ダメージ数値・効果音・ログ）→ done() の順に進む。
   */
  const dying = {};          // 戦闘不能の演出中のユニット uid → 開始時刻
  const skillUses = {};      // この戦闘で自分のキャラが使ったスキル → 回数（称号「1試合で○○を3回使う」）
  const play = (events, apply, done) => {
    busy = true;
    const cutin = events.find(e => e.t === 'cutin');
    const user = cutin ? unitOf(cutin.unitId) : null;
    if (user && user.side === 'ALLY' && cutin.name) {
      skillUses[cutin.name] = (skillUses[cutin.name] || 0) + 1;
      Titles.skillUsed(cutin.name, skillUses[cutin.name]);
    }
    const finish = () => {
      if (!root.isConnected) return;
      events.forEach(e => {
        switch (e.t) {
          case 'hit':
            sounds.push(() => Sound.hitSe(e.dmgType, e.element));
            popups.push({ uid: e.unitId, text: e.value ? String(e.value) : '無効', cls: e.crit ? 'crit' : '' });
            break;
          case 'raw': popups.push({ uid: e.unitId, text: String(e.value), cls: 'raw' }); break;
          case 'miss': sounds.push(() => Sound.se('dodge')); popups.push({ uid: e.unitId, text: 'MISS', cls: 'miss' }); break;
          case 'healCast': sounds.push(() => Sound.se('heal')); break;
          case 'heal': popups.push({ uid: e.unitId, text: '+' + e.value, cls: 'heal' }); break;
          case 'auto': popups.push({ uid: e.unitId, text: 'TIME UP', cls: 'miss' }); break;
          case 'ko':
            // 攻撃のSEと重ならないよう、少し遅らせて鳴らす
            sounds.push(() => setTimeout(() => { if (root.isConnected) Sound.se('fail'); }, FAIL_SE_DELAY_MS));
            dying[e.unitId] = Date.now();
            setTimeout(() => { if (root.isConnected && !busy) render(); }, DYING_MS + 30);
            break;
          case 'log': appendLog(e.text, e.kind); break;
        }
      });
      if (apply) apply();
      busy = false;
      ui.mode = 'IDLE';
      ui.entry = null;
      render();
      if (done) done();
    };
    const actor = cutin ? unitOf(cutin.unitId) : null;
    if (!cutin || !actor || Save.data.settings.cutin === false) { finish(); return; }

    // カットイン
    cmdBox.classList.add('dim');
    targetBar.classList.remove('on');
    const node = el('div', { class: 'cutin ' + (actor.side === 'ALLY' ? 'ally' : 'enemy') + ' el-' + (cutin.element || 'NONE') }, [
      el('div', { class: 'ci-band' }),
      portraitKey(actor) ? standImg(actor, 'ci-art') : null,
      el('div', { class: 'ci-text' }, [
        el('small', { text: actor.displayName + (cutin.quick ? '　QUICK' : '') }),
        el('b', { text: cutin.name }),
      ]),
    ]);
    clear(cutinLayer);
    cutinLayer.appendChild(node);
    let ended = false;
    const end = () => {
      if (ended) return;
      ended = true;
      node.remove();
      finish();
    };
    node.addEventListener('click', end);
    setTimeout(end, CONFIG.CUTIN_MS);
  };

  /**
   * 戦闘中イベントの会話（ストーリーの「#### 戦闘中イベント」）。タップで1行ずつ送り、終わったら done()。
   * speaker: 話者の立ち絵に使うユニット
   */
  const talk = (lines, speaker, done) => {
    busy = true;
    render();
    const nameNode = el('div', { class: 'novel-name' });
    const textNode = el('div', { class: 'novel-text' });
    const art = speaker && portraitKey(speaker) ? standImg(speaker, 'talk-art') : null;
    const node = el('div', { class: 'battle-talk' }, [art, el('div', { class: 'novel-box' }, [nameNode, textNode])]);
    root.appendChild(node);
    let i = -1;
    let stopEnter = null;
    const next = () => {
      if (!root.isConnected) return;
      if (++i >= lines.length) { if (stopEnter) stopEnter(); node.remove(); busy = false; done(); return; }
      const m = /^@([^「『(（]+)(?:[(（][^)）]+[)）])?(?=[「『])/.exec(lines[i]);
      const who = m ? m[1].trim() : '';
      nameNode.textContent = who;
      nameNode.style.visibility = who ? 'visible' : 'hidden';
      textNode.textContent = m ? lines[i].slice(m[0].length) : lines[i];
      textNode.classList.remove('in');
      void textNode.offsetWidth;
      textNode.classList.add('in');
      if (art) art.classList.toggle('dim', !who);
    };
    node.addEventListener('click', next);
    stopEnter = onEnterAdvance(node, next);
    next();
  };

  const view = {
    root: root,
    state: state,
    render: render,
    unitOf: unitOf,
    appendLog: appendLog,
    play: play,
    talk: talk,
    isBusy: () => busy,
    /** 状態を差し替えて描画する */
    setState(patch) {
      Object.assign(state, patch);
      if (patch.actorUid !== undefined || patch.legal !== undefined) { ui.mode = 'IDLE'; ui.entry = null; busy = false; }
      render();
    },
    /** 手番の残り時間（ミリ秒）。null で非表示 */
    setTimer(ms) {
      clearInterval(timerHandle);
      timerEnd = ms === null || ms === undefined ? null : Date.now() + ms;
      if (timerEnd !== null) {
        timerHandle = setInterval(() => {
          if (!root.isConnected) { clearInterval(timerHandle); return; }
          renderTimer();
        }, 250);
      }
      renderTimer();
    },
    /** 画面中央の帯（相手の切断など）。null で消す */
    setBanner(text) {
      clear(banner);
      banner.classList.toggle('on', !!text);
      if (text) banner.appendChild(el('span', { text: text }));
    },
    /** 入力受付を解除する（送信が拒否された場合など） */
    unlock() { busy = false; render(); },
  };
  return view;
}

// ===================================================================
// 戦闘フロー（配置 → 戦闘）
// ===================================================================
const BattleFlow = {
  /**
   * opts: { title, field, mode, enemies, guests, winCondition, winText,
   *         intro, tutorial, bgm, onEnd }
   */
  begin(opts) {
    const party = Save.partyMasters();
    if (!party.length) {
      App.toast('先にパーティを編成してください');
      App.show(Screens.partyEdit, []);
      return;
    }
    const allies = party.map(m =>
      unitFromMaster(m, Save.skillsOf(m.id), 'ALLY', Save.placementOf(m.id)));
    (opts.guests || []).forEach(g => allies.push(g));

    App.show(BattleFlow.placementScreen, [opts, allies], { replace: false });
  },

  // -----------------------------------------------------------------
  // 戦闘準備
  // -----------------------------------------------------------------
  placementScreen(opts, allies) {
    App.setBackground('battle', fieldScene(opts.field));
    let selected = null;
    const fieldBox = el('div', { class: 'prep-field' });
    const infoBox = el('div', { class: 'prep-info panel frame' });

    const moveTo = (u, area) => {
      u.area = area;
      // ゲストの配置はこの戦闘の間だけ（所持キャラの初期配置は書き換えない）
      if (u.charId && !u.isGuest) Save.setPlacement(u.charId, area);
      render();
    };

    const render = () => {
      clear(fieldBox);
      const reachCells = selected
        ? [1, 2, 3].filter(a => inRange(selected.range, areaDistance(selected.area, a)))
        : [];
      fieldBox.appendChild(buildFieldRow((c, cell, units) => {
        if (c.side === 'ALLY') {
          cell.setAttribute('data-drop', String(c.area));
          if (selected && selected.side === 'ALLY' && selected.area !== c.area) {
            cell.classList.add('movable');
            cell.addEventListener('click', () => moveTo(selected, c.area));
          }
        } else if (reachCells.indexOf(c.area) >= 0 && selected && selected.side === 'ALLY') {
          cell.classList.add('in-range');
        }
        const team = c.side === 'ALLY' ? allies : opts.enemies;
        team.filter(u => u.area === c.area).forEach(u => {
          const t = unitToken(prepView(u), { cls: u === selected ? 'selected' : '' });
          t.addEventListener('click', (e) => {
            e.stopPropagation();
            selected = selected === u ? null : u;
            render();
          });
          if (c.side === 'ALLY') {
            makeDraggable(t, {
              onStart: () => { selected = u; },
              onDrop: (d) => moveTo(u, Number(d.getAttribute('data-drop'))),
            });
          }
          units.appendChild(t);
        });
      }));

      clear(infoBox);
      if (selected) {
        const reach = opts.enemies.filter(e => inRange(selected.range, areaDistance(selected.area, e.area))).length;
        infoBox.appendChild(el('div', { class: 'row' }, [
          faceIcon(selected, { class: 'small' }),
          el('div', {}, [
            el('b', { text: selected.displayName + (selected.isBoss ? '（ボス）' : '') }),
            el('div', { class: 'faint', text: ELEMENTS[selected.element].name + '属性 / 射程' + selected.range + ' / HP' + selected.maxHp +
              (selected.side === 'ALLY' ? ' / 届く敵 ' + reach + '体' : '') }),
            // 敵のスキルは確認できない
            selected.side === 'ALLY'
              ? el('div', { class: 'faint', text: 'スキル: ' + (selected.skills.join(' / ') || 'なし') })
              : null,
          ]),
        ]));
      } else {
        infoBox.appendChild(el('p', { class: 'faint', style: 'margin:0', text:
          'キャラクターをドラッグ（またはタップで選んでからマスをタップ）して配置を変更できます。' +
          '敵をタップすると情報を確認できます。各キャラクター毎に射程が決まっており、射程以内の敵にしか攻撃は届きません。' }));
      }
      if (!allies.some(u => u.area === 1)) {
        infoBox.appendChild(el('p', { class: 'warn', style: 'margin:8px 0 0', text:
          '前衛が空いています。戦闘開始時に隊列全体が前へ詰められます。' }));
      }
    };
    render();
    if (opts.tutorial) {
      opts.guide = opts.guide || TutorialGuide.create();
      setTimeout(() => opts.guide.run(['placement']), 350);
    }

    const startFn = () => {
      const run = () => App.show(BattleFlow.battleScreen, [opts, allies], { replace: true });
      if (opts.intro && opts.intro.length) {
        Novel.play([{ title: opts.title, lines: opts.intro }], run);
      } else run();
    };

    return el('div', { class: 'screen battle-prep' }, [
      topbar(opts.title, { en: 'BATTLE PREPARATION', wallet: false }),
      el('div', { class: 'prep-head' }, [
        el('div', { class: 'side-tag ally', text: '自陣 — 配置変更可' }),
        el('div', { class: 'spacer' }),
        opts.winText ? el('div', { class: 'win-cond' }, [el('small', { text: '勝利条件' }), el('b', { text: opts.winText })]) : null,
        fieldInfo(opts.field),
        el('div', { class: 'spacer' }),
        el('div', { class: 'side-tag enemy', text: '敵陣 — 確認のみ' }),
      ]),
      fieldBox,
      infoBox,
      el('div', { class: 'row end', style: 'margin-top:14px' }, [
        el('button', { class: 'btn primary big', text: '戦闘開始', onclick: startFn }),
      ]),
    ]);
  },

  // -----------------------------------------------------------------
  // 戦闘（手元の戦闘エンジンで進める）
  // -----------------------------------------------------------------
  battleScreen(opts, allies) {
    const battle = new Battle({
      allies: allies,
      enemies: opts.enemies,
      field: opts.field,
      mode: opts.mode,
      winCondition: opts.winCondition,
      seed: Date.now(),
    });

    const view = createBattleView({
      title: opts.title,
      en: opts.mode === 'PVP' ? 'GHOST BATTLE' : 'STORY BATTLE',
      bgm: opts.bgm || 'battle',
      field: opts.field,
      onBack: () => App.confirm('戦闘を中断', '戦闘を中断してメニューに戻りますか？（進行状況は失われます）',
        () => App.home()),
      onAction: (action) => {
        const actor = battle.currentActor();
        if (!actor || !BattleActions.check(battle, actor, action, { allowWait: true })) { view.unlock(); return; }
        playResult(BattleActions.run(battle, actor, BattleActions.toEngine(action)));
      },
    });

    const snapshot = () => ({
      field: Object.assign({}, battle.field),
      round: battle.round,
      units: battle.allUnits().map(u => BattleActions.unitView(u, battle, { hideSkills: u.side !== 'ALLY' })),
      order: BattleActions.remainingOrder(battle),
    });

    const guide = opts.tutorial ? (opts.guide || TutorialGuide.create()) : null;
    // 行動の結果から、まだ見せていない解説を選ぶ
    const tutorialAfter = (events) => {
      if (!guide) return [];
      const keys = [];
      if (events.some(e => e.t === 'hit' && e.value > 0)) keys.push('element');
      if (battle.allUnits().some(u => u.alive && (u.buffs.length || u.shield > 0 || u.brainwashed || u.doom))) keys.push('status');
      return keys;
    };
    // 戦闘中イベント: 敵がそのスキルを使った時に、行動の演出の前に会話を挟む（1回だけ）
    const talks = (opts.events || []).slice();
    const playResult = (res) => {
      const go = () => view.play(res.events, () => Object.assign(view.state, snapshot()),
        () => guide ? guide.run(tutorialAfter(res.events), step) : step());
      const cut = res.events.find(e => e.t === 'cutin');
      const who = cut ? view.unitOf(cut.unitId) : null;
      const ti = who && who.side === 'ENEMY' ? talks.findIndex(t => t.skill === cut.name) : -1;
      if (ti < 0) { go(); return; }
      view.talk(talks.splice(ti, 1)[0].lines, who, go);
    };

    // ---------- 進行 ----------
    let aiGuard = 0;
    let ended = false;
    const step = () => {
      if (!view.root.isConnected) return;       // 画面を離れた
      if (battle.finished) { finishSoon(); return; }
      const actor = battle.currentActor();
      if (!actor) { finishSoon(); return; }
      const pre = BattleActions.capture(battle, () => battle.onTurnStart(actor));   // 洗脳の解除など
      pre.events.forEach(e => { if (e.t === 'log') view.appendLog(e.text, e.kind); });
      const mine = actor.isPlayerControlled;
      view.setState(Object.assign(snapshot(), {
        actorUid: actor.uid,
        mine: mine,
        legal: mine ? BattleActions.legal(battle, actor, { allowWait: true }) : null,
        waitText: actor.displayName + (actor.isGuest ? '（ゲスト）が行動中…' : ' が行動中…'),
      }));
      if (mine) {
        aiGuard = 0;
        // チュートリアル: 最初の手番でコマンドとクイックスキル、2ラウンド目以降は残りの解説
        if (guide) guide.run(['command', 'quick'].concat(battle.round >= 2 ? ['element', 'status'] : []));
        return;
      }

      if (++aiGuard > 200) { battle.say('（AIの行動が収束しませんでした）', 'system'); battle.finishAction(); }
      setTimeout(() => {
        if (!view.root.isConnected) return;
        if (battle.finished) { finishSoon(); return; }
        const cur = battle.currentActor();
        if (!cur) { finishSoon(); return; }
        playResult(BattleActions.run(battle, cur, AI.decide(battle, cur)));
      }, CONFIG.AI_STEP_MS);
    };

    const finishSoon = () => {
      if (ended) return;
      ended = true;
      view.setState(Object.assign(snapshot(), { finished: true, actorUid: null, legal: null }));
      setTimeout(() => {
        if (!view.root.isConnected) return;
        if (opts.onEnd) opts.onEnd(battle.result || 'DRAW');
      }, 900);
    };

    const start = BattleActions.capture(battle, () => battle.start());
    start.events.forEach(e => { if (e.t === 'log') view.appendLog(e.text, e.kind); });
    Object.assign(view.state, snapshot());
    // チュートリアル: 盤面と TURN ORDER を描いてから「戦闘の流れ」を出す（説明箇所を明るく示すため）
    if (guide) setTimeout(() => { if (view.root.isConnected) view.setState({}); guide.run(['start'], step); }, 300);
    else setTimeout(step, 0);
    return view.root;
  },
};
