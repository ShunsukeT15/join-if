import { describe, expect, it } from 'vitest';
import { makeHarness } from '../support/http.js';
import { SCENARIOS, type AnswerSpec, type Scenario } from './scenarios.js';

/**
 * End-to-end through the HTTP API, as real respondents would use it:
 * invite → open the invite (or pick the name) → answer → (remove members) → close,
 * then every respondent opens their own page and sees the result.
 */
async function runScenario(s: Scenario, mode: 'individual' | 'group') {
  const h = makeHarness();
  const created = await h.call('POST', '/api/rooms', { body: { title: s.title.slice(0, 100), inviteMode: mode } });
  const roomId: string = created.json.roomId;
  const admin = { admin: created.json.adminToken as string };
  const groupToken: string | undefined =
    mode === 'group' ? (await h.call('GET', `/api/rooms/${roomId}/admin`, { tokens: admin })).json.groupToken : undefined;

  // Register everyone (including members removed later) and let each get their own URL.
  const ids: Record<string, string> = {};
  const tokens: Record<string, string> = {};
  for (const name of [...s.members, ...(s.removed ?? [])]) {
    const added = await h.call('POST', `/api/rooms/${roomId}/members`, { tokens: admin, body: { name } });
    expect(added.status, `${name} を追加`).toBe(201);
    ids[name] = added.json.member.id;
    const claim =
      mode === 'individual'
        ? await h.call('POST', `/api/rooms/${roomId}/claim`, { tokens: { invite: added.json.member.inviteToken } })
        : await h.call('POST', `/api/rooms/${roomId}/group/claim`, { tokens: { group: groupToken! }, body: { memberId: ids[name] } });
    expect(claim.status, `${name} が自分のURLを受け取る`).toBe(200);
    tokens[name] = claim.json.memberToken;
  }

  // Each respondent answers with their own URL.
  const sent: Record<string, unknown> = {};
  for (const [name, a] of Object.entries(s.answers) as [string, AnswerSpec][]) {
    if (a === null) continue;
    const body =
      a === 'yes' || a === 'no'
        ? { choice: a }
        : {
            choice: 'cond',
            patterns: a.or.map((p) => ({ people: p.people.map((n) => ids[n]!), need: p.need, minTotal: p.minTotal })),
          };
    const res = await h.call('PUT', `/api/rooms/${roomId}/me/answer`, { tokens: { member: tokens[name]! }, body });
    expect(res.status, `${name} の回答を保存（${JSON.stringify(res.json?.error ?? '')}）`).toBe(200);
    sent[name] = body;
  }

  for (const name of s.removed ?? []) {
    expect((await h.call('DELETE', `/api/rooms/${roomId}/members/${ids[name]}`, { tokens: admin })).status).toBe(204);
  }

  const closed = await h.call('POST', `/api/rooms/${roomId}/close`, { tokens: admin });
  expect(closed.status).toBe(200);
  return { h, roomId, admin, ids, tokens, sent, closed };
}

for (const mode of ['individual', 'group'] as const) {
  describe(`API 経由で各回答者の画面に正しい結果が出る（${mode === 'individual' ? '一人ずつ招待' : 'グループ招待'}）`, () => {
    for (const s of SCENARIOS) {
      it(`[${s.category}] ${s.title}`, async () => {
        const { h, roomId, admin, ids, tokens, sent, closed } = await runScenario(s, mode);
        const nameOf = new Map(Object.entries(ids).map(([n, id]) => [id, n]));
        const expected = [...s.attend].sort();
        const names = (attending: string[]) => attending.map((id) => nameOf.get(id) ?? id).sort();

        // Organizer sees the expected result.
        expect(names(closed.json.result.attending)).toEqual(expected);
        expect(names((await h.call('GET', `/api/rooms/${roomId}/admin`, { tokens: admin })).json.result.attending)).toEqual(
          expected,
        );

        // Every respondent, on their own page.
        for (const m of s.members) {
          const me = await h.call('GET', `/api/rooms/${roomId}/me`, { tokens: { member: tokens[m]! } });
          expect(me.status, `${m} が自分の画面を開ける`).toBe(200);
          const attending: string[] = me.json.result.attending;
          // Same result for everyone.
          expect(names(attending), `${m} の画面の結果`).toEqual(expected);
          // "Am I attending?" — the thing each respondent actually wants to know.
          const shouldAttend = s.attend.includes(m);
          expect(attending.includes(ids[m]!), `${m} の画面で自分が${shouldAttend ? '参加' : '不参加'}になっている（${s.why}）`).toBe(
            shouldAttend,
          );
          // Their own answer comes back exactly as sent; nobody else's answer is in the response.
          const own = me.json.me.answer;
          if (sent[m] === undefined) expect(own).toBeNull();
          else {
            const body = sent[m] as { choice: string; patterns?: unknown };
            expect(own.choice).toBe(body.choice);
            expect(own.patterns).toEqual(body.patterns ?? []);
          }
          const { me: _mine, ...rest } = me.json;
          expect(JSON.stringify(rest)).not.toMatch(/"choice"|"patterns"/);
        }

        // Removed members can no longer open their page.
        for (const r of s.removed ?? []) {
          expect((await h.call('GET', `/api/rooms/${roomId}/me`, { tokens: { member: tokens[r]! } })).status).toBe(404);
        }
      });
    }
  });
}
