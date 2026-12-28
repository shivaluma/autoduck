import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  CHAOS_CARD_TYPES, crossingsToSettle, cutLine, dangerOutlook, dangerZone, finishedCount, groupStandings, readChaosSetup, resolveChaosLosers, settlesWithRivalFirst,
  type ChaosSetup, type RankedDuck,
} from '../src/race/danger-zone'

/**
 * Test-only hindsight: for a finishing order that is already known, the finish that leaves nothing to decide
 * (`index` -1 when the losers never depended on the race). The canvas has no such function: it never reads a result.
 */
function decidingFinish(setup: ChaosSetup, finalOrder: readonly string[]) {
  const losers = resolveChaosLosers(setup, finalOrder)
  if (!losers) return null
  for (let done = 0; done <= finalOrder.length; done += 1) {
    const outlook = dangerOutlook(setup, finalOrder, done)
    if (!outlook) return null
    if (outlook.settled) return { index: done - 1, playerId: done > 0 ? finalOrder[done - 1]! : null, losers }
  }
  return { index: finalOrder.length - 1, playerId: finalOrder[finalOrder.length - 1] ?? null, losers }
}

const ids = (count: number) => Array.from({ length: count }, (_, index) => `p${index + 1}`)
const card = (type: ChaosSetup['type'], extra: Partial<ChaosSetup> = {}): ChaosSetup => ({ type, groups: [], targetPlayerId: null, ...extra })
const duo = (...groups: string[][]) => card('DUO', { groups })
const constructors = (first: string[], second: string[]) => card('CONSTRUCTORS', { groups: [first, second] })
const bounty = (targetPlayerId: string) => card('BOUNTY_HUNT', { targetPlayerId })

/** p1..pN spread over the track, `finished` of them home. */
function field(count: number, options: { finished?: number; step?: number; lead?: number } = {}): RankedDuck[] {
  const finished = options.finished ?? 0
  const step = options.step ?? 0.02
  return ids(count).map((playerId, index) => ({ playerId, progress: index < finished ? 1 : (options.lead ?? 0.9) - (index - finished) * step }))
}

// --- The rules, against the values pinned in crates/race-core/src/chaos.rs and tests/race_chaos_plugins.rs ---

test('NORMAL, REVERSE, TRIPLE_ELIMINATION and CUT_LINE match the engine on 8 ducks', () => {
  const order = ids(8)
  assert.deepEqual(resolveChaosLosers(card('NORMAL'), order), ['p7', 'p8'])
  assert.deepEqual(resolveChaosLosers(card('REVERSE'), order), ['p2', 'p1'])
  assert.deepEqual(resolveChaosLosers(card('TRIPLE_ELIMINATION'), order), ['p6', 'p7', 'p8'])
  assert.deepEqual(resolveChaosLosers(card('CUT_LINE'), order), ['p5', 'p6', 'p7', 'p8'])
})

test('small and odd lobbies: slices saturate and the cut is the upper half rounded up', () => {
  assert.deepEqual(resolveChaosLosers(card('NORMAL'), ids(2)), ['p1', 'p2'])
  assert.deepEqual(resolveChaosLosers(card('TRIPLE_ELIMINATION'), ids(2)), ['p1', 'p2'])
  assert.deepEqual(resolveChaosLosers(card('TRIPLE_ELIMINATION'), ids(3)), ['p1', 'p2', 'p3'])
  assert.deepEqual(resolveChaosLosers(card('CUT_LINE'), ids(7)), ['p5', 'p6', 'p7'])
  assert.deepEqual(resolveChaosLosers(card('CUT_LINE'), ids(3)), ['p3'])
  assert.deepEqual(resolveChaosLosers(card('CUT_LINE'), ids(2)), ['p2'])
  assert.deepEqual(resolveChaosLosers(card('REVERSE'), ids(2)), ['p2', 'p1'])
})

test('DUO: the pair with the worst average loses, in its own order', () => {
  const pairs = duo(['p1', 'p8'], ['p3', 'p6'], ['p2', 'p4'], ['p5', 'p7'])
  assert.deepEqual(resolveChaosLosers(pairs, ids(8)), ['p5', 'p7'])
})

