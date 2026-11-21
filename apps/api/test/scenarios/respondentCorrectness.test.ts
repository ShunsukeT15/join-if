import { describe, expect, it } from 'vitest';
import { solve, type SolverAnswer } from '../../src/domain/solver.js';
import { bruteForceBest, checkEveryRespondent, type OracleAnswer } from './oracle.js';
import { SCENARIOS, type AnswerSpec, type Scenario } from './scenarios.js';

/** Scenario answers → solver/oracle input (names are used as ids). */
function toAnswers(s: Scenario): Map<string, OracleAnswer> {
  const map = new Map<string, OracleAnswer>();
  for (const [name, a] of Object.entries(s.answers) as [string, AnswerSpec][]) {
    if (a === null) continue;
    if (a === 'yes' || a === 'no') map.set(name, { choice: a, patterns: [] });
    else map.set(name, { choice: 'cond', patterns: a.or });
  }
  return map;
}

const sorted = (xs: Iterable<string>) => [...xs].sort();

// ---------------------------------------------------------------------------
// 1. Hand-checked patterns: every respondent gets the expected outcome
// ---------------------------------------------------------------------------

const categories = [...new Set(SCENARIOS.map((s) => s.category))];

describe('各回答者にとって正しい結果になる（手計算の期待値と照合）', () => {
  for (const category of categories) {
    describe(category, () => {
      for (const s of SCENARIOS.filter((x) => x.category === category)) {
        it(s.title, () => {
          const answers = toAnswers(s);
          const result = solve(s.members, answers as Map<string, SolverAnswer>);

          // Each respondent, one by one, with the reason in the failure message.
          for (const m of s.members) {
            const expected = s.attend.includes(m);
            expect(result.has(m), `${m} は${expected ? '参加' : '不参加'}になるはず（${s.why}）`).toBe(expected);
          }
          expect(sorted(result)).toEqual(sorted(s.attend));

          // The independent checks agree with the hand-computed answer.
          expect(checkEveryRespondent(s.members, answers, result)).toEqual([]);
          const { best, unique } = bruteForceBest(s.members, answers);
          expect(unique, '参加者が最大の組み合わせは1つに決まる').toBe(true);
          expect(sorted(best)).toEqual(sorted(s.attend));
        });
      }
    });
  }

  it('パターン表は十分な種類を含む', () => {
    expect(SCENARIOS.length).toBeGreaterThanOrEqual(35);
    expect(categories.length).toBeGreaterThanOrEqual(9);
  });
});

// ---------------------------------------------------------------------------
// 2. Random inputs: the promises to every respondent always hold
// ---------------------------------------------------------------------------

function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Random valid answers (the same constraints the API enforces). */
function randomRoom(rand: () => number, maxMembers = 10) {
  const n = 1 + Math.floor(rand() * maxMembers);
  const members = Array.from({ length: n }, (_, i) => `m${i}`);
  const answers = new Map<string, OracleAnswer>();
  for (const m of members) {
    const r = rand();
    if (r < 0.1) continue;
    if (r < 0.3) answers.set(m, { choice: 'yes', patterns: [] });
    else if (r < 0.4) answers.set(m, { choice: 'no', patterns: [] });
    else if (n > 1) {
      const count = 1 + Math.floor(rand() * 3);
      const patterns = [];
      for (let k = 0; k < count; k++) {
        const people = members.filter((x) => x !== m && rand() < 0.35);
        const usePeople = people.length > 0 && rand() < 0.75;
        const need = usePeople ? 1 + Math.floor(rand() * people.length) : 0;
        const useTotal = !usePeople || rand() < 0.3;
        const minTotal = useTotal ? 1 + Math.floor(rand() * (n - 1)) : 0;
        patterns.push({ people: usePeople ? people : [], need, minTotal });
      }
      answers.set(m, { choice: 'cond', patterns });
    } else answers.set(m, { choice: 'yes', patterns: [] });
  }
  return { members, answers };
}

const run = (members: readonly string[], answers: Map<string, OracleAnswer>) =>
  solve(members, answers as Map<string, SolverAnswer>);

function shuffle<T>(xs: T[], rand: () => number): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

describe('どんな回答でも各回答者への約束が守られる（ランダム 3,000 ケース）', () => {
  it('「行く」は参加／「行かない」・未回答は不参加／参加者の条件は成立／不参加の人に参加の余地はない', () => {
    const rand = rng(20261121);
    for (let i = 0; i < 3000; i++) {
      const { members, answers } = randomRoom(rand);
      const result = run(members, answers);
      const violations = checkEveryRespondent(members, answers, result);
      expect(violations, `case ${i}: ${JSON.stringify(violations)}`).toEqual([]);
    }
  });
});

describe('結果の性質（ランダム）', () => {
  it('メンバーの並び順や条件の並び順を変えても結果は同じ', () => {
    const rand = rng(7);
    for (let i = 0; i < 1000; i++) {
      const { members, answers } = randomRoom(rand);
      const base = sorted(run(members, answers));
      const shuffled = new Map(
        shuffle([...answers.entries()], rand).map(([k, a]) => [k, { ...a, patterns: shuffle(a.patterns, rand) }]),
      );
      expect(sorted(run(shuffle(members, rand), shuffled)), `case ${i}`).toEqual(base);
    }
  });

  it('誰かが「行く」に変えても、ほかの参加者が不参加になることはない', () => {
    const rand = rng(11);
    for (let i = 0; i < 1000; i++) {
      const { members, answers } = randomRoom(rand);
      const before = run(members, answers);
      const who = members[Math.floor(rand() * members.length)]!;
      const after = run(members, new Map(answers).set(who, { choice: 'yes', patterns: [] }));
      for (const m of before) expect(after.has(m), `case ${i}: ${who} を「行く」にしたら ${m} が外れた`).toBe(true);
      expect(after.has(who)).toBe(true);
    }
  });

  it('誰かが「行かない」に変えても、ほかに参加者が増えることはない', () => {
    const rand = rng(13);
    for (let i = 0; i < 1000; i++) {
      const { members, answers } = randomRoom(rand);
      const before = run(members, answers);
      const who = members[Math.floor(rand() * members.length)]!;
      const after = run(members, new Map(answers).set(who, { choice: 'no', patterns: [] }));
      for (const m of after) expect(before.has(m), `case ${i}: ${who} を「行かない」にしたら ${m} が増えた`).toBe(true);
      expect(after.has(who)).toBe(false);
    }
  });

  it('関係のないメンバー（行かない・未回答）が増えても結果は変わらない', () => {
    const rand = rng(17);
    for (let i = 0; i < 1000; i++) {
      const { members, answers } = randomRoom(rand);
      const base = sorted(run(members, answers));
      const withExtra = new Map(answers).set('extra-no', { choice: 'no', patterns: [] });
      expect(sorted(run([...members, 'extra-no', 'extra-unanswered'], withExtra)), `case ${i}`).toEqual(base);
    }
  });

  it('同じ入力なら何度計算しても同じ結果', () => {
    const rand = rng(19);
    for (let i = 0; i < 300; i++) {
      const { members, answers } = randomRoom(rand);
      expect(sorted(run(members, answers))).toEqual(sorted(run(members, answers)));
    }
  });

  it('100人でも約束が守られる（参加者の条件の成立・「行く」は参加など）', () => {
    const rand = rng(23);
    for (let i = 0; i < 50; i++) {
      const { members, answers } = randomRoom(rand, 100);
      const result = run(members, answers);
      // Exhaustive search is impossible at 100 people; check every other promise.
      expect(checkEveryRespondent(members, answers, result, { exhaustive: false })).toEqual([]);
    }
  });
});
