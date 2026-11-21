/**
 * An independent reference for "is this result right for every respondent?".
 * Written separately from src/domain/solver.ts on purpose (no shared code), so a bug in
 * the solver cannot hide itself in the check.
 */
import type { Choice } from '../../src/domain/types.js';

export interface OraclePattern {
  people: string[];
  need: number;
  minTotal: number;
}
export interface OracleAnswer {
  choice: Choice;
  patterns: OraclePattern[];
}

/** Does this one pattern hold for `self` if exactly `group` attends? */
function patternHoldsIn(self: string, p: OraclePattern, group: ReadonlySet<string>): boolean {
  if (p.need < 1 && p.minTotal < 1) return false;
  const present = p.people.filter((x) => x !== self && group.has(x)).length;
  const others = [...group].filter((x) => x !== self).length;
  return present >= p.need && others >= p.minTotal;
}

/** Is `self` happy attending together with exactly `group` (which contains self)? */
export function wantsToAttendWith(self: string, answer: OracleAnswer | undefined, group: ReadonlySet<string>): boolean {
  if (!answer) return false;
  if (answer.choice === 'yes') return true;
  if (answer.choice === 'no') return false;
  return answer.patterns.some((p) => patternHoldsIn(self, p, group));
}

/** A group where every member is happy to attend with exactly that group. */
export function isFeasible(group: ReadonlySet<string>, answers: ReadonlyMap<string, OracleAnswer>): boolean {
  return [...group].every((m) => wantsToAttendWith(m, answers.get(m), group));
}

/**
 * Every feasible group, by brute force (members ≤ 14). With monotone conditions the union of
 * feasible groups is itself feasible, so the largest group is unique; this returns it and
 * whether it was indeed unique.
 */
export function bruteForceBest(members: readonly string[], answers: ReadonlyMap<string, OracleAnswer>) {
  const candidates = members.filter((m) => {
    const c = answers.get(m)?.choice;
    return c === 'yes' || c === 'cond';
  });
  if (candidates.length > 14) throw new Error('too many members for brute force');
  let best: Set<string> = new Set();
  let bestCount = 0;
  const canAttendSomehow = new Set<string>();
  for (let mask = 0; mask < 1 << candidates.length; mask++) {
    const group = new Set(candidates.filter((_, i) => mask & (1 << i)));
    if (!isFeasible(group, answers)) continue;
    for (const m of group) canAttendSomehow.add(m);
    if (group.size > best.size) {
      best = group;
      bestCount = 1;
    } else if (group.size === best.size) bestCount++;
  }
  return { best, unique: bestCount === 1, canAttendSomehow };
}

export interface Violation {
  member: string;
  problem: string;
}

/**
 * Checks a result against what each respondent asked for. Returns every broken promise.
 * - "行く" must attend; "行かない" / unanswered must not.
 * - An attending conditional respondent's condition must hold in the result.
 * - A conditional respondent left out must have had no way to attend in any group where
 *   everyone's condition holds (otherwise they were dropped unfairly).
 */
export function checkEveryRespondent(
  members: readonly string[],
  answers: ReadonlyMap<string, OracleAnswer>,
  result: ReadonlySet<string>,
  opts: { exhaustive?: boolean } = { exhaustive: true },
): Violation[] {
  const v: Violation[] = [];
  for (const r of result) {
    if (!members.includes(r)) v.push({ member: r, problem: 'メンバーではない人が参加になっている' });
  }
  const reachable = opts.exhaustive ? bruteForceBest(members, answers).canAttendSomehow : null;

  for (const m of members) {
    const a = answers.get(m);
    const attends = result.has(m);
    if (!a) {
      if (attends) v.push({ member: m, problem: '未回答なのに参加になっている' });
      continue;
    }
    if (a.choice === 'yes' && !attends) v.push({ member: m, problem: '「行く」なのに不参加になっている' });
    if (a.choice === 'no' && attends) v.push({ member: m, problem: '「行かない」なのに参加になっている' });
    if (a.choice === 'cond') {
      if (attends && !wantsToAttendWith(m, a, result)) {
        v.push({ member: m, problem: '条件を満たしていないのに参加になっている' });
      }
      if (!attends && reachable?.has(m)) {
        v.push({ member: m, problem: '条件を満たせる組み合わせがあるのに不参加になっている' });
      }
    }
  }
  return v;
}