test('DUO ties: the group with the worst member loses; identical scores fall back to the draw order', () => {
  // Averages 2.5 and 2.5: p1+p4 has the worse worst member. Losers come in the group's own order.
  assert.deepEqual(resolveChaosLosers(duo(['p1', 'p4'], ['p2', 'p3']), ids(4)), ['p1', 'p4'])
  assert.deepEqual(resolveChaosLosers(duo(['p2', 'p3'], ['p4', 'p1']), ids(4)), ['p4', 'p1'])
  // A trio and a pair that both average 3: worst member 5 against 4.
  assert.deepEqual(resolveChaosLosers(duo(['p2', 'p3', 'p4'], ['p1', 'p5']), ids(5)), ['p1', 'p5'])
  // Three pairs that all average 3.5: the one holding rank 6.
  assert.deepEqual(resolveChaosLosers(duo(['p3', 'p4'], ['p2', 'p5'], ['p1', 'p6']), ids(6)), ['p1', 'p6'])
  // Disjoint groups never share a worst member, so the later steps only show with a repeated group:
  // identical scores, the first one drawn loses.
  assert.deepEqual(resolveChaosLosers(duo(['p3', 'p4'], ['p4', 'p3']), ids(4)), ['p3', 'p4'])
})

test('DUO with an odd lobby: the trio is scored by its average', () => {
  // prepare() merges the odd duck into the last pair: [p1, p2], [p3, p4, p5].
  const groups = duo(['p1', 'p5'], ['p2', 'p3', 'p4'])
  // [p1, p5] averages 3, [p2, p3, p4] averages 3: tie, worst member 5 loses.
  assert.deepEqual(resolveChaosLosers(groups, ids(5)), ['p1', 'p5'])
  // After p5 passes p4 the pair averages 2.5 and the trio 3.33.
  assert.deepEqual(resolveChaosLosers(groups, ['p1', 'p2', 'p3', 'p5', 'p4']), ['p2', 'p3', 'p4'])
})

test('DUO with an empty custom group orders like the engine (its -Infinity worst member never loses the tie-break)', () => {
  assert.deepEqual(resolveChaosLosers(duo([], ['p1', 'p2']), ids(2)), ['p1', 'p2'])
  assert.deepEqual(resolveChaosLosers(duo(['p1', 'p2'], []), ids(2)), ['p1', 'p2'])
  assert.deepEqual(resolveChaosLosers(duo([]), ids(2)), [])
})

test('CONSTRUCTORS: the worse average loses, both teams on a tie, losers in rank order', () => {
  assert.deepEqual(resolveChaosLosers(constructors(['p1', 'p4'], ['p2', 'p3']), ids(4)), ['p1', 'p2', 'p3', 'p4'])
  assert.deepEqual(resolveChaosLosers(constructors(['p8', 'p1', 'p2', 'p3'], ['p4', 'p5', 'p6', 'p7']), ids(8)), ['p4', 'p5', 'p6', 'p7'])
  assert.deepEqual(resolveChaosLosers(constructors(['p5', 'p6', 'p7', 'p8'], ['p4', 'p3', 'p2', 'p1']), ids(8)), ['p5', 'p6', 'p7', 'p8'])
  // Odd lobby (3 v 2): averages, not totals. [p1, p2, p5] = 2.67 v [p3, p4] = 3.5.
  assert.deepEqual(resolveChaosLosers(constructors(['p1', 'p2', 'p5'], ['p3', 'p4']), ids(5)), ['p3', 'p4'])
  // Odd lobby tie: [p1, p3, p5] = 3 v [p2, p4] = 3.
  assert.deepEqual(resolveChaosLosers(constructors(['p1', 'p3', 'p5'], ['p2', 'p4']), ids(5)), ['p1', 'p2', 'p3', 'p4', 'p5'])
})

