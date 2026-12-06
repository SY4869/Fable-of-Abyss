// ===================================================================
// 戦闘中の説明（属性相性・状態異常）
//   ・戦闘画面上部の「相性・状態」ボタン → BattleHelp.openGuide()
//   ・キャラ情報欄の状態タグをタップ → BattleHelp.explain(key)
// ===================================================================

const STATUS_HELP = [
  { key: '洗脳', cls: 'bad',
    text: '【チャーム】などで付与される。攻撃・スキルを使う時、70%の確率で対象がランダムに変わる（味方を攻撃してしまうこともある）。' +
      '自分の手番の開始時に「魔法防御力×' + CONFIG.BRAINWASH_CURE_PER_DEFMAG + '%」の確率で解除される。' },
  { key: '隠密', cls: 'good',
    text: '単体攻撃の対象に選ばれなくなる。範囲攻撃・全体攻撃は当たる。' +
      '【鏡よ鏡】【魂転】【二刀真剣】【狩人の嗅覚】を持つキャラクターには無視される。' },
  { key: 'シールド', cls: 'good',
    text: '受けるダメージを数値の分だけ肩代わりする。シールドが尽きると残りのダメージはHPに入る。' },
  { key: 'リーサルカウント', cls: 'bad',
    text: '表示された残りラウンド数が0になると、ラウンド終了時に戦闘不能になる。' },
  { key: 'アンチヒール', cls: 'bad',
    text: 'HPの回復・蘇生を受けられなくなる。' },
  { key: '耐え', cls: 'good',
    text: 'HPが0になるダメージを受けた時、HP1で耐える。【ブレイブハート】は1度耐えると消える。【生への執着】は何度でも60%の確率で耐える。' },
  { key: '抜刀', cls: 'good',
    text: '次に行う物理攻撃の威力が上がる。1度攻撃すると消える。' },
  { key: '能力変化', cls: '',
    text: 'スキルによる能力値・命中率・回避率の上昇／低下。「（2R）」のように残りラウンド数が表示される。「2ラウンドの間」の効果なら、2ラウンド後の、スキルを使った人の手番が来た時に元に戻る（使った人が倒れている時は、そのラウンドの終わりに戻る）。' },
  { key: '貫通', cls: '',
    text: '相手の防御力を無視してダメージを与える。【絶対領域】などのダメージ無効化も貫通する。属性相性の影響は受けない。' },
];

const BattleHelp = {
  /** 属性相性図＋状態異常一覧 */
  openGuide() {
    const chip = k => el('span', { class: 'help-el el-' + k }, [elementIcon(k), el('b', { text: ELEMENTS[k].name })]);
    const arrow = () => el('span', { class: 'help-arrow', text: '→' });
    App.modal(close => el('div', { class: 'battle-help' }, [
      el('h2', { text: '属性相性・状態' }),
      el('h3', { text: '属性相性' }),
      el('p', { class: 'muted', text: '矢印の先の属性に攻撃すると、ダメージが ×' + CONFIG.ELEMENT_MULT + ' になる。不利による軽減はない。' }),
      el('div', { class: 'help-cycle' }, [
        chip('FIRE'), arrow(), chip('WIND'), arrow(), chip('THUNDER'), arrow(), chip('WATER'), arrow(), chip('FIRE'),
      ]),
      el('div', { class: 'help-cycle' }, [
        chip('LIGHT'), el('span', { class: 'help-arrow', text: '⇄' }), chip('DARK'),
        el('span', { class: 'faint', text: '（互いに ×' + CONFIG.ELEMENT_MULT + '）' }),
      ]),
      el('div', { class: 'help-cycle' }, [
        chip('NONE'), el('span', { class: 'faint', text: '有利・不利なし' }),
      ]),
      el('h3', { text: '状態' }),
      el('dl', { class: 'help-list' }, [].concat.apply([], STATUS_HELP.map(s => [
        el('dt', { class: s.cls, text: s.key }),
        el('dd', { text: s.text }),
      ]))),
      el('p', { class: 'faint', text: 'キャラクター情報欄の状態タグをタップすると、その効果を確認できます。' }),
      el('div', { class: 'row end', style: 'margin-top:14px' }, [
        el('button', { class: 'btn primary', 'data-se': 'cancel', onclick: close, text: '閉じる' }),
      ]),
    ]), { wide: true });
  },

  /** 状態タグの説明文 */
  describe(key) {
    const base = STATUS_HELP.find(s => s.key === key);
    if (base) return { title: key, text: base.text };
    const sk = typeof getSkill === 'function' ? getSkill(key) : null;
    if (sk) return { title: '【' + key + '】', text: sk.desc || '' };
    return { title: key, text: 'スキルによる効果。' };
  },

  explain(key) {
    const d = this.describe(key);
    App.modal(close => el('div', { class: 'battle-help' }, [
      el('h2', { text: d.title }),
      el('p', { text: d.text }),
      el('div', { class: 'row end', style: 'margin-top:14px' }, [
        el('button', { class: 'btn ghost small', onclick: () => { close(); BattleHelp.openGuide(); }, text: '相性・状態一覧' }),
        el('button', { class: 'btn primary small', 'data-se': 'cancel', onclick: close, text: '閉じる' }),
      ]),
    ]));
  },
};

