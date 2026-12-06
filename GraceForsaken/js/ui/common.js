// ===================================================================
// 画面共通パーツ / 簡易ルーター
// ===================================================================

const App = {
  root: null,
  stack: [],

  init() {
    this.root = document.getElementById('app');
  },

  /** 画面を表示する。fn は DOM ノードを返す関数。 */
  show(fn, args, opt) {
    opt = opt || {};
    if (!opt.replace) this.stack.push({ fn: fn, args: args });
    clear(this.root);
    const node = fn.apply(null, args || []);
    this.root.appendChild(node);
    window.scrollTo(0, 0);
  },

  /** 現在の画面を作り直す */
  refresh() {
    const cur = this.stack[this.stack.length - 1];
    if (cur) this.show(cur.fn, cur.args, { replace: true });
  },

  back() {
    this.stack.pop();
    const prev = this.stack[this.stack.length - 1];
    if (prev) this.show(prev.fn, prev.args, { replace: true });
    else this.show(Screens.mainMenu, [], { replace: true });
  },

  /** スタックを捨ててメインメニューへ */
  home() {
    this.stack = [];
    this.show(Screens.mainMenu, []);
  },

  /**
   * 背景を切り替える: 'title' | 'menu' | 'gacha' | 'battle' | 'story'
   * scene に {place, night} を渡すと背景画像（img/背景_*.jpg）を使う。
   */
  setBackground(kind, scene) {
    const bg = document.getElementById('bg');
    if (!bg) return;
    const pick = scene ? sceneBackground(scene.place, scene.night) : null;
    bg.className = 'bg-' + kind + (pick ? ' bg-scene' + (pick.dim ? ' night' : '') : '');
    // CSS 変数内の相対 URL はブラウザにより基準が変わるため絶対 URL にしておく
    if (pick) bg.style.setProperty('--bg-img', 'url("' + new URL('img/' + pick.file, location.href).href + '")');
    else bg.style.removeProperty('--bg-img');
  },

  toast(msg, ms) {
    const t = el('div', { class: 'toast', text: msg });
    document.body.appendChild(t);
    setTimeout(() => { if (t.parentNode) t.parentNode.removeChild(t); }, ms || 2200);
  },

  /** モーダルを開く。content(closeFn) がノードを返す。 */
  modal(content, opt) {
    opt = opt || {};
    const overlay = el('div', { class: 'overlay' });
    const close = () => { if (overlay.parentNode) overlay.parentNode.removeChild(overlay); };
    const box = el('div', { class: 'modal frame' + (opt.wide ? ' wide' : '') });
    box.appendChild(content(close));
    overlay.appendChild(box);
    if (!opt.persistent) {
      overlay.addEventListener('click', e => { if (e.target === overlay) close(); });
    }
    document.body.appendChild(overlay);
    // チュートリアル: 説明している箇所だけを明るく残し、小窓はそこを避けて置く
    if (opt.spotlight) Spotlight.attach(overlay, box, opt.spotlight);
    return close;
  },

  confirm(title, message, onYes) {
    this.modal(close => el('div', {}, [
      el('h2', { text: title }),
      el('p', { class: 'muted', text: message }),
      el('div', { class: 'row end', style: 'margin-top:18px' }, [
        el('button', { class: 'btn ghost', 'data-se': 'cancel', onclick: close, text: 'キャンセル' }),
        el('button', {
          class: 'btn primary', text: 'はい',
          onclick: () => { close(); onYes(); },
        }),
      ]),
    ]));
  },
};

// -------------------------------------------------------------------
// 画像
// -------------------------------------------------------------------
/** キャラクター（マスター）・戦闘ユニット・立ち絵名のいずれかから立ち絵名を得る */
function portraitKey(x) {
  if (!x) return '';
  return typeof x === 'string' ? x : (x.portrait || '');
}
// 立ち絵は単独の画像ファイルとして公開せず、データとして JS に埋め込んでいる（tools/build_faces.py が生成）。
//   顔アイコン … js/art/faces.js（起動時に全員分を読み込む）
//   全身の立ち絵 … js/art/stand/<id>.js（表示するときに1人分ずつ読み込む）
function faceUrl(x) {
  const k = portraitKey(x);
  return k && typeof ART_FACES !== 'undefined' && ART_FACES[k] ? ART_FACES[k] : '';
}

/** 全身の立ち絵の読み込み。一度読んだものは覚えておく */
const ArtStore = {
  stands: {},
  waiting: {},
  /** 立ち絵データの JS から呼ばれる */
  put(key, url) {
    this.stands[key] = url;
    (this.waiting[key] || []).forEach(fn => fn(url));
    delete this.waiting[key];
  },
  /** 読み込み済みなら cb をすぐ呼び、まだなら読み込んでから呼ぶ */
  stand(key, cb) {
    if (!key) return;
    if (this.stands[key]) { cb(this.stands[key]); return; }
    const file = typeof PORTRAIT_STAND_FILE !== 'undefined' ? PORTRAIT_STAND_FILE[key] : null;
    if (!file) return;
    if (this.waiting[key]) { this.waiting[key].push(cb); return; }
    this.waiting[key] = [cb];
    const s = document.createElement('script');
    s.src = 'js/art/stand/' + file + '.js?v=' + (typeof PORTRAIT_VER !== 'undefined' ? PORTRAIT_VER : '');
    s.async = true;
    s.onerror = () => { delete this.waiting[key]; };
    document.head.appendChild(s);
  },
  /** 戦闘のカットインなど、すぐ表示したいものを先に読んでおく */
  preload(list) {
    (list || []).forEach(x => this.stand(portraitKey(x), () => {}));
  },
};

