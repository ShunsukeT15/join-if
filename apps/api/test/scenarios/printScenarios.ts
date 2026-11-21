// Prints the hand-checked scenarios as Markdown:
//   npm run scenarios:doc -w @himitsu/api   (writes docs/LOGIC_TEST_SCENARIOS.md)
import { SCENARIOS, type AnswerSpec, type PatternSpec } from './scenarios.js';

function pattern(p: PatternSpec): string {
  const parts: string[] = [];
  if (p.need > 0) {
    const who = p.people.join('・');
    if (p.people.length === 1) parts.push(`${who}が来る`);
    else if (p.need === p.people.length) parts.push(`${who}が全員来る`);
    else if (p.need === 1) parts.push(`${who}の誰か1人でも来る`);
    else parts.push(`${who}のうち${p.need}人以上が来る`);
  }
  if (p.minTotal > 0) parts.push(`自分以外が${p.minTotal}人以上`);
  return parts.join('かつ') + 'なら';
}

function answer(a: AnswerSpec | undefined): string {
  if (a === undefined || a === null) return '未回答';
  if (a === 'yes') return '行く';
  if (a === 'no') return '行かない';
  return a.or.map(pattern).join('、または') + '行く';
}

const lines: string[] = [
  '# 集計ロジックのテストパターン',
  '',
  '`apps/api/test/scenarios/scenarios.ts` から自動生成（`npm run scenarios:doc -w @himitsu/api`）。',
  '期待結果は仕様 6 章のルールから手で計算したもので、集計ロジックの出力を写したものではありません。',
  '',
  '各パターンは次の3通りで検証しています。',
  '',
  '1. 集計ロジックの結果が、一人ひとりについて期待結果と一致する',
  '2. 集計ロジックとは別に書いた検証（全組み合わせの総当たり）でも同じ結果になる',
  '3. API 経由（招待 → 回答 → 締め切り）で、各回答者の画面に同じ結果が出る（一人ずつ招待・グループ招待の両方）',
  '',
];
let category = '';
for (const s of SCENARIOS) {
  if (s.category !== category) {
    category = s.category;
    lines.push(`## ${category}`, '');
  }
  lines.push(`### ${s.title}`, '', '| メンバー | 回答 | 結果 |', '| --- | --- | --- |');
  for (const m of [...s.members, ...(s.removed ?? [])]) {
    const removed = s.removed?.includes(m);
    lines.push(
      `| ${m}${removed ? '（締め切り前に削除）' : ''} | ${answer(s.answers[m])} | ${removed ? '—' : s.attend.includes(m) ? '**参加**' : '不参加'} |`,
    );
  }
  lines.push('', `理由: ${s.why}`, '');
}
console.log(lines.join('\n'));