// ===================================================================
// チュートリアル戦闘の解説（場面ごとに1回ずつ表示）
//   const guide = TutorialGuide.create();
//   guide.run(['start'], next) … まだ見せていない解説を順に出し、閉じたら next()
//   spot … 説明している箇所（App.modal の spotlight。そこだけ明るく残して周りを暗くする）
// ===================================================================

/** 属性相性の図 */
function elementChart() {
  const chip = k => el('span', { class: 'help-el el-' + k }, [elementIcon(k), el('b', { text: ELEMENTS[k].name })]);
  const arrow = () => el('span', { class: 'help-arrow', text: '→' });
  return el('div', {}, [
    el('div', { class: 'help-cycle' }, [
      chip('FIRE'), arrow(), chip('WIND'), arrow(), chip('THUNDER'), arrow(), chip('WATER'), arrow(), chip('FIRE'),
    ]),
    el('div', { class: 'help-cycle' }, [
      chip('LIGHT'), el('span', { class: 'help-arrow', text: '⇄' }), chip('DARK'),
      el('span', { class: 'faint', text: '（互いに ×' + CONFIG.ELEMENT_MULT + '）' }),
    ]),
    el('div', { class: 'help-cycle' }, [chip('NONE'), el('span', { class: 'faint', text: '有利・不利なし' })]),
  ]);
}

const TUTORIAL_PAGES = {
  placement: {
    title: '配置と射程',
    spot: { focus: ['.prep-field'] },
    body: () => [
      '自陣・敵陣はそれぞれ「前衛・中衛・後衛」の3マス。キャラクターをドラッグ（またはタップで選んでからマスをタップ）して配置を決めます。',
      '各キャラクター毎に射程が決まっています。射程以内の敵にしか攻撃は届きません（射程1なら、前衛から敵の前衛だけ）。',
      'キャラクターを選ぶと、攻撃が届く敵のマスが光ります。打たれ弱い魔法使いは、射程が足りる範囲でなるべく後ろへ置きましょう。',
      '配置が決まったら「戦闘開始」を押してください。',
    ],
  },
  start: {
    title: '戦闘の流れ',
    spot: { focus: ['.battle-hud .order-box'] },
    // ref … オプションの「チュートリアル」から開いた時（チュートリアル戦闘以外の話も含めて書く）
    body: (ref) => [
      '戦闘はラウンド制です。ラウンドごとに、速度の高いキャラクターから順に1回ずつ行動します。上部の TURN ORDER が行動の順番です。',
      ref
        ? '勝利条件は基本的に「敵の全滅」です（ストーリーでは「ボスの撃破」などの場合もあります）。味方が全員倒れると敗北です。'
        : '今回の勝利条件は「敵の全滅」。味方が全員倒れると敗北です。',
      '前衛が全員倒れると、後ろの隊列が自動で前へ詰められます。',
    ],
  },
  command: {
    title: 'コマンド',
    spot: { focus: ['.cmd-panel'] },
    body: () => [
      '自分のキャラクターの番になったら、画面下のコマンドから行動を選びます。',
      '・通常攻撃 … MPを使わずに射程内の敵1体を攻撃。\n・スキル … MPを使って攻撃・回復・強化などを行う。\n・移動 … 隣のマスへ1つ動く。\n・待機 … 何もせずに手番を終える。',
      'コマンドを押すと、狙える相手やマスが光ります。選ぶと実行、「キャンセル」で選び直せます。キャラクターをタップすると、HP・能力・状態を確認できます。',
    ],
  },
  quick: {
    title: 'クイックスキル',
    spot: { focus: ['.cmd-btn.quick'], fallback: ['.cmd-panel'] },
    body: () => [
      '緑色の枠で表示される「QUICK」のスキルは、行動を消費しません。使ったあとも同じ手番で、続けて通常攻撃やスキルを選べます。',
      '同じクイックスキルは1回の手番で1度だけ。強化してから攻撃する、といった使い方ができます。',
    ],
  },
  element: {
    title: '属性相性',
    spot: { focus: ['.help-btn'] },
    body: () => [
      '矢印の先の属性に攻撃すると、ダメージが ×' + CONFIG.ELEMENT_MULT + ' になります。不利による軽減はありません。',
      elementChart(),
      '防御力を無視する「貫通」攻撃は、属性相性の影響を受けません。相性はいつでも画面上部の「相性・状態」ボタンで確認できます。',
    ],
  },
  status: {
    title: '状態',
    spot: { focus: ['.actor-panel', '.help-btn'] },
    body: () => [
      'スキルによって、能力の上昇・低下や「洗脳」「隠密」「シールド」などの状態が付くことがあります。',
      'キャラクター情報欄に並ぶ状態タグをタップすると、その効果の説明が出ます。「（2R）」は残りラウンド数です。',
      '主な状態の一覧は、画面上部の「相性・状態」ボタンからいつでも確認できます。',
    ],
  },
};