/**
 * 立ち絵の <img>。高さを揃えて表示し、横に広い絵は顔が中央に来るようにずらす（CSS の --fx）。
 * データの読み込みが終わってから表示する。
 */
function standImg(x, cls) {
  const k = portraitKey(x);
  const focus = typeof PORTRAIT_FOCUS !== 'undefined' && PORTRAIT_FOCUS[k] !== undefined ? PORTRAIT_FOCUS[k] : 0.5;
  const img = el('img', {
    class: (cls ? cls + ' ' : '') + 'art-loading', alt: '', draggable: 'false',
    style: '--fx:' + focus,
  });
  ArtStore.stand(k, url => {
    img.src = url;
    img.alt = (x && x.name) || '';
    img.classList.remove('art-loading');
  });
  return img;
}

// 背景画像。昼夜の差分が無い場所は昼の画像を暗くして夜にする
const SCENE_BG_FILES = {
  '昼の草原': '背景_昼の草原.jpg', '夜の草原': '背景_夜の草原.jpg',
  '昼の水辺': '背景_昼の水辺.jpg', '夜の水辺': '背景_夜の水辺.jpg',
  '昼の裏路地': '背景_昼の裏路地.jpg', '夜の裏路地': '背景_夜の裏路地.jpg',
  '昼の港町': '背景_昼の港町.jpg',
  '山脈': '背景_山脈.jpg', '火事場': '背景_火事場.jpg', '森': '背景_森.jpg', '酒場': '背景_酒場.jpg',
  '道場': '背景_道場.jpg', '薔薇園': '背景_薔薇園.jpg', '異界の門': '背景_異界の門.jpg',
  '世界樹': '背景_世界樹.jpg', '地下水路': '背景_地下水路.jpg', '洞窟': '背景_洞窟.jpg',
  '森のダンジョン': '背景_森のダンジョン.jpg', 'ダンジョン内部': '背景_ダンジョン内部.jpg',
  '玉座': '背景_玉座.jpg', 'コスモスの花畑': '背景_コスモスの花畑.png',
  '時計塔の中': '背景_時計塔の中.png', '時計塔広場': '背景_夕方の時計塔広場.png',
  // 夜の画像しか無い場所は、昼の場面にも同じ画像を使う
  '神社': '背景_夜の神社.jpg', '夜の神社': '背景_夜の神社.jpg',
  '墓地': '背景_夜の墓地.jpg', '夜の墓地': '背景_夜の墓地.jpg',
  '昼の街並み': '背景_昼の街並み.jpg', '夜の街並み': '背景_夜の街並み.jpg',
  '昼の茶屋': '背景_昼の茶屋.jpg', '夜の茶屋': '背景_夜の茶屋.jpg',
  '昼の和風の町': '背景_昼の和風の町.png', '夜の和風の町': '背景_夜の和風の町.png',
  'ギルド': '背景_ギルド.jpg', '大聖堂': '背景_大聖堂.jpg', '大聖堂の中': '背景_大聖堂の中.jpg',
  '洋館': '背景_洋館.jpg', '書斎': '背景_書斎.jpg', '古城': '背景_古城.jpg',
  '闘技場': '背景_闘技場.png', '村': '背景_村.jpg', '高原の村': '背景_高原の村.jpg',
  '雪の村': '背景_夜の雪が降る村.jpg', '夜の雪の村': '背景_夜の雪が降る村.jpg',
  '氷の湖': '背景_氷の湖.jpg',
  '灰の平原': '背景_灰の平原.jpg',
  '砦の跡': '背景_砦の跡.jpg',
  '王城の正門': '背景_王城の正門.jpg',
  // 屋内の場面は夜でも暗くしない
  '劇場': '背景_劇場.jpg', '夜の劇場': '背景_劇場.jpg',
  'サーカスの天幕': '背景_サーカスの天幕.jpg', '夜のサーカスの天幕': '背景_サーカスの天幕.jpg',
};
const FIELD_PLACE = { PLAINS: '草原', WATERSIDE: '水辺', MOUNTAIN: '山脈', BLAZE: '火事場', COSMOS: 'コスモスの花畑' };

// 夜でも暗くしない場所（夜の差分も使わない）
const SCENE_NO_NIGHT = ['コスモスの花畑'];
function sceneBackground(place, night) {
  if (SCENE_NO_NIGHT.indexOf(place) >= 0) night = false;
  if (night && SCENE_BG_FILES['夜の' + place]) return { file: SCENE_BG_FILES['夜の' + place], dim: false };
  const file = SCENE_BG_FILES['昼の' + place] || SCENE_BG_FILES[place];
  return file ? { file: file, dim: !!night } : null;
}
function fieldScene(field) {
  return { place: FIELD_PLACE[field.location], night: field.time === 'NIGHT' };
}