test('BOUNTY_HUNT: Wanted inside the Top 50% saves itself, outside it drags everyone behind', () => {
  assert.deepEqual(resolveChaosLosers(bounty('p4'), ids(8)), ['p7', 'p8'])
  assert.deepEqual(resolveChaosLosers(bounty('p5'), ids(8)), ['p5', 'p6', 'p7', 'p8'])
  assert.deepEqual(resolveChaosLosers(bounty('p8'), ids(8)), ['p8'])
  // Odd lobby: the cut is rank 4 of 7.
  assert.deepEqual(resolveChaosLosers(bounty('p4'), ids(7)), ['p6', 'p7'])
  assert.deepEqual(resolveChaosLosers(bounty('p5'), ids(7)), ['p5', 'p6', 'p7'])
  // Wanted escapes but still finishes in the bottom two of a small lobby.
  assert.deepEqual(resolveChaosLosers(bounty('p1'), ids(2)), ['p1', 'p2'])
})

test('whatever the engine rejects resolves to null', () => {
  assert.equal(resolveChaosLosers(card('NORMAL'), ids(1)), null)
  assert.equal(resolveChaosLosers(card('REVERSE'), ['a', 'a']), null)
  assert.equal(resolveChaosLosers(duo(), ids(8)), null)
  assert.equal(resolveChaosLosers(duo(['p1', 'zz']), ids(8)), null)
  assert.equal(resolveChaosLosers(card('CONSTRUCTORS', { groups: [['p1']] }), ids(8)), null)
  assert.equal(resolveChaosLosers(constructors(['p1'], ['zz']), ids(8)), null)
  assert.equal(resolveChaosLosers(bounty('zz'), ids(8)), null)
  assert.equal(resolveChaosLosers(card('BOUNTY_HUNT'), ids(8)), null)
})

test('readChaosSetup: unknown types and cards without their groups or target give null', () => {
  assert.deepEqual(readChaosSetup('NORMAL'), card('NORMAL'))
  assert.deepEqual(readChaosSetup({ type: 'CUT_LINE', targetPlayerId: null }), card('CUT_LINE'))
  assert.deepEqual(readChaosSetup({ type: 'DUO', groups: [['a', 'b']] }), duo(['a', 'b']))
  assert.deepEqual(readChaosSetup({ type: 'BOUNTY_HUNT', targetPlayerId: 'a' }), bounty('a'))
  for (const input of [undefined, null, '', 'MYSTERY', { type: 'S2_RULE' }, 'DUO', 'CONSTRUCTORS', 'BOUNTY_HUNT', { type: 'DUO', groups: [] },
    { type: 'DUO', groups: [['a', 1]] }, { type: 'CONSTRUCTORS', groups: [['a'], ['b'], ['c']] }, { type: 'BOUNTY_HUNT', targetPlayerId: null }]) {
    assert.equal(readChaosSetup(input), null, JSON.stringify(input))
  }
  assert.equal(CHAOS_CARD_TYPES.length, 7)
})

// --- The live zone: duels and the bubble ---

test('NORMAL: the duck above the line is on the bubble, with its gap to the best loser', () => {
  const zone = dangerZone(card('NORMAL'), field(8))!
  assert.deepEqual(zone.losers, ['p7', 'p8'])
  assert.equal(zone.duels.length, 1)
  assert.deepEqual({ ...zone.duels[0], gap: 0 }, { aheadId: 'p6', behindId: 'p7', gap: 0, enter: ['p6'], escape: ['p7'] })
  assert.ok(Math.abs(zone.duels[0]!.gap - 0.02) < 1e-9)
  assert.deepEqual(zone.bubble.map((entry) => [entry.playerId, entry.rivalId]), [['p6', 'p7']])
})

test('REVERSE: third place is on the bubble; a finished leader can no longer be passed', () => {
  const zone = dangerZone(card('REVERSE'), field(8))!
  assert.deepEqual(zone.losers, ['p2', 'p1'])
  assert.deepEqual(zone.bubble.map((entry) => [entry.playerId, entry.rivalId]), [['p3', 'p2']])
  const afterFirst = dangerZone(card('REVERSE'), field(8, { finished: 1 }))!
  assert.deepEqual(afterFirst.bubble.map((entry) => entry.playerId), ['p3'])
  const afterTwo = dangerZone(card('REVERSE'), field(8, { finished: 2 }))!
  assert.deepEqual(afterTwo.losers, ['p2', 'p1'])
  assert.deepEqual(afterTwo.duels, [])
})

