/**
 * Hand-checked answer patterns. `attend` is worked out by hand from the rules in spec §6
 * (not by running the solver), so these act as an independent oracle.
 *
 * Every scenario is valid input for the API too (no self in conditions, N ≤ chosen people,
 * M ≤ members − 1), so the same table runs end-to-end.
 *
 * Rules recap:
 * - "行く" always attends; "行かない" and unanswered never attend.
 * - A conditional answer attends if ANY of its patterns holds; inside a pattern, both
 *   "≥ N of these people attend" and "≥ M attendees other than me" must hold.
 * - The result is the largest group in which everyone's condition holds.
 * - Removed members count as not attending.
 */

export interface PatternSpec {
  people: string[];
  need: number;
  minTotal: number;
}
export type AnswerSpec = 'yes' | 'no' | null | { or: PatternSpec[] };

export interface Scenario {
  category: string;
  title: string;
  /** Members in the room when the room is closed, plus `removed` (members deleted after answering). */
  members: string[];
  answers: Record<string, AnswerSpec>;
  /** Members that existed while others answered, then were removed before closing. */
  removed?: string[];
  /** Expected attendees (hand-computed). */
  attend: string[];
  /** Why, in plain words — shown in failure messages. */
  why: string;
}

// ---- small DSL ----
const yes = 'yes' as const;
const no = 'no' as const;
const unanswered = null;
const pat = (people: string[], need: number, minTotal = 0): PatternSpec => ({ people, need, minTotal });
/** 「全員来るなら」 */
const ifAll = (...people: string[]) => pat(people, people.length);
/** 「誰か1人でも来るなら」 */
const ifAny = (...people: string[]) => pat(people, 1);
/** 「選んだ人のうち n 人以上が来るなら」 */
const ifAtLeast = (n: number, ...people: string[]) => pat(people, n);
/** 「自分以外の参加者が m 人以上なら」 */
const ifOthers = (m: number) => pat([], 0, m);
/** 人物条件 AND 人数条件（1つのパターン） */
const both = (person: PatternSpec, m: number) => pat(person.people, person.need, m);
/** パターンの OR（どれか1つ満たせば参加） */
const cond = (...patterns: PatternSpec[]) => ({ or: patterns });

const P = (n: number) => Array.from({ length: n }, (_, i) => `P${i + 1}`);