/** 顔アイコン。master が無い（魔人など）ときはシルエットを出す */
function faceIcon(master, opt) {
  opt = opt || {};
  const url = faceUrl(master);
  return el('div', {
    class: 'face' + (url ? '' : ' mob') + (opt.class ? ' ' + opt.class : ''),
    style: url ? 'background-image:url("' + url + '")' : null,
  }, url ? [] : [el('span', { text: opt.glyph || '魔' })]);
}

/**
 * チュートリアルのスポットライト。
 *   App.modal(..., { spotlight: { focus: ['.cmd-panel'], fallback: ['.battle-bottom'] } })
 *   focus（見つからなければ fallback）に当たる画面上の要素だけを明るく残して周りを暗くし、
 *   小窓はその箇所になるべく重ならない位置に置く。どちらも見つからなければ普通の小窓になる。
 */
const Spotlight = {
  PAD: 6,
  seq: 0,

  /** selectors に当たる、画面に見えている要素 */
  find(selectors) {
    const out = [];
    (selectors || []).forEach(s => document.querySelectorAll(s).forEach(n => {
      if (n.closest('.overlay')) return;
      const r = n.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return;
      out.push(n);
    }));
    return out;
  },

  attach(overlay, box, spec) {
    let nodes = this.find(spec.focus);
    if (!nodes.length) nodes = this.find(spec.fallback);
    if (!nodes.length) return;
    // 画面外にあれば見える所までスクロールしてから測る
    const r0 = nodes[0].getBoundingClientRect();
    if (r0.top < 0 || r0.bottom > window.innerHeight) nodes[0].scrollIntoView({ block: 'center' });

    const NS = 'http://www.w3.org/2000/svg';
    const maskId = 'spot-mask-' + (++this.seq);
    const layer = el('div', { class: 'spot-layer' });
    overlay.insertBefore(layer, overlay.firstChild);
    overlay.classList.add('spot');

    const draw = () => {
      if (!overlay.isConnected) { window.removeEventListener('resize', draw); return; }
      const W = window.innerWidth, H = window.innerHeight, P = this.PAD;
      const rects = nodes.filter(n => n.isConnected).map(n => n.getBoundingClientRect())
        .filter(r => r.bottom > 0 && r.top < H && r.right > 0 && r.left < W)
        .map(r => ({ x: r.left - P, y: r.top - P, w: r.width + P * 2, h: r.height + P * 2 }));

      // 暗幕（穴あき）と、穴のふちの光
      clear(layer);
      const svg = document.createElementNS(NS, 'svg');
      svg.setAttribute('width', W); svg.setAttribute('height', H);
      svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
      const mk = (tag, attrs) => {
        const n = document.createElementNS(NS, tag);
        Object.keys(attrs).forEach(k => n.setAttribute(k, attrs[k]));
        return n;
      };
      const mask = mk('mask', { id: maskId });
      mask.appendChild(mk('rect', { x: 0, y: 0, width: W, height: H, fill: '#fff' }));
      rects.forEach(r => mask.appendChild(mk('rect', { x: r.x, y: r.y, width: r.w, height: r.h, rx: 8, fill: '#000' })));
      const defs = mk('defs', {});
      defs.appendChild(mask);
      svg.appendChild(defs);
      svg.appendChild(mk('rect', { x: 0, y: 0, width: W, height: H, fill: 'rgba(3, 3, 10, .8)', mask: 'url(#' + maskId + ')' }));
      layer.appendChild(svg);
      rects.forEach(r => layer.appendChild(el('div', {
        class: 'spot-ring', style: 'left:' + r.x + 'px;top:' + r.y + 'px;width:' + r.w + 'px;height:' + r.h + 'px',
      })));

      // 小窓の位置: 幅（広い／画面の半分）× 上・中央・下 × 中央・左・右 のうち、
      // 明るい箇所との重なりが最も小さい所（同じなら広い方・先に挙げた位置）
      const M = 14;
      const maxH = Math.max(160, H - M * 2);
      const widths = [Math.min(720, W - M * 2)];
      if (W >= 560) widths.push(Math.min(440, Math.floor((W - M * 3) / 2)));
      const overlap = (x, y, bw, bh) => rects.reduce((s, r) => {
        const ox = Math.max(0, Math.min(x + bw, r.x + r.w) - Math.max(x, r.x));
        const oy = Math.max(0, Math.min(y + bh, r.y + r.h) - Math.max(y, r.y));
        return s + ox * oy;
      }, 0);
      const measure = (w, mh) => {
        box.style.left = '0px'; box.style.top = '0px';
        box.style.maxWidth = 'none'; box.style.width = w + 'px';
        box.style.maxHeight = mh + 'px';
        return box.offsetHeight;
      };
      let best = null;
      widths.forEach(bw => {
        const bh = measure(bw, maxH);
        const xs = [(W - bw) / 2, M, W - bw - M];
        const ys = [(H - bh) / 2, M, H - bh - M];
        ys.forEach(y => xs.forEach(x => {
          const o = overlap(x, y, bw, bh);
          if (!best || o < best.o - 1) best = { x: x, y: y, o: o, w: bw, mh: maxH };
        }));
      });
      // どこに置いても重なる時は、明るい箇所の上か下の空きに収める（十分な高さがあれば。中はスクロール）
      if (best.o > 0 && rects.length) {
        const topBand = Math.min.apply(null, rects.map(r => r.y)) - M * 2;
        const bottomStart = Math.max.apply(null, rects.map(r => r.y + r.h)) + M;
        const bottomBand = H - bottomStart - M;
        const band = Math.max(topBand, bottomBand);
        if (band >= 200) best = { x: (W - widths[0]) / 2, y: topBand >= bottomBand ? M : bottomStart, w: widths[0], mh: band };
      }
      measure(best.w, best.mh);
      box.style.left = Math.max(M, Math.round(best.x)) + 'px';
      box.style.top = Math.max(M, Math.round(best.y)) + 'px';
    };
    draw();
    // 画像の読み込みなどで配置がずれた時に合わせ直す
    setTimeout(draw, 350);
    window.addEventListener('resize', draw);
  },
};