test('TRIPLE_ELIMINATION and CUT_LINE put the duck just above their line on the bubble', () => {
  assert.deepEqual(dangerZone(card('TRIPLE_ELIMINATION'), field(8))!.bubble.map((entry) => entry.playerId), ['p5'])
  assert.deepEqual(dangerZone(card('CUT_LINE'), field(8))!.bubble.map((entry) => entry.playerId), ['p4'])
  assert.deepEqual(dangerZone(card('CUT_LINE'), field(7))!.bubble.map((entry) => entry.playerId), ['p4'])
})

test('DUO: duels are the overtakes that hand the worst average to another pair', () => {
  // Averages: [p1, p8] 4.5, [p3, p6] 4.5, [p2, p4] 3, [p5, p7] 6. No single overtake saves p5 + p7.
  assert.deepEqual(dangerZone(duo(['p1', 'p8'], ['p3', 'p6'], ['p2', 'p4'], ['p5', 'p7']), field(8))!.duels, [])
  // [p1, p6] 3.5, [p2, p5] 3.5, [p3, p4] 3.5: p1 + p6 lose on the worst member; p6 passing p5 flips it.
  const zone = dangerZone(duo(['p3', 'p4'], ['p2', 'p5'], ['p1', 'p6']), field(6))!
  assert.deepEqual(zone.losers, ['p1', 'p6'])
  const flip = zone.duels.find((duel) => duel.aheadId === 'p5' && duel.behindId === 'p6')!
  assert.deepEqual([flip.enter, flip.escape], [['p2', 'p5'], ['p1', 'p6']])
  assert.ok(zone.bubble.some((entry) => entry.playerId === 'p5' && entry.rivalId === 'p1'))
})

test('CONSTRUCTORS: a tie makes everyone a loser and any cross-team overtake breaks it', () => {
  const zone = dangerZone(constructors(['p1', 'p4'], ['p2', 'p3']), field(4))!
  assert.deepEqual(zone.losers, ['p1', 'p2', 'p3', 'p4'])
  // p2 passing p1, or p4 passing p3, saves the passing team; p3 passing p2 changes nothing (same team).
  assert.deepEqual(zone.duels.map((duel) => [duel.aheadId, duel.behindId, duel.escape]).sort(), [['p1', 'p2', ['p2', 'p3']], ['p3', 'p4', ['p1', 'p4']]])
  assert.deepEqual(zone.bubble, [])
})

test('BOUNTY_HUNT: Wanted on the cut is one overtake from dragging the back of the field down', () => {
  const zone = dangerZone(bounty('p4'), field(8))!
  assert.deepEqual(zone.losers, ['p7', 'p8'])
  const drag = zone.duels.find((duel) => duel.aheadId === 'p4' && duel.behindId === 'p5')!
  // p5 passes Wanted: Wanted is fifth and loses with p6, p7, p8; p5 is safe.
  assert.deepEqual([drag.enter, drag.escape], [['p4', 'p6'], []])
  assert.deepEqual(zone.bubble.map((entry) => entry.playerId).sort(), ['p4', 'p6'])
  const caught = dangerZone(bounty('p5'), field(8))!
  assert.deepEqual(caught.losers, ['p5', 'p6', 'p7', 'p8'])
  const escape = caught.duels.find((duel) => duel.aheadId === 'p4' && duel.behindId === 'p5')!
  assert.deepEqual([escape.enter, escape.escape], [[], ['p5', 'p6']])
})

