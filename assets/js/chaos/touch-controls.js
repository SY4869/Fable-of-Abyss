// ChaosSwordGarden - スマホ向けのタッチ操作
//
// 戦闘画面に重ねたボタン（移動・ガード・回避・通常攻撃）と、
// 左列のスキルアイコンのタップを、キーボードと同じ InputHandler のキューへ流す。
// 戦闘ロジック側はどちらから押されたかを区別しない。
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

export class TouchControls {
  /**
   * @param {HTMLElement} root ボタンをまとめた要素（#touch-controls）
   * @param {HTMLElement} skillBar 戦闘画面のスキルアイコン列（#skill-bar）
   * @param {import('./input.js').InputHandler} input
   */
  constructor(root, skillBar, input) {
    this.root = root;
    this.input = input;
    this.guardButton = root.querySelector('[data-hold="guard"]');
    this.dodgeButton = root.querySelector('[data-action="dodge"]');
    // 押している指。別の指で他のボタンを押しても、ガードの指を離すまで構えを保つ
    this.guardPointerId = null;

    for (const button of root.querySelectorAll('[data-action]')) {
      button.addEventListener('pointerdown', (e) => {
        e.preventDefault(); // ダブルタップ拡大・フォーカス移動・後続の click を抑える
        input.pressAction(button.dataset.action);
        flash(button);
      });
    }

    if (this.guardButton) {
      this.guardButton.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.guardPointerId = e.pointerId;
        // 指がボタンの外へずれても、離すまでは押しっぱなしとして扱う
        this.guardButton.setPointerCapture?.(e.pointerId);
        input.setVirtualGuard(true);
      });
      const release = (e) => {
        if (e.pointerId !== this.guardPointerId) return;
        this.guardPointerId = null;
        input.setVirtualGuard(false);
      };
      this.guardButton.addEventListener('pointerup', release);
      this.guardButton.addEventListener('pointercancel', release);
      this.guardButton.addEventListener('lostpointercapture', release);
    }

    // スキルはアイコンを直接タップする。アイコンは戦闘ごとに作り直されるので委譲で拾う
    skillBar.addEventListener('pointerdown', (e) => {
      const icon = e.target.closest?.('.skill-icon');
      if (!icon || icon.dataset.slot == null) return;
      e.preventDefault();
      const actionId = SKILL_ACTION_IDS[Number(icon.dataset.slot)];
      if (actionId) input.pressAction(actionId);
      flash(icon);
    });

    // 長押しで出るメニュー（画像保存・テキスト選択）を出さない
    for (const el of [root, skillBar]) {
      el.addEventListener('contextmenu', (e) => e.preventDefault());
    }
  }

  /** 毎フレーム呼び、押せない状態をボタンの見た目に反映する */
  render(player) {
    if (this.dodgeButton) {
      // 必中を受けている間は回避できない
      this.dodgeButton.classList.toggle('unavailable', player.hasFlag('dodgeDisabled'));
    }
    if (this.guardButton) {
      this.guardButton.classList.toggle('active', player.isGuarding);
    }
  }

  /** 戦闘の切り替わりで押しっぱなしが残らないようにする */
  reset() {
    this.guardPointerId = null;
    this.input.setVirtualGuard(false);
  }
}

/** 押した手応えとして一瞬だけ光らせる */
function flash(el) {
  el.classList.remove('tapped');
  void el.offsetWidth; // アニメーションを再生し直すためのリフロー
  el.classList.add('tapped');
}