/**
 * 文章送りを Enter キーでも行う（ストーリー・戦闘中の会話）。
 * node が画面から外れたら自動で解除する。戻り値を呼ぶと解除。
 * 小窓（ログなど）が開いている時・文字入力中・押しっぱなしの連続入力では送らない。
 */
function onEnterAdvance(node, fn) {
  const h = (e) => {
    if (!node.isConnected) { document.removeEventListener('keydown', h); return; }
    if (e.key !== 'Enter' || e.isComposing || e.repeat) return;
    if (e.target && e.target.closest && e.target.closest('input, textarea, select')) return;
    if (document.querySelector('.overlay')) return;
    // フォーカスの残ったボタン（Auto など）が Enter で押されないようにする
    e.preventDefault();
    fn();
  };
  document.addEventListener('keydown', h);
  return () => document.removeEventListener('keydown', h);
}

/** 属性アイコン（菱形） */
function elementIcon(element) {
  return el('span', {
    class: 'el-icon el-' + element,
    title: ELEMENTS[element].name + '属性',
  }, [el('i', { text: ELEMENTS[element].name })]);
}

function elementChip(element) {
  return el('span', { class: 'el-chip el-' + element }, [
    elementIcon(element),
    el('span', { text: ELEMENTS[element].name + '属性' }),
  ]);
}

// -------------------------------------------------------------------
// 共通ヘッダ
// -------------------------------------------------------------------
function walletNode() {
  return el('div', { class: 'wallet' }, [
    el('span', { class: 'soul-gem' }),
    el('span', { class: 'lbl', text: 'Soul' }),
    el('b', { text: Save.data.currency.toLocaleString() }),
  ]);
}

function updateWallet() {
  document.querySelectorAll('.wallet b').forEach(b => {
    b.textContent = Save.data.currency.toLocaleString();
  });
}

/**
 * opt: { back, onBack, wallet, en, extra:[node] }
 */
function topbar(title, opt) {
  opt = opt || {};
  const children = [];
  if (opt.back !== false) {
    children.push(el('button', {
      class: 'back-btn', 'data-se': 'cancel',
      onclick: opt.onBack || (() => App.back()),
    }, [el('span', { class: 'arrow' }), el('span', { text: '戻る' })]));
  }
  children.push(el('div', { class: 'title' }, [
    el('h1', { text: title }),
    opt.en ? el('div', { class: 'en', text: opt.en }) : null,
  ]));
  children.push(el('div', { class: 'spacer' }));
  (opt.extra || []).forEach(n => children.push(n));
  if (opt.wallet !== false) children.push(walletNode());
  if (opt.option !== false) {
    children.push(el('button', {
      class: 'icon-btn', title: 'オプション', onclick: () => openOptions(),
    }, [el('span', { class: 'gear' })]));
  }
  return el('div', { class: 'topbar' }, children);
}