test('duels are sorted by gap and never involve a finished duck', () => {
  const ducks: RankedDuck[] = [
    { playerId: 'a', progress: 1 }, { playerId: 'b', progress: 1 }, { playerId: 'c', progress: 0.97 }, { playerId: 'd', progress: 0.9 }, { playerId: 'e', progress: 0.895 }, { playerId: 'f', progress: 0.8 },
  ]
  assert.equal(finishedCount(ducks), 2)
  const zone = dangerZone(bounty('d'), ducks)!
  // Cut is rank 3; Wanted d is fourth, so d, e, f lose. d passing c lets it escape; e passing d drops... nothing new.
  assert.deepEqual(zone.losers, ['d', 'e', 'f'])
  assert.deepEqual(zone.duels.map((duel) => [duel.aheadId, duel.behindId]), [['d', 'e'], ['c', 'd']])
  assert.ok(zone.duels[0]!.gap < zone.duels[1]!.gap)
  assert.equal(dangerZone(card('NORMAL'), [{ playerId: 'a', progress: 1 }]), null)
})

test('cutLine: one block at either end of the order, or nothing', () => {
  const order = ids(8)
  assert.deepEqual(cutLine(order, ['p7', 'p8']), { after: 6, side: 'below' })
  assert.deepEqual(cutLine(order, ['p2', 'p1']), { after: 2, side: 'above' })
  assert.deepEqual(cutLine(order, ['p5', 'p6', 'p7', 'p8']), { after: 4, side: 'below' })
  assert.equal(cutLine(order, ['p5', 'p7']), null)
  assert.equal(cutLine(order, order), null)
  assert.equal(cutLine(order, []), null)
})

// --- Can it still change? ---

test('NORMAL settles when the third-last duck is home', () => {
  const order = ids(8)
  assert.deepEqual(dangerOutlook(card('NORMAL'), order, 5), { certain: [], possible: ['p6', 'p7', 'p8'], settled: false, exact: true })
  assert.deepEqual(dangerOutlook(card('NORMAL'), order, 6), { certain: ['p7', 'p8'], possible: ['p7', 'p8'], settled: true, exact: true })
  assert.deepEqual(decidingFinish(card('NORMAL'), order), { index: 5, playerId: 'p6', losers: ['p7', 'p8'] })
  assert.deepEqual(decidingFinish(card('TRIPLE_ELIMINATION'), order)?.playerId, 'p5')
  assert.deepEqual(decidingFinish(card('CUT_LINE'), order)?.playerId, 'p4')
  assert.deepEqual(decidingFinish(card('CUT_LINE'), ids(14))?.playerId, 'p7')
})

test('REVERSE settles on the second finish; the winner is a certain loser from the first', () => {
  const order = ids(8)
  assert.deepEqual(dangerOutlook(card('REVERSE'), order, 1)?.certain, ['p1'])
  assert.equal(dangerOutlook(card('REVERSE'), order, 1)?.settled, false)
  assert.deepEqual(decidingFinish(card('REVERSE'), order), { index: 1, playerId: 'p2', losers: ['p2', 'p1'] })
})

test('BOUNTY_HUNT settles the moment Wanted finishes outside the Top 50%, else like NORMAL', () => {
  assert.deepEqual(decidingFinish(bounty('p5'), ids(8)), { index: 4, playerId: 'p5', losers: ['p5', 'p6', 'p7', 'p8'] })
  assert.deepEqual(decidingFinish(bounty('p2'), ids(8)), { index: 5, playerId: 'p6', losers: ['p7', 'p8'] })
  // With the Top 50% full and Wanted still racing, Wanted loses for sure and the rest depends on who beats it.
  const outlook = dangerOutlook(bounty('p12'), ids(14), 7)!
  assert.deepEqual(outlook.certain, ['p12'])
  assert.equal(outlook.settled, false)
  assert.deepEqual(outlook.possible.slice().sort(), ['p10', 'p11', 'p12', 'p13', 'p14', 'p8', 'p9'])
})