export const SCENARIOS: Scenario[] = [
  // ---------------- 基本 ----------------
  {
    category: '基本',
    title: '全員「行く」',
    members: ['A', 'B', 'C'],
    answers: { A: yes, B: yes, C: yes },
    attend: ['A', 'B', 'C'],
    why: '「行く」の人は必ず参加',
  },
  {
    category: '基本',
    title: '全員「行かない」',
    members: ['A', 'B'],
    answers: { A: no, B: no },
    attend: [],
    why: '「行かない」の人は参加にならない',
  },
  {
    category: '基本',
    title: '未回答は不参加',
    members: ['A', 'B'],
    answers: { A: yes, B: unanswered },
    attend: ['A'],
    why: '未回答の B は不参加として扱う',
  },
  {
    category: '基本',
    title: '「行く」の人は他の人の回答に左右されない',
    members: ['A', 'B', 'C'],
    answers: { A: yes, B: no, C: unanswered },
    attend: ['A'],
    why: 'A は誰も来なくても参加',
  },

  // ---------------- 人物条件 ----------------
  {
    category: '人物条件',
    title: '「Bさんが来るなら」で B が「行く」',
    members: ['A', 'B'],
    answers: { A: cond(ifAll('B')), B: yes },
    attend: ['A', 'B'],
    why: 'B が来るので A の条件が成立',
  },
  {
    category: '人物条件',
    title: '「Bさんが来るなら」で B が「行かない」',
    members: ['A', 'B'],
    answers: { A: cond(ifAll('B')), B: no },
    attend: [],
    why: 'B が来ないので A は不参加',
  },
  {
    category: '人物条件',
    title: '「Bさんが来るなら」で B が未回答',
    members: ['A', 'B'],
    answers: { A: cond(ifAll('B')), B: unanswered },
    attend: [],
    why: '未回答の B は来ない扱いなので A も不参加',
  },
  {
    category: '人物条件',
    title: 'お互いを条件にする（2人）',
    members: ['A', 'B'],
    answers: { A: cond(ifAll('B')), B: cond(ifAll('A')) },
    attend: ['A', 'B'],
    why: '2人とも参加にすれば両方の条件が成立する（参加者が最大になる）',
  },
  {
    category: '人物条件',
    title: '3人の輪（A→B→C→A）',
    members: ['A', 'B', 'C'],
    answers: { A: cond(ifAll('B')), B: cond(ifAll('C')), C: cond(ifAll('A')) },
    attend: ['A', 'B', 'C'],
    why: '3人とも参加なら全員の条件が成立',
  },
  {
    category: '人物条件',
    title: '輪がつながらない（A→B→C→D、D は行かない）',
    members: ['A', 'B', 'C', 'D'],
    answers: { A: cond(ifAll('B')), B: cond(ifAll('C')), C: cond(ifAll('D')), D: no },
    attend: [],
    why: 'D が来ないので C、B、A の順に条件が崩れる',
  },
  {
    category: '人物条件',
    title: '連鎖が最後まで届く（A は行く、B→A、C→B、D→C）',
    members: ['A', 'B', 'C', 'D'],
    answers: { A: yes, B: cond(ifAll('A')), C: cond(ifAll('B')), D: cond(ifAll('C')) },
    attend: ['A', 'B', 'C', 'D'],
    why: 'A が来るので B、C、D と順に成立',
  },
  {
    category: '人物条件',
    title: '連鎖の根元が「行かない」',
    members: ['A', 'B', 'C', 'D'],
    answers: { A: no, B: cond(ifAll('A')), C: cond(ifAll('B')), D: yes },
    attend: ['D'],
    why: 'A が来ないので B、C は不参加。D は「行く」なので参加',
  },
  {
    category: '人物条件',
    title: '相手の条件に自分が含まれる（A→B、B→A か C）',
    members: ['A', 'B', 'C'],
    answers: { A: cond(ifAll('B')), B: cond(ifAny('A', 'C')), C: no },
    attend: ['A', 'B'],
    why: 'C は来ないが、A と B がお互いの条件を満たす',
  },

  // ---------------- 人数指定（N人以上） ----------------
  {
    category: '何人以上',
    title: '「B と C が全員来るなら」で2人とも来る',
    members: ['A', 'B', 'C'],
    answers: { A: cond(ifAll('B', 'C')), B: yes, C: yes },
    attend: ['A', 'B', 'C'],
    why: '2人とも来るので成立',
  },
  {
    category: '何人以上',
    title: '「B と C が全員来るなら」で C が来ない',
    members: ['A', 'B', 'C'],
    answers: { A: cond(ifAll('B', 'C')), B: yes, C: no },
    attend: ['B'],
    why: '1人欠けるので A は不参加',
  },
  {
    category: '何人以上',
    title: '「B か C の誰か1人でも」で C だけ来る',
    members: ['A', 'B', 'C'],
    answers: { A: cond(ifAny('B', 'C')), B: no, C: yes },
    attend: ['A', 'C'],
    why: '1人来れば成立',
  },
  {
    category: '何人以上',
    title: '「B・C・D のうち2人以上」で2人来る',
    members: ['A', 'B', 'C', 'D'],
    answers: { A: cond(ifAtLeast(2, 'B', 'C', 'D')), B: yes, C: no, D: yes },
    attend: ['A', 'B', 'D'],
    why: 'B と D の2人が来るので成立',
  },
  {
    category: '何人以上',
    title: '「B・C・D のうち2人以上」で1人しか来ない',
    members: ['A', 'B', 'C', 'D'],
    answers: { A: cond(ifAtLeast(2, 'B', 'C', 'D')), B: yes, C: no, D: no },
    attend: ['B'],
    why: '1人しか来ないので A は不参加',
  },

  // ---------------- 参加人数の条件 ----------------
  {
    category: '参加人数',
    title: '「自分以外が2人以上」でちょうど2人',
    members: ['A', 'B', 'C'],
    answers: { A: cond(ifOthers(2)), B: yes, C: yes },
    attend: ['A', 'B', 'C'],
    why: 'A 以外に B と C の2人が来るので成立（ちょうどでも成立）',
  },
  {
    category: '参加人数',
    title: '「自分以外が3人以上」で1人足りない',
    members: ['A', 'B', 'C', 'D'],
    answers: { A: cond(ifOthers(3)), B: yes, C: yes, D: no },
    attend: ['B', 'C'],
    why: 'A 以外は2人しか来ないので不参加',
  },
  {
    category: '参加人数',
    title: '人数に自分は数えない',
    members: ['A', 'B'],
    answers: { A: cond(ifOthers(1)), B: no },
    attend: [],
    why: 'A 自身は「自分以外」に数えないので0人で不成立',
  },
  {
    category: '参加人数',
    title: '人数条件どうしで支え合う（4人とも「自分以外3人以上」）',
    members: ['A', 'B', 'C', 'D'],
    answers: { A: cond(ifOthers(3)), B: cond(ifOthers(3)), C: cond(ifOthers(3)), D: cond(ifOthers(3)) },
    attend: ['A', 'B', 'C', 'D'],
    why: '4人とも参加なら、それぞれ自分以外が3人で全員成立',
  },
  {
    category: '参加人数',
    title: '支え合いに1人足りない（3人が「自分以外3人以上」、D は行かない）',
    members: ['A', 'B', 'C', 'D'],
    answers: { A: cond(ifOthers(3)), B: cond(ifOthers(3)), C: cond(ifOthers(3)), D: no },
    attend: [],
    why: '3人全員が来ても自分以外は2人なので誰も成立しない',
  },
  {
    category: '参加人数',
    title: '「行く」の人に人数条件の人が乗る',
    members: ['A', 'B', 'C', 'D'],
    answers: { A: yes, B: yes, C: cond(ifOthers(3)), D: cond(ifOthers(3)) },
    attend: ['A', 'B', 'C', 'D'],
    why: 'C から見て A・B・D の3人、D から見て A・B・C の3人で成立',
  },

  // ---------------- 人物 AND 人数 ----------------
  {
    category: '人物かつ人数',
    title: '「B が来て、かつ自分以外2人以上」が成立',
    members: ['A', 'B', 'C'],
    answers: { A: cond(both(ifAll('B'), 2)), B: yes, C: yes },
    attend: ['A', 'B', 'C'],
    why: 'B が来て、A 以外が2人',
  },
  {
    category: '人物かつ人数',
    title: '「B が来て、かつ自分以外2人以上」で人数だけ足りない',
    members: ['A', 'B', 'C'],
    answers: { A: cond(both(ifAll('B'), 2)), B: yes, C: no },
    attend: ['B'],
    why: 'B は来るが A 以外が1人なので、両方そろわず不参加',
  },

  // ---------------- OR（どれか1つ） ----------------
  {
    category: 'OR条件',
    title: '「A・B が来るなら、または B・C が来るなら」で A・B が来る',
    members: ['A', 'B', 'C', 'X'],
    answers: { X: cond(ifAll('A', 'B'), ifAll('B', 'C')), A: yes, B: yes, C: no },
    attend: ['A', 'B', 'X'],
    why: '1つ目の条件が成立',
  },
  {
    category: 'OR条件',
    title: '「A・B が来るなら、または B・C が来るなら」で B・C が来る',
    members: ['A', 'B', 'C', 'X'],
    answers: { X: cond(ifAll('A', 'B'), ifAll('B', 'C')), A: no, B: yes, C: yes },
    attend: ['B', 'C', 'X'],
    why: '2つ目の条件が成立',
  },
  {
    category: 'OR条件',
    title: '「A・B が来るなら、または B・C が来るなら」で A と C だけ来る',
    members: ['A', 'B', 'C', 'X'],
    answers: { X: cond(ifAll('A', 'B'), ifAll('B', 'C')), A: yes, B: no, C: yes },
    attend: ['A', 'C'],
    why: 'どちらの条件も B が必要なので X は不参加（「3人中2人」とは違う）',
  },
  {
    category: 'OR条件',
    title: '「A が来るなら、または自分以外3人以上なら」で人数の方が成立',
    members: ['A', 'B', 'C', 'D', 'X'],
    answers: { X: cond(ifAll('A'), ifOthers(3)), A: no, B: yes, C: yes, D: yes },
    attend: ['B', 'C', 'D', 'X'],
    why: 'A は来ないが、X 以外が3人なので2つ目が成立',
  },
  {
    category: 'OR条件',
    title: '「A が来るなら、または自分以外3人以上なら」でどちらも不成立',
    members: ['A', 'B', 'C', 'D', 'X'],
    answers: { X: cond(ifAll('A'), ifOthers(3)), A: no, B: yes, C: yes, D: no },
    attend: ['B', 'C'],
    why: 'A は来ず、X 以外は2人',
  },

  // ---------------- 連鎖（仕様 6.4） ----------------
  {
    category: '連鎖',
    title: '仕様6.4: 4人とも参加',
    members: ['A', 'B', 'C', 'D'],
    answers: { A: yes, B: cond(ifAll('A', 'C')), C: cond(ifOthers(3)), D: cond(ifAll('B')) },
    attend: ['A', 'B', 'C', 'D'],
    why: '全員参加で C は自分以外3人、B は A・C、D は B がそろう',
  },
  {
    category: '連鎖',
    title: '仕様6.4: C が抜けて連鎖が崩れる',
    members: ['A', 'B', 'C', 'D', 'E'],
    answers: { A: yes, B: cond(ifAll('A', 'C')), C: cond(ifOthers(4)), D: cond(ifAll('B')), E: no },
    attend: ['A'],
    why: 'C は自分以外が最大3人で4人に届かない → B（C が必要）→ D（B が必要）の順に不参加',
  },
  {
    category: '連鎖',
    title: 'OR 条件で連鎖が救われる',
    members: ['A', 'B', 'C', 'D', 'E'],
    answers: { A: yes, B: cond(ifAll('A', 'C')), C: cond(ifOthers(4), ifAll('A')), D: cond(ifAll('B')), E: no },
    attend: ['A', 'B', 'C', 'D'],
    why: 'C は人数では届かないが「A が来るなら」で成立し、B・D も成立',
  },
  {
    category: '連鎖',
    title: '人数不足が間接的に広がる',
    members: ['A', 'B', 'C', 'D', 'E', 'F'],
    answers: { A: cond(ifAll('B')), B: cond(ifAll('C')), C: cond(ifOthers(5)), D: yes, E: no, F: no },
    attend: ['D'],
    why: 'C は自分以外が最大3人で5人に届かない → B → A と不参加',
  },
  {
    category: '連鎖',
    title: '2つのグループは互いに影響しない',
    members: ['A', 'B', 'C', 'D', 'E'],
    answers: { A: cond(ifAll('B')), B: cond(ifAll('A')), C: cond(ifAll('D')), D: no, E: yes },
    attend: ['A', 'B', 'E'],
    why: 'A・B は支え合って参加、C は D が来ないので不参加、E は「行く」',
  },

  // ---------------- 大人数 ----------------
  {
    category: '大人数',
    title: '10人: 5人が「行く」、5人が「自分以外7人以上」',
    members: P(10),
    answers: Object.fromEntries(P(10).map((p, i) => [p, i < 5 ? yes : cond(ifOthers(7))])),
    attend: P(10),
    why: '全員参加なら自分以外は9人で、条件付きの5人も成立',
  },
  {
    category: '大人数',
    title: '10人: 条件が厳しすぎて条件付きの人が全員不参加',
    members: P(10),
    answers: Object.fromEntries(P(10).map((p, i) => [p, i < 4 ? yes : i === 4 ? no : cond(ifOthers(9))])),
    attend: P(4),
    why: '「行かない」が1人いるので、自分以外は最大8人で9人に届かない',
  },

  // ---------------- メンバーの削除 ----------------
  {
    category: 'メンバー削除',
    title: '「B と R が全員来るなら」で R が削除された',
    members: ['A', 'B'],
    removed: ['R'],
    answers: { A: cond(ifAll('B', 'R')), B: yes },
    attend: ['B'],
    why: '削除された R は来ない扱いなので、全員はそろわない',
  },
  {
    category: 'メンバー削除',
    title: '「B か R の誰か1人でも」で R が削除された',
    members: ['A', 'B'],
    removed: ['R'],
    answers: { A: cond(ifAny('B', 'R')), B: yes },
    attend: ['A', 'B'],
    why: 'B が来るので成立',
  },
];