// -------------------------------------------------------------------
// オプション・プレイヤー名
// -------------------------------------------------------------------
function openOptions() {
  App.modal(close => {
    const slider = (kind, label) => {
      const val = el('span', { class: 'vol-val', text: Math.round(Save.data.settings[kind] * 100) + '%' });
      const input = el('input', {
        type: 'range', min: '0', max: '100', step: '5',
        value: String(Math.round(Save.data.settings[kind] * 100)),
      });
      input.addEventListener('input', () => {
        Save.setVolume(kind, Number(input.value) / 100);
        val.textContent = input.value + '%';
        Sound.applyVolume();
      });
      input.addEventListener('change', () => { if (kind === 'se') Sound.se('confirm'); });
      return el('label', { class: 'vol-row' }, [el('span', { text: label }), input, val]);
    };
    return el('div', {}, [
      el('h2', { text: 'オプション' }),
      el('div', { class: 'sub-en', text: 'OPTION' }),
      slider('bgm', 'BGM'),
      slider('se', '効果音'),
      (() => {
        const c = el('input', { type: 'checkbox' });
        c.checked = Save.data.settings.cutin !== false;
        c.addEventListener('change', () => { Save.data.settings.cutin = c.checked; Save.save(); });
        return el('label', { class: 'check opt-check' }, [c, el('span', { text: '戦闘のカットイン演出を表示する' })]);
      })(),
      el('div', { class: 'row', style: 'margin-top:18px' }, [
        el('span', { class: 'muted' }, [el('span', { text: 'プレイヤー: ' }), playerLabel(Save.playerTitle(), Save.playerName())]),
        el('div', { class: 'spacer' }),
        el('button', {
          class: 'btn small', text: '名前を変更',
          onclick: () => { close(); askPlayerName(() => App.refresh()); },
        }),
        el('button', {
          class: 'btn small', text: 'アイコン・称号',
          onclick: () => { close(); openProfile(); },
        }),
      ]),
      codeInputRow(),
      el('div', { class: 'row', style: 'margin-top:12px' }, [
        el('span', { class: 'muted', text: '配置と射程・戦闘の流れ・コマンドなどの説明' }),
        el('div', { class: 'spacer' }),
        el('button', {
          class: 'btn small', text: 'チュートリアルを見る',
          onclick: () => { close(); TutorialLibrary.open(); },
        }),
      ]),
      el('div', { class: 'row', style: 'margin-top:12px' }, [
        el('span', { class: 'muted', text: '属性相性・状態の説明' }),
        el('div', { class: 'spacer' }),
        el('button', {
          class: 'btn small', text: '相性・状態を見る',
          onclick: () => { close(); BattleHelp.openGuide(); },
        }),
      ]),
      el('div', { class: 'row end', style: 'margin-top:22px' }, [
        el('button', { class: 'btn', 'data-se': 'cancel', text: '閉じる', onclick: close }),
      ]),
    ]);
  });
}

/** 「称号 名前」の表示。名前・称号は必ず textContent で出す */
function playerLabel(title, name, opt) {
  opt = opt || {};
  return el('span', { class: 'player-label' + (opt.class ? ' ' + opt.class : '') }, [
    title ? el('span', { class: 'p-title', text: title }) : null,
    el('span', { class: 'p-name', text: name }),
  ]);
}

/** 対戦相手などのアイコン（キャラID）。無ければ fallback（キャラ）、それも無ければシルエット */
function playerFace(iconId, fallback, opt) {
  const m = (Number.isInteger(iconId) && getCharacter(iconId)) || fallback || null;
  return faceIcon(m, Object.assign({ glyph: '?' }, opt || {}));
}

// -------------------------------------------------------------------
// 認証コード（オプション画面）
// -------------------------------------------------------------------
const CODE_ERRORS = {
  INVALID_CODE: '認証コードが正しくありません。',
  CODE_EXPIRED: 'この認証コードは有効期限が切れています。',
  CODE_LIMIT: 'この認証コードは受付人数の上限に達しました。',
  RATE_LIMITED: '入力の回数が多すぎます。しばらく待ってからお試しください。',
  MAINTENANCE: '現在メンテナンス中です。時間をおいてお試しください。',
};

function codeInputRow() {
  const input = el('input', {
    class: 'text-input code-input', type: 'text', maxlength: '32', autocomplete: 'off',
    spellcheck: 'false', placeholder: '認証コード',
  });
  const msg = el('div', { class: 'code-msg faint' });
  let busy = false;
  const submit = async () => {
    const code = input.value.trim();
    if (!code || busy) return;
    busy = true;
    btn.disabled = true;
    msg.className = 'code-msg faint';
    msg.textContent = '確認しています…';
    const r = await PvpClient.redeemCode(code);
    busy = false;
    btn.disabled = false;
    if (!r.ok) {
      msg.className = 'code-msg warn';
      msg.textContent = CODE_ERRORS[r.error] || 'サーバーに接続できませんでした。時間をおいてお試しください。';
      return;
    }
    const got = Save.applyCodeReward(code, r);
    const parts = [];
    if (got.titles.length) parts.push('称号「' + got.titles.join('」「') + '」');
    if (got.soul) parts.push(got.soul.toLocaleString() + ' Soul');
    msg.className = 'code-msg ok';
    msg.textContent = parts.length ? parts.join('・') + 'を受け取りました。' : 'この認証コードは受け取り済みです。';
    input.value = '';
    updateWallet();
  };
  const btn = el('button', { class: 'btn small', text: '送信', onclick: submit });
  input.addEventListener('keydown', e => { if (e.key === 'Enter') submit(); });
  return el('div', { class: 'code-box' }, [
    el('div', { class: 'row' }, [
      el('span', { class: 'muted', text: '認証コード' }),
      input,
      btn,
    ]),
    msg,
  ]);
}

