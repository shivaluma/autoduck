import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  CAMERA, DANGER_ARM_PROGRESS, DANGER_HOLD_MS, DANGER_TURBULENT_HOLD_MS, DANGER_ZONE_NOTE, DANGER_ZONE_QUIET, DECIDING, DangerStabilizer, DangerTracker,
  DecidingMoment, EMPHASIS, PHOTO_FINISH_MS, ROLE_BUBBLE, ROLE_DUEL, ROLE_FOCUS, ROLE_LOSER, RaceDirector, SHOWDOWN, VERDICT_TITLE, cardRuleLine, dangerLine,
  decidingTimeScale, edgePlacement, etaSeconds, joinNames, shortName, showdownTitle, verdictNames, type DecidingInput, type EdgePlacement, type TrackerDuck,
} from '../components/racing/race-director'
import { CHAOS_CARD_TYPES, type ChaosSetup } from '../src/race/danger-zone'

const ids = (count: number) => Array.from({ length: count }, (_, index) => `p${index + 1}`)
const card = (type: ChaosSetup['type'], extra: Partial<ChaosSetup> = {}): ChaosSetup => ({ type, groups: [], targetPlayerId: null, ...extra })

/** Ducks in standings order with the given progress each (finished ducks first, as the engine ranks them). */
const field = (order: string[], progress: number[]): TrackerDuck[] => order.map((playerId, index) => ({ playerId, progress: progress[index]!, rank: index + 1 }))
/** An evenly spread field: the leader at `lead`, each next duck `step` behind. */
const spread = (order: string[], lead: number, step = 0.01) => field(order, order.map((_, index) => lead - index * step))
const losers = (tracker: DangerTracker) => tracker.ids.filter((_, index) => tracker.isLoser(index))
const pops = (tracker: DangerTracker) => {
  let count = 0
  for (let at = 0; at < tracker.stabilizer.changedCount; at += 1) count += tracker.stabilizer.popped[at]!
  return count
}

// ---------------------------------------------------------------------------------------------------------
// DangerStabilizer

test('stabilizer: a change shows only after it has held, and a flicker never shows', () => {
  const stabilizer = new DangerStabilizer(3)
  stabilizer.reset(Uint8Array.of(0, 0, 1))
  assert.equal(stabilizer.update(0, Uint8Array.of(0, 1, 0), 300), 0)
  assert.equal(stabilizer.update(200, Uint8Array.of(0, 1, 0), 300), 0)
  // Back to where it was before the hold ran out: nothing happened.
  assert.equal(stabilizer.update(250, Uint8Array.of(0, 0, 1), 300), 0)
  assert.equal(stabilizer.update(400, Uint8Array.of(0, 1, 0), 300), 0)
  assert.deepEqual([...stabilizer.stable], [0, 0, 1])
  assert.equal(stabilizer.update(700, Uint8Array.of(0, 1, 0), 300), 2)
  assert.deepEqual([...stabilizer.stable], [0, 1, 0])
  assert.deepEqual([...stabilizer.popped.slice(0, 2)], [1, 1])
})

test('stabilizer: a duck pops at most once per cooldown, and a reshuffle pops at most the burst limit', () => {
  const stabilizer = new DangerStabilizer(2, { popCooldownMs: 2000, burstLimit: 4, burstWindowMs: 1000 })
  stabilizer.reset(Uint8Array.of(0, 0))
  stabilizer.update(0, Uint8Array.of(1, 0), 0)
  assert.equal(stabilizer.popped[0], 1)
  stabilizer.update(500, Uint8Array.of(0, 0), 0)
  assert.equal(stabilizer.changedCount, 1)
  assert.equal(stabilizer.popped[0], 0, 'the state changed, without a second pop inside the cooldown')
  stabilizer.update(2500, Uint8Array.of(1, 0), 0)
  assert.equal(stabilizer.popped[0], 1)

  const big = new DangerStabilizer(10, { burstLimit: 3, burstWindowMs: 1000 })
  big.reset(new Uint8Array(10))
  assert.equal(big.update(0, new Uint8Array(10).fill(1), 0), 10)
  assert.equal(big.popped.reduce((sum, value) => sum + value, 0), 3)
  assert.deepEqual([...big.stable], new Array(10).fill(1), 'every change applies, with or without a pop')
})

test('stabilizer: reset adopts the set silently', () => {
  const stabilizer = new DangerStabilizer(2)
  stabilizer.reset(Uint8Array.of(1, 0))
  assert.deepEqual([...stabilizer.stable], [1, 0])
  assert.equal(stabilizer.changedCount, 0)
})

// ---------------------------------------------------------------------------------------------------------
// DangerTracker

test('tracker: nothing is marked off the line, then the zone arms without a pop', () => {
  const tracker = new DangerTracker(card('NORMAL'), ids(6))
  tracker.update(0, spread(ids(6), DANGER_ARM_PROGRESS / 2, 0.001))
  assert.equal(tracker.armed, false)
  assert.deepEqual(losers(tracker), [])
  assert.ok(tracker.role.every((role) => role === 0))
  assert.equal(tracker.line, null)

  tracker.update(100, spread(ids(6), 0.2))
  assert.equal(tracker.armed, true)
  assert.equal(tracker.shownChanged, true)
  assert.equal(pops(tracker), 0)
  assert.deepEqual(losers(tracker), ['p5', 'p6'])
  assert.deepEqual(tracker.line, { after: 4, side: 'below' })
  assert.equal(tracker.role[tracker.indexOf.get('p4')!]! & ROLE_BUBBLE, ROLE_BUBBLE)
  assert.equal(tracker.role[tracker.indexOf.get('p5')!]! & (ROLE_LOSER | ROLE_FOCUS), ROLE_LOSER | ROLE_FOCUS)
})

test('tracker: an overtake at the cut line shows after the hold, with one pop each way', () => {
  const tracker = new DangerTracker(card('NORMAL'), ids(6))
  tracker.update(0, spread(ids(6), 0.3))
  const swapped = spread(['p1', 'p2', 'p3', 'p5', 'p4', 'p6'], 0.31)
  tracker.update(1000, swapped)
  assert.equal(tracker.orderChanged, true)
  assert.deepEqual(losers(tracker), ['p5', 'p6'], 'still the old set inside the hold')
  tracker.update(1000 + DANGER_HOLD_MS - 1, swapped)
  assert.equal(tracker.shownChanged, false)
  tracker.update(1000 + DANGER_HOLD_MS, swapped)
  assert.equal(tracker.shownChanged, true)
  assert.deepEqual(losers(tracker), ['p4', 'p6'])
  assert.equal(pops(tracker), 2)
  assert.deepEqual([...tracker.rank], [1, 2, 3, 5, 4, 6])
})

test('tracker: ghosts are outside the standings', () => {
  const tracker = new DangerTracker(card('NORMAL'), ['a', 'b', 'c'])
  tracker.update(0, [
    { playerId: 'ghost-1', progress: 0.5, rank: 1 }, { playerId: 'a', progress: 0.4, rank: 2 }, { playerId: 'ghost-2', progress: 0.35, rank: 3 },
    { playerId: 'b', progress: 0.3, rank: 4 }, { playerId: 'c', progress: 0.2, rank: 5 },
  ])
  assert.equal(tracker.count, 3)
  assert.deepEqual([...tracker.rank], [1, 2, 3])
  assert.deepEqual(losers(tracker), ['b', 'c'])
})

