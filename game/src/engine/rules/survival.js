/**
 * 求生模式（Alex 2026-12-30）：錢用完、連基本開銷都要借的那一年，強制跳出「救命索」大事件。
 * 四條路（打工、跟孩子借、申請補助、以房養老）各有前提和次數，越用越難，用完就鎖起來。
 * 欠款超過上限、救命索又都用完 → 「靠別人過完下半生」結局（提早結算，不是死亡）。
 *
 * 事件卡（tag "lifeline"）在 events.json 寫基本數字；這裡依這局的狀態（用過幾次、和孩子的關係、
 * 今年缺多少）調整成這一刻的版本。調整只看 state，所以 setPending 和 applyChoice 算出來的一樣。
 */
import { V, clamp } from '../config/assumptions.js';

export const PATHS = ['work', 'family', 'aid', 'home'];

/** 每條路用了幾次。 */
export function usesOf(state) {
  return state.survival || { work: 0, family: 0, aid: 0, home: 0 };
}

/** 一家人的基本生活費（萬／年）。 */
export function basicLiving(state) {
  const persons = 1 + (state.family.partner && state.family.partnerAlive ? 1 : 0);
  return (V.broke.basicMonthly * 12 * persons) / 10000;
}

/** 欠款上限（萬）：幾年的基本生活費。 */
export function debtCap(state) {
  return V.survival.debtCapYears * basicLiving(state);
}

/** 和孩子的關係（−2..2）：孩子的事件選得開心 +1、不開心 −1。 */
export function kidsBond(state) {
  return clamp(state.kidsBond || 0, -2, 2);
}

/** 這條路現在能不能走；不能走就回傳原因（給畫面顯示）。 */
export function pathLock(state, path) {
  const u = usesOf(state);
  const S = V.survival;
  switch (path) {
    case 'work':
      if (u.work >= S.workMaxUses) return '已經沒有地方願意請你了';
      if (state.indices.health < S.workMinHealth) return `健康要 ${S.workMinHealth} 以上才能打工`;
      return null;
    case 'family':
      if (!state.family.kids) return '沒有兒女可以開口';
      if (u.family >= S.familyMaxUses) return '已經借過兩次，孩子們開始找藉口了';
      return null;
    case 'aid':
      if (state.flags.aid_granted) return '補助已經在領了';
      if (u.aid >= S.aidMaxUses) return '排過兩次隊，都沒有過';
      if (state.age < S.aidMinAge) return `要 ${S.aidMinAge} 歲才能申請`;
      return null;
    case 'home':
      if (state.inputs.home !== 'own') return '房子不是你的，不能以房養老';
      if (u.home >= S.homeMaxUses || state.flags.reverse_mortgage) return '已經辦過以房養老了';
      return null;
    default:
      return null;
  }
}

/** 這張救命索卡還有沒有路可走。 */
export function lifelineOpen(card, state) {
  return card.options.some((o) => !pathLock(state, o.path));
}

/** 事件庫裡還有沒有任何一條救命索可以走。 */
export function anyLifelineOpen(state, lib) {
  return (lib.pools.lifeline || []).some((c) => lifelineOpen(c, state));
}

/** 跟孩子借一次的金額（萬）：大約一年的缺口，至少 V.survival.minLoan。 */
export function loanAmount(state) {
  const short = (state.yearGap || 0) + (state.yearBorrowed || 0);
  return Math.max(V.survival.minLoan, V.survival.loanYears * short);
}

const round1 = (x) => Math.round(x * 10) / 10;

function tuneEffects(effects, fn) {
  return (effects || []).map((e) => fn({ ...e }));
}

/** 依這局的狀態調整一個選項（回傳新物件，不改事件庫）。 */
function tuneOption(o, state) {
  const S = V.survival;
  const u = usesOf(state);
  const out = { ...o, dice: o.dice ? { ...o.dice, success: o.dice.success && { ...o.dice.success }, fail: o.dice.fail && { ...o.dice.fail } } : undefined };
  const sides = (fn) => {
    out.effects = tuneEffects(out.effects, fn);
    if (out.dice?.success) out.dice.success.effects = tuneEffects(out.dice.success.effects, fn);
    if (out.dice?.fail) out.dice.fail.effects = tuneEffects(out.dice.fail.effects, fn);
  };
  if (o.path === 'work') {
    const k = Math.max(0.1, 1 - S.workDecay * u.work);
    sides((e) => (e.type === 'timed' && e.target === 'extraIncome' ? { ...e, amount: round1(S.workIncome * k) } : e));
    if (out.dice) out.dice.p = clamp(o.dice.p - S.workInjuryStep * u.work, 0.1, 0.95);
  } else if (o.path === 'family') {
    const amt = loanAmount(state);
    sides((e) => (e.type === 'loan' ? { ...e, amount: round1(amt * (e.share ?? 1)) } : e));
    if (out.dice) out.dice.p = clamp(o.dice.p + S.familyBondStep * kidsBond(state) - S.familyStep * u.family, 0.1, 0.95);
  } else if (o.path === 'aid') {
    const walk = (e) => {
      if (e.type === 'delayed') return { ...e, effects: e.effects.map((x) => walk({ ...x })) };
      return e.type === 'ongoing' && e.target === 'extraIncome' ? { ...e, amount: S.aidAnnual } : e;
    };
    sides(walk);
  } else if (o.path === 'home') {
    sides((e) => (e.type === 'ongoing' && e.target === 'extraIncome' ? { ...e, amount: S.reverseMortgage } : e));
  }
  out.lockReason = pathLock(state, o.path);
  return out;
}

/** 救命索卡的這一刻版本：數字依用過幾次調整，走不了的路帶著 lockReason。其他卡原樣回傳。 */
export function materialize(card, state) {
  if (!card || !card.tags.includes('lifeline')) return card;
  return { ...card, options: card.options.map((o) => tuneOption(o, state)) };
}

/** 選了救命索的哪一條路：記一次。 */
export function useLifeline(state, path) {
  if (!PATHS.includes(path)) return;
  state.survival = { ...usesOf(state) };
  state.survival[path] += 1;
}

/** 存款用完、今年又入不敷出、欠款超過上限、救命索又都用完：要靠別人過完下半生。 */
export function mustDepend(state, lib) {
  const deficit = (state.yearGap || 0) + (state.yearBorrowed || 0) > 0.05;
  return state.assets <= 1 && deficit && (state.familyDebt || 0) > debtCap(state) && !anyLifelineOpen(state, lib);
}
