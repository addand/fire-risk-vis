/** 一局遊戲裡共用的小工具：數字格式、指標快照、JSON 複製。 */
export const round1 = (x) => Math.round(x * 10) / 10 + 0; // + 0 把 −0 變成 0
export const fmtMoney = (x) => {
  const v = Math.abs(x);
  return v >= 10 ? String(Math.round(v)) : String(round1(v));
};
/** JSON 來回：保證 getState() 可 JSON 序列化、−0 變 0。 */
export const deepCopy = (x) => JSON.parse(JSON.stringify(x));
export const snap = (s) => ({ wealth: s.indices.wealth, health: s.indices.health, happiness: s.indices.happiness });
export const diff = (a, b) => ({ wealth: b.wealth - a.wealth + 0, health: b.health - a.health + 0, happiness: b.happiness - a.happiness + 0 });