// -------------------------------------------------------------------
// プロフィール（アイコン・称号）
// -------------------------------------------------------------------
function openProfile(onDone) {
  App.modal(close => {
    const box = el('div', { class: 'profile' });
    let tab = 'icon';
    const render = () => {
      clear(box);
      const icon = Save.playerIconMaster();
      box.appendChild(el('div', { class: 'profile-head' }, [
        faceIcon(icon, { class: 'round', glyph: '?' }),
        playerLabel(Save.playerTitle(), Save.playerName(), { class: 'big' }),
        el('div', { class: 'spacer' }),
        el('button', { class: 'btn small', text: '名前を変更', onclick: () => { close(); askPlayerName(() => { App.refresh(); openProfile(onDone); }); } }),
      ]));
      box.appendChild(el('div', { class: 'el-tabs profile-tabs' }, [
        ['icon', 'アイコン'], ['title', '称号'],
      ].map(([k, label]) => el('button', {
        class: 'el-tab' + (tab === k ? ' on' : ''), text: label, onclick: () => { tab = k; render(); },
      }))));

      if (tab === 'icon') {
        const auto = Save.data.playerIcon === null || !Save.isOwned(Save.data.playerIcon);
        const grid = el('div', { class: 'icon-grid' }, [
          el('button', {
            class: 'icon-pick auto' + (auto ? ' selected' : ''), title: '編成の先頭のキャラ',
            onclick: () => { Save.setPlayerIcon(null); render(); },
          }, [el('span', { text: '自動' })]),
        ].concat(Save.ownedList().map(m => el('button', {
          class: 'icon-pick' + (!auto && Save.data.playerIcon === m.id ? ' selected' : ''), title: m.name,
          onclick: () => { Save.setPlayerIcon(m.id); render(); },
        }, [faceIcon(m)]))));
        box.appendChild(el('p', { class: 'faint', text: '所持しているキャラクターから選べます。「自動」はパーティ編成の先頭のキャラクターです。対戦相手の画面にも表示されます。' }));
        box.appendChild(grid);
      } else {
        const cur = Save.playerTitle();
        const rows = [el('button', {
          class: 'title-row' + (!cur ? ' selected' : ''), onclick: () => { Save.setPlayerTitle(''); render(); },
        }, [el('b', { text: '称号なし' })])];
        // 獲得した称号だけを並べる（未獲得の称号・獲得条件は見せない）
        Titles.list().filter(t => Titles.has(t.name)).forEach(t => {
          rows.push(el('button', {
            class: 'title-row' + (cur === t.name ? ' selected' : ''),
            onclick: () => { Save.setPlayerTitle(t.name); render(); },
          }, [el('b', { text: t.name })]));
        });
        box.appendChild(el('p', { class: 'faint', text: 'プレイヤー名の前に表示する称号を選べます。対戦相手の画面にも表示されます。' }));
        box.appendChild(el('div', { class: 'title-list' }, rows));
      }
      box.appendChild(el('div', { class: 'row end', style: 'margin-top:16px' }, [
        el('button', { class: 'btn', 'data-se': 'cancel', text: '閉じる', onclick: () => { close(); App.refresh(); if (onDone) onDone(); } }),
      ]));
    };
    render();
    return el('div', {}, [
      el('h2', { text: 'プロフィール' }),
      el('div', { class: 'sub-en', text: 'PROFILE' }),
      box,
    ]);
  }, { wide: true });
}

/** プレイヤー名の入力。done() は決定後に呼ばれる */
function askPlayerName(done, opt) {
  opt = opt || {};
  App.modal(close => {
    const input = el('input', {
      class: 'text-input', type: 'text', maxlength: '12',
      placeholder: 'Player', value: Save.data.playerName || '',
    });
    const ok = () => {
      Save.setPlayerName(input.value || 'Player');
      close();
      if (done) done();
    };
    input.addEventListener('keydown', e => { if (e.key === 'Enter') ok(); });
    setTimeout(() => input.focus(), 50);
    return el('div', {}, [
      el('h2', { text: 'プレイヤー名' }),
      el('p', { class: 'muted', text: '冒険者としての名前を決めてください（12文字まで）。あとからオプションで変更できます。' }),
      input,
      el('div', { class: 'row end', style: 'margin-top:18px' }, [
        opt.required ? null : el('button', { class: 'btn ghost', 'data-se': 'cancel', text: 'キャンセル', onclick: close }),
        el('button', { class: 'btn primary', text: '決定', onclick: ok }),
      ]),
    ]);
  }, { persistent: !!opt.required });
}

// -------------------------------------------------------------------
// 表示ヘルパー
// -------------------------------------------------------------------
const STAT_ROWS = [
  ['hp', 'HP', '♥'], ['mp', 'MP', '◆'], ['speed', '速度', '➤'],
  ['atkPhys', '物理攻撃力', '⚔'], ['atkMag', '魔法攻撃力', '✦'],
  ['defPhys', '物理防御力', '⛨'], ['defMag', '魔法防御力', '❖'],
];

function statList(b, range, compact) {
  const rows = STAT_ROWS.map(([k, label, icon]) => el('div', { class: 'stat' }, [
    el('i', { text: icon }), el('span', { text: label }), el('b', { text: String(b[k]) }),
  ]));
  if (range !== undefined) {
    rows.push(el('div', { class: 'stat' }, [
      el('i', { text: '✥' }), el('span', { text: '射程' }), el('b', { text: String(range) }),
    ]));
  }
  return el('div', { class: 'stat-list' + (compact ? ' compact' : '') }, rows);
}