test('tracker: snapshots that arrive unsorted are ranked by their rank field', () => {
  const tracker = new DangerTracker(card('NORMAL'), ids(4))
  tracker.update(0, [
    { playerId: 'p3', progress: 0.2, rank: 3 }, { playerId: 'p1', progress: 0.4, rank: 1 }, { playerId: 'p4', progress: 0.1, rank: 4 }, { playerId: 'p2', progress: 0.3, rank: 2 },
  ])
  assert.deepEqual([...tracker.order].map((index) => tracker.ids[index]), ['p1', 'p2', 'p3', 'p4'])
  assert.deepEqual(losers(tracker), ['p3', 'p4'])
})

test('tracker: a swap that is undone inside the hold (a UFO, then the pack sorting itself out) changes nothing', () => {
  const tracker = new DangerTracker(card('NORMAL'), ids(8))
  tracker.update(0, spread(ids(8), 0.5))
  // The leader and the last duck trade places in one tick.
  tracker.update(1000, spread(['p8', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p1'], 0.5), { holdMs: DANGER_TURBULENT_HOLD_MS })
  tracker.update(1500, spread(['p8', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p1'], 0.5), { holdMs: DANGER_TURBULENT_HOLD_MS })
  assert.deepEqual(losers(tracker), ['p7', 'p8'], 'a normal hold would have shown it by now')
  tracker.update(1900, spread(ids(8), 0.51), { holdMs: DANGER_TURBULENT_HOLD_MS })
  tracker.update(4000, spread(ids(8), 0.52), { holdMs: DANGER_TURBULENT_HOLD_MS })
  assert.deepEqual(losers(tracker), ['p7', 'p8'])
  assert.equal(tracker.shownChanged, false)
})

test('tracker: a rewind of the whole field pops at most the burst limit', () => {
  const tracker = new DangerTracker(card('CUT_LINE'), ids(12))
  tracker.update(0, spread(ids(12), 0.5))
  assert.equal(losers(tracker).length, 6)
  const reversed = spread([...ids(12)].reverse(), 0.5)
  tracker.update(1000, reversed)
  tracker.update(1000 + DANGER_HOLD_MS, reversed)
  assert.equal(tracker.stabilizer.changedCount, 12)
  assert.ok(pops(tracker) <= 4, `${pops(tracker)} pops`)
  assert.deepEqual(losers(tracker), ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'])
})

test('tracker: the result settles at the crossing that fixes it, once', () => {
  const tracker = new DangerTracker(card('NORMAL'), ids(5))
  const order = ids(5)
  tracker.update(0, field(order, [0.9, 0.89, 0.88, 0.87, 0.86]))
  assert.equal(tracker.settled, false)
  tracker.update(100, field(order, [1, 1, 0.98, 0.97, 0.96]))
  assert.equal(tracker.settled, false)
  assert.equal(tracker.nextToFinish(), 2)
  tracker.update(200, field(order, [1, 1, 1, 0.99, 0.98]))
  assert.equal(tracker.settled, true)
  assert.equal(tracker.justSettled, true)
  assert.deepEqual(losers(tracker), ['p4', 'p5'])
  tracker.update(300, field(order, [1, 1, 1, 1, 0.99]))
  assert.equal(tracker.justSettled, false)
})

test('tracker: a change in the settling frame shows at once, with no hold', () => {
  const tracker = new DangerTracker(card('NORMAL'), ids(4))
  tracker.update(0, field(ids(4), [0.99, 0.98, 0.97, 0.96]))
  assert.deepEqual(losers(tracker), ['p3', 'p4'])
  // p3 passes p2 on the line and finishes second: the losers are p2 and p4, and nothing can change any more.
  tracker.update(100, field(['p1', 'p3', 'p2', 'p4'], [1, 1, 0.995, 0.99]))
  assert.equal(tracker.settled, true)
  assert.deepEqual(losers(tracker), ['p2', 'p4'])
})

test('tracker: a seek adopts the state without pops or a verdict', () => {
  const tracker = new DangerTracker(card('NORMAL'), ids(4))
  tracker.update(0, spread(ids(4), 0.3))
  tracker.update(100, field(['p4', 'p3', 'p2', 'p1'], [1, 1, 1, 0.9]), { snap: true })
  assert.equal(tracker.settled, true)
  assert.equal(tracker.justSettled, false)
  assert.equal(tracker.stabilizer.changedCount, 0)
  assert.deepEqual(losers(tracker), ['p1', 'p2'])
  // Back to the start: nothing shown.
  tracker.update(200, spread(ids(4), 0.01, 0.001), { snap: true })
  assert.equal(tracker.settled, false)
  assert.deepEqual(losers(tracker), [])
})

test('tracker: an unknown card shows nothing', () => {
  const tracker = new DangerTracker(null, ids(4))
  tracker.update(0, spread(ids(4), 0.5))
  tracker.update(1000, spread([...ids(4)].reverse(), 0.95))
  assert.equal(tracker.zone, null)
  assert.equal(tracker.armed, false)
  assert.equal(tracker.settled, false)
  assert.equal(tracker.showdown, false)
  assert.deepEqual(losers(tracker), [])
  assert.ok(tracker.role.every((role) => role === 0))
})

test('tracker: a DUO pair is marked together, and its rival pair is the bubble', () => {
  const setup = card('DUO', { groups: [['p1', 'p2'], ['p3', 'p4'], ['p5', 'p6']] })
  const tracker = new DangerTracker(setup, ids(6))
  tracker.update(0, spread(['p1', 'p3', 'p5', 'p2', 'p4', 'p6'], 0.4))
  assert.deepEqual(losers(tracker), ['p5', 'p6'])
  assert.equal(tracker.line, null, 'the pair is not one block of the standings: no cut line')
  assert.ok(tracker.zone!.bubble.length > 0)
  for (const entry of tracker.zone!.bubble) assert.ok(['p3', 'p4'].includes(entry.playerId), entry.playerId)
})

test('showdown: starts late and close, holds through a wobble, ends when the result settles', () => {
  const tracker = new DangerTracker(card('NORMAL'), ids(5))
  const at = (lead: number, gap: number) => field(ids(5), [lead + 0.05, lead + 0.04, lead, lead - gap, lead - gap - 0.05])
  tracker.update(0, at(0.5, 0.01))
  tracker.update(1000, at(0.5, 0.01))
  assert.equal(tracker.showdown, false, 'close, but too early in the race')

  tracker.update(2000, at(SHOWDOWN.fromProgress, 0.01))
  assert.equal(tracker.showdown, false, 'has to hold first')
  tracker.update(2000 + SHOWDOWN.enterAfterMs, at(SHOWDOWN.fromProgress, 0.01))
  assert.equal(tracker.showdown, true)
  assert.equal(tracker.showdownChanged, true)
  assert.deepEqual(tracker.contenders.map((index) => tracker.ids[index]), ['p3', 'p4'])
  assert.equal(tracker.closestDuel!.aheadId, 'p3')

  // The gap opens past the keep gap for a moment: the showdown stays.
  tracker.update(3000, at(0.88, SHOWDOWN.keepGap + 0.01))
  tracker.update(3000 + SHOWDOWN.exitAfterMs - 1, at(0.88, SHOWDOWN.keepGap + 0.01))
  assert.equal(tracker.showdown, true)
  assert.deepEqual(tracker.contenders.map((index) => tracker.ids[index]), ['p3', 'p4'], 'the plate keeps its names')
  tracker.update(3000 + SHOWDOWN.exitAfterMs, at(0.88, SHOWDOWN.keepGap + 0.01))
  assert.equal(tracker.showdown, false)

  tracker.update(6000, at(0.9, 0.005))
  tracker.update(6000 + SHOWDOWN.enterAfterMs, at(0.9, 0.005))
  assert.equal(tracker.showdown, true)
  tracker.update(7000, field(ids(5), [1, 1, 1, 0.999, 0.95]))
  assert.equal(tracker.settled, true)
  assert.equal(tracker.showdown, false)
  assert.deepEqual(tracker.contenders, [])
})

test('showdown: the plate changes its names only after the new set has held', () => {
  const tracker = new DangerTracker(card('NORMAL'), ids(5))
  const close = field(ids(5), [0.95, 0.94, 0.9, 0.895, 0.8])
  tracker.update(0, close)
  tracker.update(SHOWDOWN.enterAfterMs, close)
  assert.deepEqual(tracker.contenders, [2, 3])
  // p5 passes p4: the duel at the cut line is now p3 against p5.
  const passed = field(['p1', 'p2', 'p3', 'p5', 'p4'], [0.96, 0.95, 0.91, 0.905, 0.9])
  tracker.update(1000, passed)
  assert.deepEqual(tracker.contenders, [2, 3])
  tracker.update(1000 + SHOWDOWN.contendersHoldMs - 1, passed)
  assert.deepEqual(tracker.contenders, [2, 3])
  assert.equal(tracker.showdownChanged, false)
  tracker.update(1000 + SHOWDOWN.contendersHoldMs, passed)
  assert.deepEqual(tracker.contenders, [2, 4])
  assert.equal(tracker.showdownChanged, true)
})

// ---------------------------------------------------------------------------------------------------------
// The final stretch and the deciding crossing: judged from the present, never from a result

test('tracker: the zone is quiet until the final stretch, and a rewind has to go well back to quieten it again', () => {
  const tracker = new DangerTracker(card('NORMAL'), ids(6))
  tracker.update(0, spread(ids(6), 0.5))
  assert.equal(tracker.armed, true)
  assert.equal(tracker.emphasis, false, 'half-way round the order says little: a line, no names')
  tracker.update(100, spread(ids(6), EMPHASIS.from - 0.01))
  assert.equal(tracker.emphasis, false)
  tracker.update(200, spread(ids(6), EMPHASIS.from))
  assert.equal(tracker.emphasis, true)
  assert.equal(tracker.emphasisChanged, true)
  // A rollback takes the leader a little way back: still the final stretch.
  tracker.update(300, spread(ids(6), EMPHASIS.release + 0.01))
  assert.equal(tracker.emphasis, true)
  assert.equal(tracker.emphasisChanged, false)
  tracker.update(400, spread(ids(6), EMPHASIS.release - 0.01))
  assert.equal(tracker.emphasis, false)
  // A seek lands on whatever that moment is.
  tracker.update(500, spread(ids(6), EMPHASIS.release + 0.01), { snap: true })
  assert.equal(tracker.emphasis, false)
  assert.ok(EMPHASIS.from >= 0.7 && SHOWDOWN.fromProgress > EMPHASIS.from && CAMERA.focusFrom >= EMPHASIS.from)
})

test('tracker: the deciding duck is projected from the order as it stands, and only near the line', () => {
  const tracker = new DangerTracker(card('NORMAL'), ids(6))
  const id = (index: number) => (index >= 0 ? tracker.ids[index] : null)
  // NORMAL, 6 ducks: the fourth home leaves the last two. Nobody is near the line yet: not examined.
  tracker.update(0, field(ids(6), [0.8, 0.79, 0.78, 0.77, 0.76, 0.75]))
  assert.equal(tracker.decider, -1)
  // The front racer nears the line: the duck now fourth is the one whose crossing would settle it, the fifth its rival.
  tracker.update(100, field(ids(6), [DECIDING.watchFrom, 0.89, 0.88, 0.87, 0.86, 0.85]))
  assert.deepEqual([id(tracker.decider), id(tracker.rival), tracker.rivalAlsoSettles], ['p4', 'p5', true])
  // An overtake at the cut line changes the projection at once: nothing was ever known about the result.
  tracker.update(200, field(['p1', 'p2', 'p3', 'p5', 'p4', 'p6'], [0.93, 0.92, 0.91, 0.9, 0.89, 0.88]))
  assert.deepEqual([id(tracker.decider), id(tracker.rival)], ['p5', 'p4'])
  // Ducks coming home move the count, not the duck.
  tracker.update(300, field(['p1', 'p2', 'p3', 'p5', 'p4', 'p6'], [1, 1, 0.99, 0.98, 0.97, 0.96]))
  assert.deepEqual([id(tracker.decider), id(tracker.rival)], ['p5', 'p4'])
  // Settled: nobody left to decide anything.
  tracker.update(400, field(['p1', 'p2', 'p3', 'p5', 'p4', 'p6'], [1, 1, 1, 1, 0.99, 0.98]))
  assert.equal(tracker.settled, true)
  assert.equal(tracker.decider, -1)
  // REVERSE: the second duck home settles it, so the moment is found before anyone has finished.
  const reverse = new DangerTracker(card('REVERSE'), ids(5))
  reverse.update(0, field(ids(5), [0.97, 0.96, 0.95, 0.94, 0.93]))
  assert.deepEqual([reverse.ids[reverse.decider], reverse.ids[reverse.rival], reverse.rivalAlsoSettles], ['p2', 'p3', true])
  // An unknown card has nothing to settle.
  const none = new DangerTracker(null, ids(5))
  none.update(0, field(ids(5), [1, 1, 0.99, 0.98, 0.97]))
  assert.equal(none.decider, -1)
})

test('tracker: a rollback or a swap cannot leave emphasis, the showdown or the deciding duck latched', () => {
  const tracker = new DangerTracker(card('NORMAL'), ids(6))
  // Deep in the final stretch: a showdown at the cut line, and the fourth duck's crossing would settle it.
  const late = [0.97, 0.96, 0.95, 0.935, 0.93, 0.9]
  tracker.update(0, field(ids(6), late))
  tracker.update(SHOWDOWN.enterAfterMs, field(ids(6), late))
  assert.deepEqual([tracker.emphasis, tracker.showdown, tracker.ids[tracker.decider]], [true, true, 'p4'])

  // ROLLBACK: every duck goes backwards, tick after tick, to well before the final stretch. Gaps stay as they were.
  let now = SHOWDOWN.enterAfterMs
  let back = 0
  for (let tick = 1; tick <= 60; tick += 1) {
    now += 1000 / 60
    back = tick * 0.005
    tracker.update(now, field(ids(6), late.map((progress) => progress - back)), { holdMs: DANGER_TURBULENT_HOLD_MS })
  }
  assert.ok(late[0]! - back < EMPHASIS.release)
  assert.equal(tracker.emphasis, false, 'out of the final stretch: the zone is a quiet line again')
  assert.equal(tracker.decider, -1, 'nobody is about to settle anything')
  assert.equal(tracker.rival, -1)
  // The duel is as close as it was, but it is no longer a finish: the showdown runs out.
  tracker.update(now + SHOWDOWN.exitAfterMs + 20, field(ids(6), late.map((progress) => progress - back)))
  assert.equal(tracker.showdown, false)
  assert.deepEqual(tracker.contenders, [])
  assert.equal(tracker.settled, false)
  assert.equal(pops(tracker), 0, 'and the order never changed: not one pop')

  // A UFO swap across the cut line near the finish: the deciding duck follows the order at once, both ways.
  const swap = new DangerTracker(card('NORMAL'), ids(6))
  swap.update(0, field(ids(6), late))
  swap.update(16, field(['p1', 'p2', 'p3', 'p6', 'p5', 'p4'], [0.97, 0.96, 0.95, 0.935, 0.93, 0.9]))
  assert.deepEqual([swap.ids[swap.decider], swap.ids[swap.rival]], ['p6', 'p5'])
  swap.update(32, field(ids(6), late))
  assert.deepEqual([swap.ids[swap.decider], swap.ids[swap.rival]], ['p4', 'p5'])
  assert.deepEqual(losers(swap), ['p5', 'p6'], 'undone inside the hold: the shown set never moved')
})

test('deciding moment: a rollback (no pace, then turbulence) ends the slow motion and does not use up the next one', () => {
  const moment = new DecidingMoment()
  // Slowed to the cap once, on a duck stuck near the line.
  let now = 0
  for (; now <= DECIDING.maxSlowMs + 200; now += 50) moment.update(now, momentInput({ eta: 0.2, rivalEta: 0.25 }))
  assert.equal(moment.scale, 1)
  // The field goes backwards: the pace estimate is negative, so there is no ETA; the view also closes the input.
  moment.update(now, momentInput({ eta: null, rivalEta: null }))
  assert.deepEqual([moment.spot, moment.scale], [false, 1])
  moment.update(now + 16, momentInput({ open: false, eta: null, rivalEta: null }))
  // The same ducks come back to the line: this is a new moment, with its own slow motion.
  moment.update(now + 5000, momentInput({ eta: 0.2, rivalEta: 0.25 }))
  assert.equal(moment.spot, true)
  assert.ok(moment.scale < 1, `scale ${moment.scale}`)
  // And a reset (a seek) leaves nothing behind at all.
  moment.reset()
  assert.deepEqual([moment.spot, moment.scale, moment.photo], [false, 1, false])
})

const momentInput = (overrides: Partial<DecidingInput> = {}): DecidingInput => ({ open: true, settles: true, rivalAlsoSettles: true, eta: 1, rivalEta: 1.05, ...overrides })

test('time scale: 1 before the lead, eased down to the profile, never stops', () => {
  for (const photo of [true, false]) {
    const profile = photo ? DECIDING.photo : DECIDING.clear
    assert.equal(decidingTimeScale(profile.leadSeconds, photo), 1)
    assert.equal(decidingTimeScale(5, photo), 1)
    assert.equal(decidingTimeScale(0, photo), profile.scale)
    assert.equal(decidingTimeScale(-1, photo), profile.scale)
    assert.equal(decidingTimeScale(Number.NaN, photo), 1)
    let previous = 1
    for (let eta = profile.leadSeconds; eta >= 0; eta -= 0.01) {
      const scale = decidingTimeScale(eta, photo)
      assert.ok(scale >= profile.scale && scale <= previous + 1e-9, `scale ${scale} at ${eta}`)
      previous = scale
    }
  }
  assert.ok(DECIDING.photo.scale >= 0.25 && DECIDING.clear.scale > DECIDING.photo.scale)
})

test('eta: from what is left and the pace now, or unknown', () => {
  assert.equal(etaSeconds(0.01, 0.02), 0.5)
  assert.equal(etaSeconds(0, 0.02), 0)
  assert.equal(etaSeconds(0.01, 0), null)
  assert.equal(etaSeconds(0.01, -0.02), null, 'a duck going backwards (a rollback) is not arriving')
  assert.equal(etaSeconds(0.01, Number.NaN), null)
})

test('deciding moment: camera first, slow motion only inside the lead, full speed the frame the result settles', () => {
  const moment = new DecidingMoment()
  moment.update(0, momentInput({ eta: 3, rivalEta: 3.05 }))
  assert.deepEqual([moment.spot, moment.scale], [false, 1])
  moment.update(100, momentInput({ eta: DECIDING.cameraLeadSeconds, rivalEta: DECIDING.cameraLeadSeconds + 0.05 }))
  assert.equal(moment.spot, true)
  assert.equal(moment.photo, true)
  assert.equal(moment.scale, 1, 'the camera goes first; the pace has not changed')
  // Into the lead: slower every frame, never faster again while the moment lasts.
  let previous = 1
  let now = 200
  for (let eta = DECIDING.photo.leadSeconds; eta > 0; eta -= 0.02) {
    // A noisy pace estimate: the picture must not pump.
    const noisy = eta + (Math.round(eta * 100) % 2 === 0 ? 0.03 : -0.03)
    moment.update(now, momentInput({ eta: Math.max(0, noisy), rivalEta: Math.max(0, noisy) + 0.05 }))
    assert.ok(moment.scale <= previous + 1e-9, `scale ${moment.scale} after ${previous}`)
    assert.ok(moment.scale >= DECIDING.photo.scale)
    previous = moment.scale
    now += 50
  }
  assert.ok(previous < 0.5, `slow at the line: ${previous}`)
  // The crossing happened: the tracker says settled, the input is no longer open.
  moment.update(now, momentInput({ open: false, eta: 0.1, rivalEta: 0.15 }))
  assert.deepEqual([moment.spot, moment.scale, moment.photo], [false, 1, false])
})

test('deciding moment: a clear finish slows less and later than a photo finish', () => {
  const clear = new DecidingMoment()
  clear.update(0, momentInput({ eta: 0.5, rivalEta: 2 }))
  assert.deepEqual([clear.spot, clear.photo, clear.scale], [true, false, 1], 'inside the photo lead, but it is not a photo finish')
  clear.update(16, momentInput({ eta: 0.05, rivalEta: 1.5 }))
  assert.ok(clear.scale >= DECIDING.clear.scale && clear.scale < 1)
  const photo = new DecidingMoment()
  photo.update(0, momentInput({ eta: 0.5, rivalEta: 0.5 + PHOTO_FINISH_MS / 1000 - 0.01 }))
  assert.ok(photo.scale < 1)
})

test('deciding moment: nothing happens for a crossing that would not settle the result', () => {
  const moment = new DecidingMoment()
  // No crossing in sight settles anything.
  moment.update(0, momentInput({ settles: false, eta: 0.1, rivalEta: 0.12 }))
  assert.deepEqual([moment.spot, moment.scale], [false, 1])
  // One would, but the duck right behind is close and ITS crossing would not: who gets there first is not known.
  moment.update(16, momentInput({ rivalAlsoSettles: false, eta: 0.1, rivalEta: 0.2 }))
  assert.deepEqual([moment.spot, moment.scale], [false, 1])
  // The rival is too far back to get there first.
  moment.update(32, momentInput({ rivalAlsoSettles: false, eta: 0.1, rivalEta: 0.1 + DECIDING.sureGapSeconds + 0.1 }))
  assert.equal(moment.spot, true)
  assert.ok(moment.scale < 1)
  // No pace (a seek, a stalled duck), a river event, a settled race, a card nobody knows: nothing.
  for (const input of [momentInput({ eta: null }), momentInput({ open: false })]) {
    const idle = new DecidingMoment()
    idle.update(0, input)
    assert.deepEqual([idle.spot, idle.scale], [false, 1])
  }
})

test('deciding moment: a duck held on the line cannot stall the race, and one knocked back ends the slow motion', () => {
  const held = new DecidingMoment()
  let now = 0
  // Stuck 0.2 s from the line (stunned, pushed): the slow motion gives up after the cap, for good.
  for (; now <= DECIDING.maxSlowMs + 200; now += 50) held.update(now, momentInput({ eta: 0.2, rivalEta: 0.25 }))
  assert.equal(held.scale, 1)
  held.update(now, momentInput({ eta: 0.1, rivalEta: 0.15 }))
  assert.equal(held.scale, 1, 'no second slow motion for the same undecided result')
  assert.equal(held.spot, true, 'the camera stays on them')

  const knocked = new DecidingMoment()
  knocked.update(0, momentInput({ eta: 0.3, rivalEta: 0.33 }))
  assert.ok(knocked.scale < 1)
  knocked.update(50, momentInput({ eta: DECIDING.photo.leadSeconds * 2 + 0.1, rivalEta: 3 }))
  assert.equal(knocked.scale, 1)
})

test('deciding moment: total slow-motion cost on a normal approach is about a second at most', () => {
  for (const photo of [true, false]) {
    // A duck approaching at a steady pace: integrate wall time over the last second of race time.
    const moment = new DecidingMoment()
    let wall = 0
    let raceLeft = 1
    const step = 1 / 60
    while (raceLeft > 0) {
      moment.update(wall * 1000, momentInput({ eta: raceLeft, rivalEta: raceLeft + (photo ? 0.05 : 1) }))
      wall += step
      raceLeft -= step * moment.scale
    }
    const cost = (wall - 1) * 1000
    assert.ok(cost > 100 && cost < 1300, `${photo ? 'photo' : 'clear'}: ${cost} ms`)
  }
})

// ---------------------------------------------------------------------------------------------------------
// RaceDirector

function director(count = 8, options: { reducedMotion?: boolean } = {}) {
  const camera = new RaceDirector({ count, viewWidth: 1280, viewHeight: 640, safeRight: 294, ...options })
  for (let index = 0; index < count; index += 1) {
    camera.x[index] = 1000 - index * 40
    camera.y[index] = (index % 4) * 30 - 45
    camera.progress[index] = 0.3 - index * 0.01
  }
  return camera
}
const settle = (camera: RaceDirector, from: number, ms = 6000) => {
  for (let now = from; now <= from + ms; now += 16) camera.update(now, 16)
  return from + ms
}

test('director: the first frame is on the pack, finite and inside the zoom bounds', () => {
  const camera = director()
  camera.update(0, 16)
  assert.equal(camera.shot, 'pack')
  assert.ok(Number.isFinite(camera.camX) && Number.isFinite(camera.camY) && Number.isFinite(camera.camZoom))
  assert.ok(camera.camX > 720 && camera.camX < 1000, `x ${camera.camX}`)
  assert.ok(camera.camZoom >= CAMERA.zoomMin && camera.camZoom <= CAMERA.packZoomMax)
})

test('director: a field strung out along the river is framed at the widest zoom, never wider', () => {
  const camera = director()
  for (let index = 0; index < 8; index += 1) camera.x[index] = 3000 - index * 400
  camera.update(0, 16)
  assert.equal(camera.camZoom, CAMERA.zoomMin)
})

test('director: with a card, the frame moves from the pack to the cut line as the race goes on', () => {
  const camera = director()
  camera.hasZone = true
  camera.role[6] = ROLE_FOCUS
  camera.role[7] = ROLE_FOCUS
  for (let index = 0; index < 8; index += 1) camera.progress[index] = 0.08 - index * 0.005
  camera.update(0, 16)
  const early = camera.camX
  assert.equal(camera.shot, 'pack')
  assert.equal(camera.focusAmount, 0)
  // Half-way round the order is close to noise: the camera does not pick a fight to follow yet.
  for (let index = 0; index < 8; index += 1) camera.progress[index] = 0.6 - index * 0.01
  const mid = settle(camera, 16)
  assert.equal(camera.shot, 'pack')
  assert.equal(camera.focusAmount, 0)
  assert.ok(Math.abs(camera.camX - early) < 1)
  for (let index = 0; index < 8; index += 1) camera.progress[index] = 0.86 - index * 0.01
  settle(camera, mid)
  assert.equal(camera.shot, 'cutline')
  assert.ok(camera.camX < early - 40, `moved back towards the last ducks: ${early} -> ${camera.camX}`)
  assert.ok(camera.camZoom > CAMERA.packZoomMax && camera.camZoom <= CAMERA.zoomMax)
  assert.ok(camera.focusAmount > 0.8 && camera.focusAmount <= CAMERA.focusShare)
})

test('director: ducks that are home are out of the picture', () => {
  const camera = director()
  for (let index = 0; index < 6; index += 1) {
    camera.progress[index] = 1
    camera.x[index] = 4200
  }
  camera.x[6] = 3900
  camera.x[7] = 3860
  camera.progress[6] = 0.93
  camera.progress[7] = 0.92
  camera.update(0, 16)
  assert.ok(Math.abs(camera.camX - 3880) < 30, `x ${camera.camX}`)
  // Everyone home: the frame goes back to the whole field instead of nowhere.
  camera.progress[6] = 1
  camera.progress[7] = 1
  camera.update(16, 16, true)
  assert.ok(camera.camX > 3900)
})

test('director: a straggler half a river behind is left out of the frame instead of shrinking it', () => {
  const camera = director()
  camera.x[7] = -1800
  camera.update(0, 16)
  assert.equal(camera.camZoom, CAMERA.packZoomMax, 'the pack shot is still the pack')
  assert.ok(camera.camX > 800, `x ${camera.camX}`)

  // The same duck is losing: the cut-line frame stays on the duel and the ducks near it.
  camera.hasZone = true
  camera.showdown = true
  camera.role[5] = ROLE_FOCUS | ROLE_DUEL
  camera.role[6] = ROLE_FOCUS | ROLE_DUEL
  camera.role[7] = ROLE_FOCUS
  for (let index = 0; index < 8; index += 1) camera.progress[index] = 0.9
  settle(camera, 16)
  assert.ok(camera.camZoom > 1.1, `zoom ${camera.camZoom}`)
  assert.ok(Math.abs(camera.camX - (camera.x[5]! + camera.x[6]!) / 2) < 20, `x ${camera.camX}`)
})

test('director: a frame a little too big for the view keeps the duel in it; a far bigger one centres on the duel', () => {
  const camera = director()
  camera.hasZone = true
  camera.showdown = true
  for (let index = 0; index < 8; index += 1) camera.progress[index] = 0.9
  camera.role[0] = ROLE_FOCUS | ROLE_DUEL
  camera.role[1] = ROLE_FOCUS | ROLE_DUEL
  camera.role[7] = ROLE_FOCUS
  camera.x[0] = 2000
  camera.x[1] = 1960
  camera.x[7] = 2000 - 900
  settle(camera, 0)
  const duel = 1980
  const halfView = (1280 - 294) / camera.camZoom / 2
  assert.ok(Math.abs(camera.camX - duel) < halfView - 100, 'the duel is well inside the view')
  assert.ok(camera.camX < duel - 50, 'and the frame still leans towards the third duck')
})

test('director: in the last seconds the finish line comes into the frame with the ducks racing for it', () => {
  const camera = director()
  camera.finishX = 4000
  camera.finishY = 0
  camera.hasZone = true
  camera.role[6] = ROLE_FOCUS | ROLE_DUEL
  camera.role[7] = ROLE_FOCUS | ROLE_DUEL
  const place = (lead: number) => {
    for (let index = 0; index < 8; index += 1) {
      camera.progress[index] = lead - index * 0.004
      camera.x[index] = 4000 * camera.progress[index]!
    }
  }
  place(CAMERA.finishFrom - 0.02)
  let now = settle(camera, 0)
  assert.equal(camera.finishAmount, 0)
  const halfView = () => (1280 - 294) / camera.camZoom / 2
  assert.ok(camera.camX + halfView() < 4000, 'not yet in the picture')
  place(0.97)
  now = settle(camera, now)
  assert.ok(camera.finishAmount > 0.99)
  assert.ok(camera.camX + halfView() > 4000 + 40, `the line is inside the frame: ${camera.camX} + ${halfView()}`)
  assert.ok(camera.camX - halfView() < camera.x[7]! - 40, 'and so are the ducks at the cut line')
  // A river event in the last seconds does not take the finish away...
  camera.riverActive = true
  now = settle(camera, now)
  assert.ok(camera.finishAmount > 0.99)
  assert.notEqual(camera.shot, 'river')
  assert.ok(camera.camZoom > CAMERA.riverZoomMax)
  // ...while one earlier in the final stretch still pulls back to the whole pack.
  place(CAMERA.finishFrom - 0.02)
  settle(camera, now)
  assert.equal(camera.shot, 'river')
  assert.ok(camera.finishAmount < 0.01)
  assert.ok(camera.camZoom <= CAMERA.riverZoomMax + 0.01)
})

test('director: the warning of a river event leans the wide shot towards the ducks it marks, then lets go', () => {
  const camera = director()
  for (let index = 0; index < 8; index += 1) camera.x[index] = 2000 - index * 180
  camera.riverActive = true
  let now = settle(camera, 0)
  const wideX = camera.camX
  const wideZoom = camera.camZoom
  camera.mark(now + 2500, 7)
  camera.mark(now + 2500, 6)
  camera.mark(now + 2500, 99)
  for (let at = now; at < now + 2400; at += 16) camera.update(at, 16)
  assert.equal(camera.shot, 'river')
  assert.ok(camera.camX < wideX - 150, `leans back towards the marked ducks: ${wideX} -> ${camera.camX}`)
  assert.ok(camera.camZoom >= wideZoom && camera.camZoom <= CAMERA.packZoomMax)
  now += 2600
  now = settle(camera, now)
  assert.ok(Math.abs(camera.camX - wideX) < 2, 'back on the pack once the warning is over')
  // The event ending drops the marks at once.
  camera.mark(now + 5000, 7)
  camera.riverActive = false
  settle(camera, now)
  assert.ok(Math.abs(camera.camX - wideX) < 2)
})

test('director: a rollback (every duck going backwards for a second) is followed without a whip or an overshoot', () => {
  const camera = director()
  camera.hasZone = true
  camera.role[6] = ROLE_FOCUS | ROLE_DUEL
  camera.role[7] = ROLE_FOCUS | ROLE_DUEL
  for (let index = 0; index < 8; index += 1) camera.progress[index] = 0.8 - index * 0.01
  let now = settle(camera, 0)
  camera.riverActive = true
  now = settle(camera, now)
  const before = camera.camX
  // 60 ticks: the whole field goes back 8 px a tick (three times its forward pace).
  let largest = 0
  let lowest = before
  for (let tick = 0; tick < 60; tick += 1) {
    for (let index = 0; index < 8; index += 1) {
      camera.x[index] = camera.x[index]! - 8
      camera.progress[index] = camera.progress[index]! - 0.002
    }
    const last = camera.camX
    const zoom = camera.camZoom
    camera.update(now, 16.7)
    now += 16.7
    largest = Math.max(largest, Math.abs(camera.camX - last))
    lowest = Math.min(lowest, camera.camX)
    assert.ok(Math.abs(camera.camZoom - zoom) < 0.01, 'the zoom does not jump')
  }
  assert.ok(largest <= 8, `never faster than the ducks themselves: ${largest} px a frame`)
  assert.ok(lowest >= before - 480, 'never past where the pack went')
  settle(camera, now)
  assert.ok(Math.abs(camera.camX - (before - 480)) < 2, 'and it ends on the pack')
})

test('director: a seek drops the event shot, its cooldown, the spotlight and the marks picked at the old position', () => {
  const camera = director()
  camera.hasZone = true
  for (let index = 0; index < 8; index += 1) camera.x[index] = 2000 - index * 60
  let now = settle(camera, 0)
  const packX = camera.camX
  const packZoom = camera.camZoom
  // Everything a moment of the race can leave behind: a shot of the last duck, a spotlight on two others, marks.
  assert.equal(camera.requestEvent(now, 7, 2000, 2), true)
  camera.spotlight(now + 5000, 0, 1)
  camera.riverActive = true
  camera.mark(now + 5000, 6)
  camera.riverActive = false
  camera.update(now, 16)
  assert.equal(camera.shot, 'decider')

  // The seek: reset, then the destination frame is applied with a snap. The old deadlines are still in the future.
  camera.resetTransient()
  camera.update(now + 16, 16, true)
  assert.equal(camera.shot, 'pack')
  assert.equal(camera.eventTarget(now + 16), -1)
  assert.ok(Math.abs(camera.camX - packX) < 1 && Math.abs(camera.camZoom - packZoom) < 1e-6, `back on the pack: ${camera.camX} / ${camera.camZoom}`)
  // No cooldown is carried over either: the destination can have its own shot at once.
  assert.equal(camera.requestEvent(now + 32, 3, 900), true)
  // And the marks are gone: a river event at the destination leans nowhere.
  camera.resetTransient()
  camera.riverActive = true
  now = settle(camera, now + 48)
  const riverX = camera.camX
  camera.riverActive = false
  now = settle(camera, now)
  camera.riverActive = true
  camera.mark(now + 60000, 7)
  camera.resetTransient()
  settle(camera, now)
  assert.ok(Math.abs(camera.camX - riverX) < 1, 'no lean towards a mark that was reset')
})

test('director: the commitment to the cut line ramps over the final stretch, also on the frame a seek lands on', () => {
  const at = (lead: number, seek: boolean) => {
    const camera = director()
    camera.hasZone = true
    camera.role[6] = ROLE_FOCUS
    camera.role[7] = ROLE_FOCUS
    for (let index = 0; index < 8; index += 1) camera.progress[index] = lead - index * 0.01
    if (seek) {
      // A seek from a moment with a shot and a spotlight running.
      camera.update(0, 16)
      camera.requestEvent(16, 0, 2000, 2)
      camera.spotlight(9000, 0, 1)
      camera.resetTransient()
      camera.update(32, 16, true)
    } else {
      settle(camera, 0)
    }
    return camera
  }
  for (const seek of [false, true]) {
    assert.equal(at(CAMERA.focusFrom - 0.01, seek).focusAmount, 0, 'the pack until the final stretch')
    const half = at((CAMERA.focusFrom + CAMERA.focusFull) / 2, seek)
    assert.ok(half.focusAmount > 0.3 * CAMERA.focusShare && half.focusAmount < 0.7 * CAMERA.focusShare, `half-way up the ramp: ${half.focusAmount}`)
    assert.notEqual(half.shot, 'decider')
    const full = at(CAMERA.focusFull + 0.01, seek)
    assert.ok(Math.abs(full.focusAmount - CAMERA.focusShare) < 0.01, `committed by the end of it: ${full.focusAmount}`)
    assert.equal(full.shot, 'cutline')
  }
  assert.equal(CAMERA.focusFrom, EMPHASIS.from)
})

test('director: the camera never cuts, even when two ducks trade places across the field', () => {
  const camera = director()
  camera.hasZone = true
  camera.role[7] = ROLE_FOCUS
  for (let index = 0; index < 8; index += 1) camera.progress[index] = 0.6
  let now = settle(camera, 0)
  // A UFO swap: the focus duck is suddenly at the front, 1200 px away.
  camera.x[7] = 2200
  let largest = 0
  for (let frame = 0; frame < 120; frame += 1) {
    const before = camera.camX
    const zoomBefore = camera.camZoom
    now += 16
    camera.update(now, 16)
    largest = Math.max(largest, Math.abs(camera.camX - before))
    assert.ok(Math.abs(camera.camZoom - zoomBefore) < 0.03, 'zoom moves a little per frame')
  }
  assert.ok(largest < 60, `largest step ${largest} px`)
  assert.ok(camera.camZoom >= CAMERA.zoomMin && camera.camZoom <= CAMERA.zoomMax)
})

test('director: a river event pulls back wide and takes no event shots', () => {
  const camera = director()
  let now = settle(camera, 0, 2000)
  const before = camera.camZoom
  camera.riverActive = true
  assert.equal(camera.requestEvent(now, 2, 800), false)
  now = settle(camera, now, 4000)
  assert.equal(camera.shot, 'river')
  assert.ok(camera.camZoom <= CAMERA.riverZoomMax + 0.005 && camera.camZoom < before, `zoom ${camera.camZoom}`)
  assert.ok(camera.camZoom >= CAMERA.riverZoomMin)
  camera.riverActive = false
  settle(camera, now, 4000)
  assert.equal(camera.shot, 'pack')
  assert.ok(Math.abs(camera.camZoom - before) < 0.01)
})

test('director: an event shot runs its minimum, is not replaced by an equal one, and is followed by a cooldown', () => {
  const camera = director()
  camera.update(0, 16)
  assert.equal(camera.requestEvent(1000, 2, 300), true)
  assert.equal(camera.eventTarget(1000 + CAMERA.eventMinMs - 1), 2, 'a 300 ms request still runs the minimum')
  assert.equal(camera.requestEvent(1100, 5, 600), false, 'same priority: no ping-pong')
  assert.equal(camera.requestEvent(1100, 5, 600, 2), false, 'even a bigger one waits for the shot to establish')
  assert.equal(camera.requestEvent(1000 + CAMERA.eventReplaceAfterMs, 5, 600, 2), true)
  assert.equal(camera.eventTarget(1000 + CAMERA.eventReplaceAfterMs), 5)
  // Asking again for the duck on screen extends the shot, up to the maximum.
  const startedAt = 1000 + CAMERA.eventReplaceAfterMs
  assert.equal(camera.requestEvent(startedAt + 500, 5, 60_000), true)
  assert.equal(camera.eventTarget(startedAt + CAMERA.eventMaxMs - 1), 5)
  assert.equal(camera.eventTarget(startedAt + CAMERA.eventMaxMs), -1)

  const ended = startedAt + CAMERA.eventMaxMs
  camera.update(ended, 16)
  assert.equal(camera.requestEvent(ended + CAMERA.eventCooldownMs - 1, 1, 600), false, 'cooldown')
  assert.equal(camera.requestEvent(ended + CAMERA.eventCooldownMs, 1, 600), true)
})

test('director: an event shot moves the frame towards the duck and comes back', () => {
  const camera = director()
  let now = settle(camera, 0, 2000)
  const home = camera.camX
  camera.x[0] = 1500
  now = settle(camera, now)
  const wide = camera.camX
  assert.equal(camera.requestEvent(now, 0, 900), true)
  for (let step = 0; step < 40; step += 1) camera.update(now += 16, 16)
  assert.equal(camera.shot, 'event')
  assert.ok(camera.camX > wide + 50, `${wide} -> ${camera.camX}`)
  now = settle(camera, now, 5000)
  assert.equal(camera.shot, 'pack')
  assert.ok(Math.abs(camera.camX - wide) < 2)
  assert.ok(wide > home)
})

test('director: once the frame is on the cut line, an event far from it is ignored', () => {
  const camera = director()
  camera.hasZone = true
  camera.showdown = false
  camera.role[6] = ROLE_FOCUS
  camera.role[7] = ROLE_FOCUS
  for (let index = 0; index < 8; index += 1) camera.progress[index] = 0.9
  const now = settle(camera, 0)
  assert.equal(camera.requestEvent(now, 0, 600), false, 'the leader is no longer the story')
  assert.equal(camera.requestEvent(now, 7, 600), true)
})

test('director: showdown and the deciding spotlight frame tighter, within their own bound', () => {
  const camera = director()
  camera.hasZone = true
  camera.role[6] = ROLE_FOCUS
  camera.role[7] = ROLE_FOCUS
  for (let index = 0; index < 8; index += 1) camera.progress[index] = 0.9
  let now = settle(camera, 0)
  const cutline = camera.camZoom
  camera.showdown = true
  assert.equal(camera.requestEvent(now, 6, 600), false, 'no event shots during a showdown')
  now = settle(camera, now)
  assert.equal(camera.shot, 'showdown')
  assert.ok(camera.camZoom > cutline && camera.camZoom <= CAMERA.showdownZoomMax + 1e-6)

  camera.showdown = false
  camera.spotlight(now + 1000, 6, 7)
  for (let step = 0; step < 50; step += 1) camera.update(now += 16, 16)
  assert.equal(camera.shot, 'decider')
  assert.ok(Math.abs(camera.camX - (camera.x[6]! + camera.x[7]!) / 2) < 12, `x ${camera.camX}`)
  now = settle(camera, now)
  assert.notEqual(camera.shot, 'decider', 'the spotlight ends by itself')
})

test('director: reduced motion keeps one zoom and takes no event shots', () => {
  const camera = director(8, { reducedMotion: true })
  camera.hasZone = true
  camera.role[7] = ROLE_FOCUS
  camera.update(0, 16)
  assert.equal(camera.camZoom, CAMERA.reducedMotionZoom)
  assert.equal(camera.requestEvent(100, 3, 600), false)
  camera.showdown = true
  camera.riverActive = true
  settle(camera, 16)
  assert.equal(camera.camZoom, CAMERA.reducedMotionZoom)
})

test('director: no ducks, or a focus set that is empty, never produces NaN', () => {
  const empty = new RaceDirector({ count: 0, viewWidth: 1280, viewHeight: 640 })
  empty.update(0, 16)
  assert.ok(Number.isFinite(empty.camZoom))
  const camera = director()
  camera.hasZone = true
  for (let index = 0; index < 8; index += 1) camera.progress[index] = 0.9
  settle(camera, 0, 1000)
  assert.ok(Number.isFinite(camera.camX) && Number.isFinite(camera.camY) && Number.isFinite(camera.camZoom))
})

// ---------------------------------------------------------------------------------------------------------
// Off-screen indicators and copy

test('edge placement: inside the frame is not off-screen; outside is clamped, pointing outwards', () => {
  const out: EdgePlacement = { x: 0, y: 0, angle: 0, offscreen: false }
  assert.equal(edgePlacement(300, 200, 50, 50, 900, 600, out).offscreen, false)
  edgePlacement(-400, 325, 50, 50, 900, 600, out)
  assert.deepEqual({ x: out.x, y: out.y, offscreen: out.offscreen }, { x: 50, y: 325, offscreen: true })
  assert.ok(Math.abs(Math.abs(out.angle) - Math.PI) < 1e-9, 'points left')
  edgePlacement(2000, 900, 50, 50, 900, 600, out)
  assert.deepEqual({ x: out.x, y: out.y }, { x: 900, y: 600 })
  assert.ok(out.angle > 0 && out.angle < Math.PI / 2, 'points down-right')
})

test('copy: every card has a short rule line and a showdown title', () => {
  for (const type of CHAOS_CARD_TYPES) {
    const setup = card(type, { groups: [['p1', 'p2'], ['p3', 'p4']], targetPlayerId: 'p1' })
    const rule = cardRuleLine(setup, 14, 'Nguyễn Văn Thanh')
    assert.ok(rule.length > 0 && [...rule].length <= 30, `${type}: ${rule}`)
    assert.ok([...showdownTitle(setup)].length <= 20)
  }
  assert.equal(cardRuleLine(card('CUT_LINE'), 9), 'Nguy hiểm: nửa dưới (4 vịt)')
  assert.equal(cardRuleLine(card('BOUNTY_HUNT'), 9, 'Tí'), '🎯 Tí phải vào top 5')
  assert.equal(showdownTitle(card('BOUNTY_HUNT'), true), 'WANTED THOÁT KHÔNG?')
})

test('copy: the zone is race position under the card, never who takes the Scar (Shields and Luật rừng come after the race)', () => {
  const texts = [DANGER_ZONE_NOTE, DANGER_ZONE_QUIET, VERDICT_TITLE]
  for (const type of CHAOS_CARD_TYPES) {
    const setup = card(type, { groups: [['p1', 'p2'], ['p3', 'p4']], targetPlayerId: 'p1' })
    texts.push(cardRuleLine(setup, 8), showdownTitle(setup), showdownTitle(setup, true))
    for (const settled of [false, true]) texts.push(dangerLine({ setup, loserNames: ['An', 'Bình'], settled, losingGroups: [0] }))
  }
  for (const text of texts) assert.ok(!/làm dzịt|sẹo|scar/i.test(text), text)
  assert.match(DANGER_ZONE_NOTE, /vị trí/)
  assert.match(DANGER_ZONE_NOTE, /Khiên/)
  assert.match(DANGER_ZONE_QUIET, /vị trí/)
})

test('copy: the danger line and the verdict name ducks, teams or a count', () => {
  const normal = card('NORMAL')
  assert.equal(dangerLine({ setup: normal, loserNames: ['An', 'Bình'], settled: false, losingGroups: [] }), 'VÙNG NGUY HIỂM: An, Bình')
  assert.equal(dangerLine({ setup: normal, loserNames: ['An', 'Bình'], settled: true, losingGroups: [] }), 'CHỐT VÙNG NGUY HIỂM: An, Bình')
  assert.equal(dangerLine({ setup: normal, loserNames: [], settled: false, losingGroups: [] }), 'VÙNG NGUY HIỂM: —')
  assert.equal(dangerLine({ setup: card('CUT_LINE'), loserNames: ['a', 'b', 'c', 'd', 'e'], settled: false, losingGroups: [] }), 'VÙNG NGUY HIỂM: 5 vịt')
  const teams = card('CONSTRUCTORS', { groups: [['a', 'b'], ['c', 'd']] })
  assert.equal(dangerLine({ setup: teams, loserNames: ['c', 'd'], settled: false, losingGroups: [1] }), 'VÙNG NGUY HIỂM: ĐỘI XANH (2 vịt)')
  assert.equal(dangerLine({ setup: teams, loserNames: ['a', 'b', 'c', 'd'], settled: true, losingGroups: [0, 1] }), 'CHỐT VÙNG NGUY HIỂM: CẢ 2 ĐỘI (hoà)')
  assert.equal(verdictNames({ setup: teams, loserNames: ['a', 'b'], settled: true, losingGroups: [0] }), 'ĐỘI CAM')
  assert.equal(verdictNames({ setup: normal, loserNames: ['An', 'Bình', 'Chi'], settled: true, losingGroups: [] }), 'An, Bình và Chi')
  assert.equal(verdictNames({ setup: card('CUT_LINE'), loserNames: ['a', 'b', 'c', 'd', 'e', 'f'], settled: true, losingGroups: [] }), '6 VỊT')
  assert.equal(joinNames(['An']), 'An')
  assert.equal(shortName('Nguyễn Văn Thanh Tùng', 10), 'Nguyễn Vă…')
})