// ===================================================================
// 画面のチュートリアル（初めてその画面に来た時に1度だけ出す）
//   ・パーティ編成 … パーティの組み方／編成の保存と呼び出し／スキル振り直し
//   ・メインメニュー … アイコンと称号
// ===================================================================
const MENU_GUIDE_PAGES = {
  party: {
    title: 'パーティの組み方',
    spot: { focus: ['.formation', '.party-list-drop'] },
    body: () => [
      '出撃する' + CONFIG.PARTY_SIZE + '人と、それぞれの立ち位置（前衛・中衛・後衛）を決める画面です。',
      '一覧からキャラクターを選び「編成する」で加入、「編成解除」で外れます。一覧のキャラクターを編成欄へドラッグしても加入できます（スマホは長押ししてからドラッグ）。',
      '編成欄のキャラクターをドラッグするか、選んでから「ここへ」を押すと、前衛・中衛・後衛へ動かせます。射程1のキャラクターは前衛に置かないと攻撃が届きません。',
    ],
  },
  preset: {
    title: '編成の保存と呼び出し',
    spot: { focus: ['.party-presets'] },
    body: () => [
      '画面の SLOT 1〜3 に、今のパーティを3つまで保存できます。メンバーと立ち位置がまとめて保存されます。',
      '「保存」で今のパーティをそのスロットに保存します（保存済みのスロットは上書きの確認が出ます）。',
      '「呼び出し」で、そのスロットのパーティと立ち位置に切り替えます。ストーリー用・対戦用など、使い分けたい編成を残しておきましょう。',
    ],
  },
  reroll: {
    title: 'スキル振り直し',
    spot: { focus: ['.reroll-btn'], fallback: ['.party-focus'] },
    body: () => [
      'キャラクターは、6種のスキル候補のうち3種を習得しています。',
      'キャラクターを選んで「スキル振り直し」を押すと、' + CONFIG.SKILL_REROLL_COST + ' Soul で候補の中から好きな3種を選び直せます。キャラクター一覧の画面からも振り直せます。',
      '3種を選んで「確定」を押すと入れ替わります。「キャンセル」なら Soul は減りません。',
    ],
  },
  profile: {
    title: 'アイコンと称号',
    spot: { focus: ['.player-plate'] },
    body: () => [
      '左上のプレイヤー名を押すと、アイコンと称号を変更できます（オプションの「アイコン・称号」からも開けます）。',
      '「アイコン」タブでは、所持しているキャラクターの顔から選べます。「自動」にすると、パーティ編成の先頭のキャラクターになります。',
      '「称号」タブでは、手に入れた称号をプレイヤー名の前に付けられます。アイコンと称号は、対戦相手の画面にも表示されます。',
    ],
  },
};

const MenuGuide = {
  /**
   * keys のうちまだ見ていないページを順に出す。表示済みはセーブに記録する。
   * 他の小窓（対戦の復帰・通知など）が開いている時は出さず、次に来た時に出す。
   */
  show(keys, screen) {
    const seen = Save.data.guides || (Save.data.guides = {});
    const queue = keys.filter(k => MENU_GUIDE_PAGES[k] && !seen[k]);
    if (!queue.length) return;
    setTimeout(() => {
      if (screen && !screen.isConnected) return;
      if (document.querySelector('.overlay')) return;
      const go = () => {
        const k = queue.shift();
        if (!k) return;
        const page = MENU_GUIDE_PAGES[k];
        seen[k] = true;
        Save.save();
        App.modal(close => el('div', { class: 'battle-help tutorial-page' }, [
          el('div', { class: 'tutorial-tag', text: 'TUTORIAL' }),
          el('h2', { text: page.title }),
          el('div', {}, page.body().map(b => el('p', { class: 'tutorial-text', text: b }))),
          el('div', { class: 'row end', style: 'margin-top:14px' }, [
            el('button', { class: 'btn primary', onclick: () => { close(); go(); }, text: queue.length ? '次へ' : 'OK' }),
          ]),
        ]), { persistent: true, spotlight: page.spot });
      };
      go();
    }, 400);
  },
};