test('DUO and CONSTRUCTORS settle as soon as no finishing order changes the losers', () => {
  // Team 1 takes the top four of eight: settled when its fourth duck is home.
  assert.deepEqual(decidingFinish(constructors(['p1', 'p2', 'p3', 'p4'], ['p5', 'p6', 'p7', 'p8']), ids(8))?.playerId, 'p3')
  // Alternating teams: 16 v 20 of 36, team 2 cannot lose once p5 is home (it needs 18 to tie).
  const alternating = constructors(['p1', 'p3', 'p5', 'p7'], ['p2', 'p4', 'p6', 'p8'])
  assert.deepEqual(decidingFinish(alternating, ids(8))?.losers, ['p2', 'p4', 'p6', 'p8'])
  const pairs = duo(['p1', 'p8'], ['p3', 'p6'], ['p2', 'p4'], ['p5', 'p7'])
  const decided = decidingFinish(pairs, ids(8))!
  assert.deepEqual(decided.losers, ['p5', 'p7'])
  assert.equal(dangerOutlook(pairs, ids(8), decided.index + 1)?.settled, true)
  assert.equal(dangerOutlook(pairs, ids(8), decided.index)?.settled, false)
})

test('a two-duck NORMAL race is decided before it starts', () => {
  assert.deepEqual(decidingFinish(card('NORMAL'), ids(2)), { index: -1, playerId: null, losers: ['p1', 'p2'] })
})

test('the per-card rules agree with trying every finishing order', () => {
  const setups: ChaosSetup[] = [
    card('NORMAL'), card('REVERSE'), card('TRIPLE_ELIMINATION'), card('CUT_LINE'),
    bounty('p1'), bounty('p4'), bounty('p5'), bounty('p8'),
    constructors(['p1', 'p2', 'p3', 'p4'], ['p5', 'p6', 'p7', 'p8']),
    constructors(['p1', 'p3', 'p5', 'p7'], ['p2', 'p4', 'p6', 'p8']),
    constructors(['p1', 'p4', 'p6', 'p7'], ['p2', 'p3', 'p5', 'p8']),
    constructors(['p8', 'p2', 'p3'], ['p1', 'p4', 'p5', 'p6', 'p7']),
  ]
  const order = ids(8)
  for (const setup of setups) {
    for (let done = 0; done <= 8; done += 1) {
      const byRule = dangerOutlook(setup, order, done, 0)!
      const byForce = dangerOutlook(setup, order, done, 8)!
      const label = `${setup.type} ${setup.targetPlayerId ?? ''} ${JSON.stringify(setup.groups)} after ${done}`
      assert.equal(byRule.exact, true, label)
      assert.equal(byRule.settled, byForce.settled, label)
      assert.deepEqual([...byRule.certain].sort(), [...byForce.certain].sort(), label)
      assert.deepEqual([...byRule.possible].sort(), [...byForce.possible].sort(), label)
    }
  }
})

test('DUO above the exhaustive limit answers conservatively and says so', () => {
  const pairs = duo(...Array.from({ length: 7 }, (_, index) => [`p${index * 2 + 1}`, `p${index * 2 + 2}`]))
  const outlook = dangerOutlook(pairs, ids(14), 2)!
  assert.deepEqual([outlook.settled, outlook.exact, outlook.possible.length], [false, false, 14])
  assert.equal(dangerOutlook(pairs, ids(14), 8)!.exact, true)
})

test('groupStandings: averages per group and who is losing', () => {
  const standings = groupStandings(constructors(['p1', 'p2', 'p5'], ['p3', 'p4']), ids(5))
  assert.deepEqual(standings.map((entry) => [entry.index, Number(entry.average.toFixed(2)), entry.losing]), [[0, 2.67, false], [1, 3.5, true]])
  assert.deepEqual(groupStandings(card('NORMAL'), ids(5)), [])
})