/** スキル1行の表示 */
function skillRow(skillId, opt) {
  opt = opt || {};
  const sk = getSkill(skillId);
  if (!sk) return el('div', { class: 'skill-row disabled', text: skillId + '（未定義）' });
  const lg = getLogic(skillId);
  const tags = [];
  if (sk.category === 'PASSIVE') tags.push('パッシブ');
  else {
    tags.push(sk.element ? ELEMENTS[sk.element].name + '属性' : sk.typeRaw);
    tags.push('MP' + sk.costMp);
    if (lg && lg.costHp) tags.push('HP' + lg.costHp);
    if (lg && lg.quick) tags.push('クイック');
  }
  const iconEl = sk.element || (sk.category === 'HEAL' ? 'LIGHT' : 'NONE');
  return el('div', {
    class: 'skill-row' + (opt.picked ? ' picked' : '') + (opt.disabled ? ' disabled' : '') +
      (opt.onClick ? ' clickable' : ''),
    onclick: opt.onClick || null,
    'data-se': opt.onClick ? 'confirm' : null,
  }, [
    el('div', { class: 'skill-ico ico-' + iconEl + (sk.category === 'PASSIVE' ? ' passive' : '') }),
    el('div', { class: 'skill-body' }, [
      el('div', { class: 'h' }, [
        el('span', { class: 'n', text: sk.name }),
        el('span', { class: 'tag', text: tags.join(' / ') }),
        opt.badge ? el('span', { class: 'tag hl', text: opt.badge }) : null,
      ]),
      el('div', { class: 'd', text: sk.desc }),
    ]),
  ]);
}

/** キャラクターのグリッド用カード（顔アイコン） */
function charTile(master, opt) {
  opt = opt || {};
  return el('div', {
    class: 'char-tile' + (opt.selected ? ' selected' : '') + (opt.inParty ? ' in-party' : '') +
      (opt.locked ? ' locked' : ''),
    'data-se': 'confirm',
    onclick: opt.onClick || null,
  }, [
    faceIcon(master),
    elementIcon(master.element),
    opt.badge ? el('span', { class: 'tile-badge', text: opt.badge }) : null,
    el('div', { class: 'tile-name', text: master.name }),
  ]);
}

// タイトル画面に並べるサイト内リンク（他の作品と同じ並び）
const SITE_LINKS = [
  ['SY GAMES', '../index.html'],
  ['作品紹介', '../grace-about.html'],
  ['遊び方', '../grace-howto.html'],
  ['制作記録', '../devlog.html'],
  ['このサイトについて', '../about.html'],
  ['クレジット', '../credits.html'],
  ['プライバシーポリシー', '../privacy.html'],
  ['お問い合わせ', '../contact.html'],
];

// キャラクターの並べ替え（ステータスは高い順）
const CHAR_SORTS = [
  ['NO', 'No.順'], ['HP', 'HP順', m => m.baseStats.hp], ['MP', 'MP順', m => m.baseStats.mp],
  ['SPEED', '速度順', m => m.baseStats.speed],
  ['ATK_PHYS', '物理攻撃力順', m => m.baseStats.atkPhys], ['ATK_MAG', '魔法攻撃力順', m => m.baseStats.atkMag],
  ['DEF_PHYS', '物理防御力順', m => m.baseStats.defPhys], ['DEF_MAG', '魔法防御力順', m => m.baseStats.defMag],
  ['RANGE', '射程順', m => m.range],
];
function sortCharacters(list, key) {
  const def = CHAR_SORTS.find(s => s[0] === key);
  const out = list.slice();
  if (!def || !def[2]) return out.sort((a, b) => a.id - b.id);
  return out.sort((a, b) => def[2](b) - def[2](a) || a.id - b.id);
}
function sortSelect(current, onChange) {
  const s = el('select', { class: 'select', 'aria-label': '並べ替え' },
    CHAR_SORTS.map(d => el('option', { value: d[0], text: d[1] })));
  s.value = current;
  s.addEventListener('change', () => onChange(s.value));
  return s;
}

/** 属性フィルタのタブ。onChange(key) */
function elementTabs(current, onChange) {
  const keys = ['ALL', 'FIRE', 'WATER', 'WIND', 'THUNDER', 'LIGHT', 'DARK'];
  return el('div', { class: 'el-tabs' }, keys.map(k => el('button', {
    class: 'el-tab' + (current === k ? ' on' : ''),
    onclick: () => onChange(k),
  }, k === 'ALL' ? [el('span', { text: 'すべて' })] : [elementIcon(k), el('span', { text: ELEMENTS[k].name })])));
}

/**
 * キャラクター詳細（立ち絵＋ステータス＋スキル）
 * opt: { actions:[node], showPool }
 */