const TutorialGuide = {
  create() {
    const shown = {};
    let open = false;
    const showOne = (key, done) => {
      const page = TUTORIAL_PAGES[key];
      shown[key] = true;
      open = true;
      App.modal(close => el('div', { class: 'battle-help tutorial-page' }, [
        el('div', { class: 'tutorial-tag', text: 'TUTORIAL' }),
        el('h2', { text: page.title }),
        el('div', {}, page.body().map(b => typeof b === 'string'
          ? el('p', { class: 'tutorial-text', text: b }) : b)),
        el('div', { class: 'row end', style: 'margin-top:14px' }, [
          el('button', { class: 'btn primary', onclick: () => { close(); open = false; done(); }, text: 'OK' }),
        ]),
      ]), { persistent: true, spotlight: page.spot });
    };
    return {
      isShown: key => !!shown[key],
      isOpen: () => open,
      /** keys のうち未表示のものを順に表示し、すべて閉じたら next() */
      run(keys, next) {
        const queue = (keys || []).filter(k => k && TUTORIAL_PAGES[k] && !shown[k]);
        const go = () => {
          const k = queue.shift();
          if (!k) { if (next) next(); return; }
          showOne(k, go);
        };
        go();
      },
    };
  },
};

// ===================================================================
// チュートリアルの見返し（オプション →「チュートリアルを見る」）
//   戦闘・画面のチュートリアルを一覧から選んで読める。「前へ」「次へ」で順に送れる。
// ===================================================================
const TutorialLibrary = {
  GROUPS: [
    { title: '戦闘', pages: TUTORIAL_PAGES, keys: ['placement', 'start', 'command', 'quick', 'element', 'status'] },
    { title: '画面', pages: MENU_GUIDE_PAGES, keys: ['party', 'preset', 'reroll', 'profile'] },
  ],

  entries() {
    return [].concat.apply([], this.GROUPS.map(g => g.keys.map(k => ({ group: g.title, page: g.pages[k] }))));
  },

  /** 一覧 */
  open() {
    const list = this.entries();
    App.modal(close => el('div', { class: 'battle-help' }, [
      el('h2', { text: 'チュートリアル' }),
      el('div', { class: 'sub-en', text: 'TUTORIAL' }),
      el('div', {}, this.GROUPS.map(g => el('div', {}, [
        el('h3', { text: g.title }),
        el('div', { class: 'tutorial-index' }, g.keys.map(k => el('button', {
          class: 'btn small', text: g.pages[k].title,
          onclick: () => { close(); this.show(list.findIndex(e => e.page === g.pages[k])); },
        }))),
      ]))),
      el('div', { class: 'row end', style: 'margin-top:14px' }, [
        el('button', { class: 'btn primary', 'data-se': 'cancel', onclick: close, text: '閉じる' }),
      ]),
    ]), { wide: true });
  },

  /** i 番目のページ */
  show(i) {
    const list = this.entries();
    const e = list[i];
    if (!e) return;
    const go = (close, j) => { close(); this.show(j); };
    App.modal(close => el('div', { class: 'battle-help tutorial-page' }, [
      el('div', { class: 'tutorial-tag', text: 'TUTORIAL ・ ' + e.group + '（' + (i + 1) + ' / ' + list.length + '）' }),
      el('h2', { text: e.page.title }),
      el('div', {}, e.page.body(true).map(b => typeof b === 'string'
        ? el('p', { class: 'tutorial-text', text: b }) : b)),
      el('div', { class: 'row', style: 'margin-top:14px' }, [
        el('button', { class: 'btn small ghost', 'data-se': 'cancel', onclick: () => { close(); this.open(); }, text: '一覧へ' }),
        el('div', { class: 'spacer' }),
        i > 0 ? el('button', { class: 'btn small', onclick: () => go(close, i - 1), text: '前へ' }) : null,
        i < list.length - 1 ? el('button', { class: 'btn small', onclick: () => go(close, i + 1), text: '次へ' }) : null,
        el('button', { class: 'btn small primary', 'data-se': 'cancel', onclick: close, text: '閉じる' }),
      ]),
    ]), { wide: true });
  },
};
