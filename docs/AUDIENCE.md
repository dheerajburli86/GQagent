# In-house vs outside members (owner, 9 Dec 2026)

GLOCOM / LOCOM (house colour bands, ranks, band changes) is for GQuants' in-house members only. XRayDar sends
`user.audience` ("inhouse" | "outside") with every dashboard question and returns `audience` from
`/api/agent/access` for a linked Telegram account. For an outside member (also a guest), `src/audience.js`:

1. puts `OUTSIDE_RULE` at the top of the system prompt;
2. calls XRayDar with `x-xraydar-audience: outside` (XRayDar strips GLOCOM server-side);
3. strips GLOCOM keys and sentences from every tool result (`src/agent.js`), whatever the tool;
4. strips the final answer and the remembered history (`stripAnswer`).

Unlinked Telegram team members and in-house members are unchanged. Tests: `tests/audience.test.cjs`.