test('fixtures of the engine\'s own tests (crates/race-core/src/chaos.rs: simple_rules, duo_and_constructors, bounty, invalid_rankings)', () => {
  const raw = ids(8)
  assert.deepEqual(resolveChaosLosers(card('NORMAL'), raw), ['p7', 'p8'])
  assert.deepEqual(resolveChaosLosers(card('REVERSE'), raw), ['p2', 'p1'])
  assert.deepEqual(resolveChaosLosers(card('TRIPLE_ELIMINATION'), raw), ['p6', 'p7', 'p8'])
  assert.deepEqual(resolveChaosLosers(card('CUT_LINE'), raw), ['p5', 'p6', 'p7', 'p8'])
  assert.deepEqual(resolveChaosLosers(duo(['p1', 'p8'], ['p3', 'p6'], ['p2', 'p4'], ['p5', 'p7']), raw), ['p5', 'p7'])
  assert.deepEqual(resolveChaosLosers(duo(['p1', 'p4'], ['p2', 'p3']), raw.slice(0, 4)), ['p1', 'p4'])
  assert.deepEqual(resolveChaosLosers(constructors(['p1', 'p4'], ['p2', 'p3']), raw.slice(0, 4)), ['p1', 'p2', 'p3', 'p4'])
  assert.equal(resolveChaosLosers(card('DUO'), raw), null, 'DuoMissingPairs')
  assert.equal(resolveChaosLosers(card('CONSTRUCTORS', { groups: [['p1']] }), raw), null, 'ConstructorsMissingTeams')
  assert.deepEqual(resolveChaosLosers(bounty('p4'), raw), ['p7', 'p8'])
  assert.deepEqual(resolveChaosLosers(bounty('p5'), raw), ['p5', 'p6', 'p7', 'p8'])
  assert.equal(resolveChaosLosers(bounty('zz'), raw), null, 'BountyMissingWanted')
  assert.equal(resolveChaosLosers(card('NORMAL'), ['p1']), null, 'InvalidRanking: one entry')
  assert.equal(resolveChaosLosers(card('REVERSE'), ['a', 'a']), null, 'InvalidRanking: a duplicate')
})

test('crossingsToSettle: a projection of the order as it stands, card by card', () => {
  // NORMAL, 8 ducks: the sixth duck home leaves the last two. With 3 home that is 3 crossings away.
  assert.equal(crossingsToSettle(card('NORMAL'), ids(8), 3), 3)
  assert.equal(crossingsToSettle(card('NORMAL'), ids(8), 5), 1)
  assert.equal(crossingsToSettle(card('NORMAL'), ids(8), 6), 0)
  // Whoever is sixth home: the duck behind getting there first settles it just the same.
  assert.equal(settlesWithRivalFirst(card('NORMAL'), ids(8), 5, 1), true)
  // REVERSE settles with the second duck home.
  assert.equal(crossingsToSettle(card('REVERSE'), ids(6), 0), 2)
  assert.equal(crossingsToSettle(card('REVERSE'), ids(6), 1), 1)
  assert.equal(settlesWithRivalFirst(card('REVERSE'), ids(6), 1, 1), true)
  assert.equal(crossingsToSettle(card('TRIPLE_ELIMINATION'), ids(8), 0), 5)
  assert.equal(crossingsToSettle(card('CUT_LINE'), ids(9), 0), 5)
  // It agrees with hindsight when the order holds to the end, for every card.
  const order = ids(8)
  const setups = [card('NORMAL'), card('REVERSE'), card('TRIPLE_ELIMINATION'), card('CUT_LINE'), bounty('p2'), bounty('p7'),
    duo(['p1', 'p8'], ['p2', 'p7'], ['p3', 'p6'], ['p4', 'p5']), constructors(['p1', 'p4', 'p6', 'p7'], ['p2', 'p3', 'p5', 'p8'])]
  for (const setup of setups) {
    const hindsight = decidingFinish(setup, order)!
    for (let finished = 0; finished <= hindsight.index + 1; finished += 1) {
      assert.equal(crossingsToSettle(setup, order, finished), hindsight.index + 1 - finished, `${setup.type} with ${finished} home`)
    }
  }
  // BOUNTY_HUNT: Wanted fourth of 8, three home. Wanted home next is safe for good, and the last two are still open.
  const wanted = bounty('p4')
  assert.equal(crossingsToSettle(wanted, order, 3), 3)
  // No rival behind the last duck; a card with missing groups resolves nothing.
  assert.equal(settlesWithRivalFirst(card('NORMAL'), ids(3), 2, 1), false)
  assert.equal(crossingsToSettle(card('DUO'), order, 0), null)
})