function charDetail(master, opt) {
  opt = opt || {};
  const owned = Save.isOwned(master.id);
  const learned = owned ? Save.skillsOf(master.id) : [];
  const skills = el('div', { class: 'detail-skills' });
  skills.appendChild(el('div', { class: 'sec', text: '固有パッシブ' }));
  skills.appendChild(skillRow(master.passiveSkillId, {}));
  if (owned) {
    skills.appendChild(el('div', { class: 'sec', text: '習得スキル' }));
    learned.forEach(id => skills.appendChild(skillRow(id, {})));
  }
  if (!owned || opt.showPool) {
    skills.appendChild(el('div', { class: 'sec', text: owned ? '候補スキル（全6種）' : 'スキル候補（6種から3種を習得）' }));
    master.skillPool.forEach(id => skills.appendChild(skillRow(id, {
      badge: owned && learned.indexOf(id) >= 0 ? '習得中' : null,
    })));
  }

  return el('div', { class: 'char-detail' }, [
    el('div', { class: 'detail-art' }, [
      standImg(master),
      // プロフィールは立ち絵の下の方に重ねる（スクロールしなくても読めるように）
      master.storyText ? el('div', { class: 'art-profile' }, [
        el('div', { class: 'art-profile-head', text: 'PROFILE' }),
        el('p', { text: master.storyText }),
      ]) : null,
    ]),
    el('div', { class: 'detail-info' }, [
      el('div', { class: 'detail-name' }, [
        elementIcon(master.element),
        el('div', {}, [
          el('h2', { text: master.name }),
          el('div', { class: 'detail-sub' }, [
            elementChip(master.element),
            owned ? null : el('span', { class: 'tag', text: '未所持' }),
          ]),
        ]),
      ]),
      statList(master.baseStats, master.range),
      skills,
      opt.actions && opt.actions.length ? el('div', { class: 'row end detail-actions' }, opt.actions) : null,
    ]),
  ]);
}

// -------------------------------------------------------------------
// ドラッグ＆ドロップ（マウス・タッチ共通）
//   node をドラッグして [data-drop] 要素に落とすと onDrop(dropEl) を呼ぶ。
//   ほとんど動かさずに離した場合は通常のクリックとして扱う。
//   opt.touchHold: タッチ操作では長押ししてからドラッグ開始（一覧のスクロールを妨げない）
// -------------------------------------------------------------------
const TOUCH_HOLD_MS = 280;
function makeDraggable(node, opt) {
  node.classList.add(opt.touchHold ? 'draggable-hold' : 'draggable');
  // 長押しで出るメニュー（画像の保存など）を出さない
  if (opt.touchHold) node.addEventListener('contextmenu', (e) => e.preventDefault());
  node.addEventListener('pointerdown', (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    const startX = e.clientX, startY = e.clientY;
    let ghost = null, hover = null;
    // 長押し待ち（タッチのみ）。待っている間に指が動いたらスクロールとみなして中止
    let armed = !(opt.touchHold && e.pointerType === 'touch');
    let holdTimer = null;
    const stopScroll = (te) => { if (armed) te.preventDefault(); };
    if (!armed) {
      holdTimer = setTimeout(() => { armed = true; node.classList.add('hold-ready'); }, TOUCH_HOLD_MS);
      node.addEventListener('touchmove', stopScroll, { passive: false });
    }
    const cleanupHold = () => {
      clearTimeout(holdTimer);
      node.classList.remove('hold-ready');
      node.removeEventListener('touchmove', stopScroll);
    };

    const dropAt = (x, y) => {
      const under = document.elementFromPoint(x, y);
      return under ? under.closest('[data-drop]') : null;
    };
    const move = (ev) => {
      if (!ghost) {
        if (Math.abs(ev.clientX - startX) + Math.abs(ev.clientY - startY) < 8) return;
        if (!armed) {   // 長押し前に動いた = スクロール
          cleanupHold();
          window.removeEventListener('pointermove', move);
          window.removeEventListener('pointerup', up);
          window.removeEventListener('pointercancel', up);
          return;
        }
        // ドラッグ中は文章を選択しない（ドラッグを始める前に選ばれた分も解除する）
        document.documentElement.classList.add('drag-active');
        const sel = window.getSelection && window.getSelection();
        if (sel) sel.removeAllRanges();
        const r = node.getBoundingClientRect();
        ghost = node.cloneNode(true);
        ghost.classList.add('drag-ghost');
        ghost.style.width = r.width + 'px';
        ghost.style.height = r.height + 'px';
        document.body.appendChild(ghost);
        node.classList.add('dragging');
        if (opt.onStart) opt.onStart();
      }
      ev.preventDefault();
      ghost.style.left = (ev.clientX - ghost.offsetWidth / 2) + 'px';
      ghost.style.top = (ev.clientY - ghost.offsetHeight / 2) + 'px';
      const d = dropAt(ev.clientX, ev.clientY);
      if (d !== hover) {
        if (hover) hover.classList.remove('drop-hover');
        hover = d;
        if (hover) hover.classList.add('drop-hover');
      }
    };
    const up = (ev) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      cleanupHold();
      if (!ghost) return;
      document.documentElement.classList.remove('drag-active');
      ghost.remove();
      node.classList.remove('dragging');
      if (hover) hover.classList.remove('drop-hover');
      // ドラッグ直後のクリックを無効化
      const block = (ce) => { ce.stopPropagation(); ce.preventDefault(); };
      node.addEventListener('click', block, { capture: true, once: true });
      setTimeout(() => node.removeEventListener('click', block, { capture: true }), 0);
      const d = dropAt(ev.clientX, ev.clientY);
      if (opt.onEnd) opt.onEnd();
      if (d && ev.type === 'pointerup') opt.onDrop(d);
    };
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  });
}
