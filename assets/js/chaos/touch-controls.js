// ChaosSwordGarden - スマホ向けのタッチ操作
//
//   フリック（ボタン以外の場所）… 左右 = 移動 / 上 = ガード / 下 = 回避
//   画面下のボタン             … スキル4つと通常攻撃3つ
// どちらもキーボードと同じ InputHandler へ流すので、戦闘ロジック側は区別しない。
//
// click ではなく pointerdown で拾う。click は指を離した時に発火するうえ、
// 端末によっては 300ms 前後の遅延が乗るため、タイミング勝負の回避に使えない。

'use strict';

import { SKILL_ACTION_IDS } from './input.js';

/**
 * タッチ操作を主に使う端末か。
 * タッチ対応のノートPCはマウスも使えるので対象外にする（hover できる＝マウスがある）。
 */
const TOUCH_QUERY = '(hover: none) and (pointer: coarse)';

export function isTouchDevice() {
  return window.matchMedia?.(TOUCH_QUERY).matches ?? false;
}

/**
 * body に touch-mode クラスを付け外しする。CSS はこのクラスでスマホ用の配置に切り替える。
 * 端末の向きやマウスの抜き差しで変わることがあるので、変化も追いかける。
 * @param {(isTouch:boolean)=>void} [onChange]
 */
export function watchTouchMode(onChange) {
  const apply = () => {
    const touch = isTouchDevice();
    document.body.classList.toggle('touch-mode', touch);
    onChange?.(touch);
  };
  apply();
  window.matchMedia?.(TOUCH_QUERY).addEventListener?.('change', apply);
}

/** フリックとみなす移動量(px)。小さいとタップの指ぶれで暴発し、大きいと反応が遅れる */
const FLICK_DISTANCE_PX = 24;
/**
 * この時間(ms)内に FLICK_DISTANCE_PX を動かなければ、今の位置から測り直す。
 * 画面に置いた指がじわじわずれただけで動いてしまうのを防ぐ。
 */
const FLICK_WINDOW_MS = 250;

export class TouchControls {
  /**
   * @param {object} elements
   * @param {HTMLElement} elements.field フリックを受け付ける範囲（#field）
   * @param {HTMLElement} elements.root 画面下のボタンをまとめた要素（#touch-controls）
   * @param {HTMLElement} elements.skillBar スキルアイコン列（#skill-bar）
   * @param {import('./input.js').InputHandler} input
   */
  constructor({ field, root, skillBar }, input) {
    this.root = root;
    this.skillBar = skillBar;
    this.input = input;
    // PC ではスキル列をステージ内に重ねるので、元の置き場所を覚えておく
    this.skillBarHome = { parent: skillBar.parentNode, next: skillBar.nextSibling };
    this.enabled = false;
    /** 追跡中の指。pointerId -> { x, y, time }（フリックを始めた位置と時刻） */
    this.flicks = new Map();

    for (const button of root.querySelectorAll('[data-action]')) {
      button.addEventListener('pointerdown', (e) => {
        e.preventDefault(); // ダブルタップ拡大・フォーカス移動・後続の click を抑える
        input.pressAction(button.dataset.action);
        flash(button);
      });
    }

    // スキルはアイコンを直接タップする。アイコンは戦闘ごとに作り直されるので委譲で拾う
    skillBar.addEventListener('pointerdown', (e) => {
      const icon = e.target.closest?.('.skill-icon');
      if (!icon || icon.dataset.slot == null) return;
      e.preventDefault();
      const actionId = SKILL_ACTION_IDS[Number(icon.dataset.slot)];
      if (actionId) input.pressAction(actionId);
      // .skill-icon の class は毎フレーム書き直されるので、中の丸のほうを光らせる
      flash(icon.querySelector('.icon-circle'));
    });

    this._attachFlick(field);

    // 長押しで出るメニュー（画像保存・テキスト選択）を出さない
    field.addEventListener('contextmenu', (e) => { if (this.enabled) e.preventDefault(); });
  }

  _attachFlick(field) {
    field.addEventListener('pointerdown', (e) => {
      if (!this.enabled || e.target.closest?.('.tc-btn, .skill-icon')) return;
      this.flicks.set(e.pointerId, { x: e.clientX, y: e.clientY, time: e.timeStamp });
    });

    // 指を離すのを待たず、一定距離を動いた時点で確定する（回避のタイミングを遅らせないため）
    window.addEventListener('pointermove', (e) => {
      const start = this.flicks.get(e.pointerId);
      if (!start) return;
      const dx = e.clientX - start.x;
      const dy = e.clientY - start.y;
      if (Math.hypot(dx, dy) >= FLICK_DISTANCE_PX) {
        this.flicks.delete(e.pointerId); // 1回のタッチで出せるのは1操作だけ
        this._performFlick(dx, dy);
      } else if (e.timeStamp - start.time > FLICK_WINDOW_MS) {
        this.flicks.set(e.pointerId, { x: e.clientX, y: e.clientY, time: e.timeStamp });
      }
    });

    const end = (e) => this.flicks.delete(e.pointerId);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  }

  _performFlick(dx, dy) {
    if (Math.abs(dx) > Math.abs(dy)) {
      this.input.pressAction(dx < 0 ? 'moveLeft' : 'moveRight');
    } else if (dy < 0) {
      this.input.latchGuard();
    } else {
      this.input.pressAction('dodge');
    }
  }

  /** スマホではスキル列を画面下のボタンの並びへ移し、PC では元のステージ内へ戻す */
  setTouchMode(isTouch) {
    this.enabled = isTouch;
    this.flicks.clear();
    if (isTouch) {
      this.root.prepend(this.skillBar);
    } else {
      this.skillBarHome.parent.insertBefore(this.skillBar, this.skillBarHome.next);
    }
  }

  /** 前の戦闘でなぞっていた指を持ち越さない */
  reset() {
    this.flicks.clear();
  }
}

/** 押した手応えとして一瞬だけ光らせる */
function flash(el) {
  el.classList.remove('tapped');
  void el.offsetWidth; // アニメーションを再生し直すためのリフロー
  el.classList.add('tapped');
}
