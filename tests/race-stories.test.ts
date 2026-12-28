import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test, { describe } from 'node:test'
import { buildRaceStories, formatStoryTime, raceStoriesAsText, STORY_THRESHOLDS, type RaceStoriesInput, type StoryTrack } from '../src/race/race-stories'
import type { RaceEvent } from '../src/engine/protocol'

const TICK_RATE = 60

/** One engine event at `tick` (60 ticks a second). RIVER_EVENT_BEAT is newer than the generated type union. */
function ev(type: string, tick: number, source?: string | null, target?: string | null, metadata: Record<string, unknown> = {}): RaceEvent {
  return {
    raceId: '77',
    type: type as RaceEvent['type'],
    tick,
    timestampWithinRaceMs: (tick / TICK_RATE) * 1000,
    ...(source ? { sourcePlayerId: source } : {}),
    ...(target ? { targetPlayerId: target } : {}),
    metadata,
  }
}

const beat = (kind: string, name: string, tick: number, source: string | null, target: string | null, value: number) =>
  ev('RIVER_EVENT_BEAT', tick, source, target, { kind, slot: 0, beat: name, value })

const PLAYERS = [
  { playerId: '1', name: 'Zịt An' },
  { playerId: '2', name: 'Zịt Bình' },
  { playerId: '3', name: 'Zịt Chi' },
  { playerId: '4', name: 'Zịt Dung' },
  { playerId: '5', name: 'Zịt Em' },
  { playerId: '6', name: 'Zịt Giang' },
]

/** Ducks 1…6 finish in that order, one second apart from 00:52. */
function finishes(order: string[] = ['1', '2', '3', '4', '5', '6'], gapTicks = 60): RaceEvent[] {
  const events = order.map((playerId, index) => {
    const tick = 3120 + index * gapTicks
    return ev('DUCK_FINISHED', tick, playerId, null, { finishTimeMs: (tick / TICK_RATE) * 1000 })
  })
  return [...events, ev('RACE_FINISHED', 3120 + (order.length - 1) * gapTicks)]
}

/** A NORMAL-card race: the bottom two (5 and 6) lose. */
function race(events: RaceEvent[], overrides: Partial<RaceStoriesInput> = {}): RaceStoriesInput {
  const all = [ev('RACE_STARTED', 0, null, null, { playerCount: 6 }), ...events, ...finishes()].sort((left, right) => left.tick - right.tick)
  return {
    raceId: 77,
    events: all,
    players: PLAYERS,
    standings: PLAYERS.map((player, index) => ({ playerId: player.playerId, rank: index + 1 })),
    loserIds: ['5', '6'],
    chaos: { type: 'NORMAL', loserIds: ['5', '6'] },
    shieldedIds: [],
    ...overrides,
  }
}

const reportOf = (input: RaceStoriesInput, playerId: string) => {
  const report = buildRaceStories(input).reports.find((entry) => entry.playerId === playerId)
  assert.ok(report, `report for ${playerId}`)
  return report
}

/**
 * A synthetic track on the events' tick scale. `progressAt(duck, second)` gives each duck's progress; ranks
 * are the order of progress at every sample (ties by duck order), as the recorder writes them.
 */
function trackOf(ducks: string[], seconds: number, progressAt: (duck: string, second: number) => number): StoryTrack {
  const tickRate = TICK_RATE
  const sampleCount = seconds * tickRate + 1
  const scale = 16777216
  const progressQ = new Int32Array(ducks.length * sampleCount)
  const rank = new Uint8Array(ducks.length * sampleCount)
  for (let sample = 0; sample < sampleCount; sample += 1) {
    const values = ducks.map((duck) => Math.max(0, Math.min(1, progressAt(duck, sample / tickRate))))
    const order = ducks.map((_, index) => index).sort((left, right) => values[right]! - values[left]! || left - right)
    ducks.forEach((_, index) => {
      progressQ[index * sampleCount + sample] = Math.round(values[index]! * scale)
      rank[index * sampleCount + sample] = order.indexOf(index) + 1
    })
  }
  return { header: { ducks, tickRate, q: { progress: scale } }, sampleCount, firstTick: 0, lastTick: sampleCount - 1, progressQ, rank }
}

describe('buildRaceStories: incident reports', () => {
  test('rocket victim: suspect, exhibit, mm:ss line and a conclusion that names the suspect', () => {
    const input = race([
      ev('ROCKET_FIRED', 2440, '2', '6', {}),
      ev('BOOST_BROKEN', 2460, '6', '2', { fractionDenied: 0.5, breakSource: 'ROCKET' }),
      ev('ROCKET_HIT', 2460, '2', '6', { shockAbsorbed: false }),
    ])
    const report = reportOf(input, '6')
    assert.equal(report.cause, 'ATTACK')
    assert.equal(report.hasEvidence, true)
    assert.deepEqual(report.suspect, { playerId: '2', name: 'Zịt Bình', isGhost: false, hits: 1, weapon: { key: 'HOMING_ROCKET', label: 'Tên Lửa Tầm Nhiệt' } })
    assert.equal(report.selfInflicted, false)
    assert.deepEqual(report.exhibit, { key: 'HOMING_ROCKET', label: 'Tên Lửa Tầm Nhiệt' })
    assert.equal(report.timeline.length, 1)
    assert.equal(report.timeline[0]!.time, '00:41')
    assert.equal(report.timeline[0]!.text, 'Trúng tên lửa của Zịt Bình. Mất luôn đợt tăng tốc đang chạy.')
    assert.equal(report.timeline[0]!.evidence, 'events')
    assert.match(report.conclusion, /Zịt Bình/)
    assert.doesNotMatch(report.conclusion, /[{}]/)
    assert.equal(report.finishLine, 'Về đích hạng 6/6 lúc 00:57.')
  })

  test('a suspect needs an event with that duck as source and the loser as target', () => {
    // Duck 2 fires at duck 6 and misses; duck 3 hits duck 4. Nothing lands on duck 6.
    const report = reportOf(race([
      ev('ROCKET_FIRED', 1000, '2', '6', {}),
      ev('ROCKET_EXPIRED', 1100, '2', '6', {}),
      ev('ROCKET_HIT', 1200, '3', '4', {}),
    ]), '6')
    assert.equal(report.suspect, null)
    assert.equal(report.cause, 'NO_EVIDENCE')
  })

  test('the heaviest suspect leads and the others are accomplices; a ghost can be a suspect', () => {
    const input = race([
      ev('WILD_BANANA_HIT', 900, '9', '6', {}),
      ev('ITEM_SILENCED', 1500, '6', '3', { durationSeconds: 0.5 }),
      ev('HORN_USED', 1500, '3', null, { targets: ['6', '4'] }),
      ev('ROCKET_HIT', 2700, '9', '6', {}),
    ], { players: [...PLAYERS, { playerId: '9', name: 'Thomas', isGhost: true }] })
    const report = reportOf(input, '6')
    assert.deepEqual(report.suspect, { playerId: '9', name: 'Thomas', isGhost: true, hits: 2, weapon: { key: 'HOMING_ROCKET', label: 'Tên Lửa Tầm Nhiệt' } })
    assert.deepEqual(report.accomplices, [{ playerId: '3', name: 'Zịt Chi' }])
    assert.deepEqual(report.timeline.map((line) => line.time), ['00:15', '00:25', '00:45'])
    assert.equal(report.timeline[1]!.text, 'Bị còi của Zịt Chi thổi dạt khỏi làn. Bị khoá vật phẩm 0.5s.')
    // Ghosts never get a report or an award.
    const stories = buildRaceStories({ ...input, loserIds: ['6', '9'] })
    assert.deepEqual(stories.reports.map((entry) => entry.playerId), ['6'])
    assert.ok(stories.awards.every((award) => award.playerId !== '9'))
  })

  test('self-inflicted: the P0 ticket handed away comes back and blows up', () => {
    const input = race([
      ev('RIVER_EVENT_STARTED', 1500, null, null, { kind: 'TICKET_P0', slot: 0, endTick: 1980, durationSeconds: 8, effects: [{ playerId: '5', multiplier: 1.1 }] }),
      beat('TICKET_P0', 'ASSIGN', 1500, '5', null, 6),
      beat('TICKET_P0', 'PASS', 1620, '5', '3', 4),
      beat('TICKET_P0', 'PASS', 1800, '3', '5', 1),
      beat('TICKET_P0', 'BLOW', 1860, '5', null, 2),
      ev('RIVER_EVENT_ENDED', 1980, null, null, { kind: 'TICKET_P0', slot: 0 }),
    ])
    const stories = buildRaceStories(input)
    const report = stories.reports.find((entry) => entry.playerId === '5')!
    assert.equal(report.cause, 'SELF')
    assert.equal(report.selfInflicted, true)
    assert.deepEqual(report.exhibit, { key: 'RIVER_TICKET_P0', label: 'TICKET P0' })
    assert.deepEqual(report.timeline.map((line) => `${line.time} ${line.text}`), [
      '00:27 Chuyển ticket P0 cho Zịt Chi.',
      '00:30 Ticket P0 quay về từ Zịt Chi, SLA còn 1s.',
      '00:31 Ticket P0 hết SLA trên tay. Ngồi fix 2s.',
    ])
    // Duck 3 did pass it back: an event with 3 as source and 5 as target exists.
    assert.equal(report.suspect?.playerId, '3')
    const award = stories.awards.find((entry) => entry.id === 'SELF_DESTRUCT')
    assert.equal(award?.playerId, '5')
    assert.equal(award?.detail, '00:27 · Chuyển ticket P0 cho Zịt Chi.')
    // Duck 3 passed with exactly 1.0s left and the ticket did not blow on it.
    assert.equal(stories.awards.find((entry) => entry.id === 'TICKET_DODGER')?.playerId, '3')
  })

  test('no evidence: says so plainly and invents nothing', () => {
    const input = race([
      // A few bumps and somebody else's bad day are not evidence against duck 6.
      ev('DUCK_COLLISION', 300, '6', '4', {}),
      ev('DUCK_COLLISION', 400, '5', '6', {}),
      ev('BANANA_HIT', 800, '1', '2', {}),
    ])
    const report = reportOf(input, '6')
    assert.equal(report.cause, 'NO_EVIDENCE')
    assert.equal(report.hasEvidence, false)
    assert.equal(report.suspect, null)
    assert.equal(report.exhibit, null)
    assert.deepEqual(report.timeline, [])
    assert.ok([
      'Không có ai hại. Tự bơi chậm.',
      'Không tìm thấy nguyên nhân bên ngoài. Hệ thống chạy đúng thiết kế, chỉ là chậm.',
      'Không ghi nhận tác động nào từ bên ngoài. Kết quả phản ánh đúng hiệu năng.',
      'Không có nghi phạm, không có tang vật. Chỉ có tốc độ.',
    ].includes(report.conclusion), report.conclusion)
    const text = raceStoriesAsText(buildRaceStories(input))
    assert.match(text, /Nghi phạm: Không có/)
    assert.match(text, /Tang vật: Không thu giữ được/)
    assert.match(text, /Không ghi nhận tác động nào/)
  })

  test('own choices are listed but are not a cause: unused loadout item, discarded pickup, neutral gates', () => {
    const input = race([
      ev('WILD_ITEM_AUTO_USED', 600, '6', null, { itemId: 'MINI_ROCKET', discarded: true, forfeited: true }),
      ...['g1', 'g2', 'g3', 'g4'].map((gateId, index) => ev('BOOST_GATE_PASSED', 700 + index * 500, '6', null, { gateId, tier: index < 3 ? 'NEUTRAL' : 'HYPER' })),
      ev('NITRO_STARTED', 1500, '5', null, { multiplier: 1.25 }),
    ], {
      players: PLAYERS.map((player) => (player.playerId === '6' ? { ...player, itemIds: ['NITRO', 'BUBBLE_SHIELD'] } : player.playerId === '5' ? { ...player, itemIds: ['NITRO'] } : player)),
    })
    const report = reportOf(input, '6')
    assert.equal(report.cause, 'NO_EVIDENCE')
    assert.equal(report.suspect, null)
    assert.deepEqual(report.timeline.map((line) => `${line.time} ${line.text}`), [
      '00:10 Nhặt được Mini Rocket rồi bỏ đi, không dùng.',
      '--:-- Qua 4 cổng tăng tốc, 3 lần chọn đúng làn không tăng tốc.',
      '--:-- Mang theo Nitro nhưng cả cuộc đua không dùng lần nào.',
    ])
    // Duck 5 did fire its Nitro: no "never used" line for it.
    assert.ok(reportOf(input, '5').timeline.every((line) => !line.text.includes('không dùng lần nào')))
    // Without RACE_FINISHED the stream may be cut short: no claim about what never happened.
    const cut = { ...input, events: input.events.filter((event) => event.type !== 'RACE_FINISHED') }
    assert.ok(reportOf(cut, '6').timeline.every((line) => !line.text.includes('không dùng lần nào')))
  })

  test('a hit prints its two most telling follow-ups, and a river nudge under the threshold is no line', () => {
    const report = reportOf(race([
      ev('ROCKET_HIT', 1200, '2', '6', { shockAbsorbed: true }),
      ev('BOOST_BROKEN', 1200, '6', '2', { fractionDenied: 0.5 }),
      ev('ITEM_SILENCED', 1200, '6', '2', { durationSeconds: 0.7 }),
      ev('MOMENTUM_STOLEN', 1200, '2', '6', {}),
      ev('RIVER_EVENT_STARTED', 2000, null, null, { kind: 'GUST', slot: 0, endTick: 2180, durationSeconds: 3, effects: [{ playerId: '6', multiplier: 1 - STORY_THRESHOLDS.riverEffectMin / 2 }] }),
    ]), '6')
    assert.equal(STORY_THRESHOLDS.extrasMax, 2)
    assert.deepEqual(report.timeline.map((line) => `${line.time} ${line.text}`), [
      '00:20 Trúng tên lửa của Zịt Bình. Mất luôn đợt tăng tốc đang chạy. Zịt Bình còn cướp luôn đà.',
    ])
    assert.equal(report.cause, 'ATTACK')
  })

  test('a conclusion never names an exhibit or a suspect the file does not have', () => {
    // Only own choices and bumps on file: a blocked rocket, a pickup thrown away, 40 collisions.
    const events = [
      ev('ROCKET_BLOCKED', 960, '6', '2', { defense: 'BUBBLE_SHIELD' }),
      ev('WILD_ITEM_AUTO_USED', 1300, '6', null, { itemId: 'MINI_BUBBLE', discarded: true, forfeited: false }),
      ...Array.from({ length: 40 }, (_, index) => ev('DUCK_COLLISION', 100 + index * 10, '6', '4', {})),
    ]
    for (let raceId = 1; raceId <= 40; raceId += 1) {
      const stories = buildRaceStories(race(events, { raceId }))
      for (const report of stories.reports) {
        assert.equal(report.cause, 'NO_EVIDENCE')
        assert.equal(report.suspect, null)
        assert.doesNotMatch(report.conclusion, /chưa rõ|[{}]/, `race ${raceId}: ${report.conclusion}`)
      }
      assert.notEqual(stories.reports[0]!.conclusion, stories.reports[1]!.conclusion)
    }
  })

  test('ticket blow: reassigned by another duck, then the SLA runs out', () => {
    const input = race([
      ev('RIVER_EVENT_WARNING', 1350, null, null, { kind: 'TICKET_P0', slot: 0, startTick: 1500, warningSeconds: 2.5, durationSeconds: 8 }),
      ev('RIVER_EVENT_STARTED', 1500, null, null, { kind: 'TICKET_P0', slot: 0, endTick: 1980, durationSeconds: 8, effects: [{ playerId: '4', multiplier: 1.1 }] }),
      beat('TICKET_P0', 'ASSIGN', 1500, '4', null, 6),
      beat('TICKET_P0', 'PASS', 1776, '4', '6', 1.4),
      beat('TICKET_P0', 'BLOW', 1860, '6', null, 2),
      ev('RIVER_EVENT_ENDED', 1980, null, null, { kind: 'TICKET_P0', slot: 0 }),
    ])
    const stories = buildRaceStories(input)
    const report = stories.reports.find((entry) => entry.playerId === '6')!
    assert.equal(report.cause, 'TICKET')
    assert.equal(report.selfInflicted, false)
    assert.equal(report.suspect?.playerId, '4')
    assert.deepEqual(report.exhibit, { key: 'RIVER_TICKET_P0', label: 'TICKET P0' })
    assert.deepEqual(report.timeline.map((line) => `${line.time} ${line.text}`), [
      '00:29 Zịt Dung reassign ticket P0 sang, SLA còn 1.4s.',
      '00:31 Ticket P0 hết SLA trên tay. Ngồi fix 2s.',
    ])
    // 1.4s of fuse left is over the 1.0s threshold: no "Reassign thần tốc".
    assert.equal(stories.awards.some((award) => award.id === 'TICKET_DODGER'), false)
    assert.equal(stories.awards.some((award) => award.id === 'SELF_DESTRUCT'), false)

    // Assigned from the start and never passed on: no suspect at all.
    const held = reportOf(race([beat('TICKET_P0', 'ASSIGN', 1500, '6', null, 6), beat('TICKET_P0', 'BLOW', 1860, '6', null, 2)]), '6')
    assert.equal(held.cause, 'TICKET')
    assert.equal(held.suspect, null)
    assert.equal(held.timeline[0]!.text, 'Được giao ticket P0 (SLA 6s) và không chuyển được cho ai.')
  })

  test('ticket history is the blowing ticket\'s own: another slot or a second ticket is not a boomerang', () => {
    const ticket = (name: string, tick: number, source: string | null, target: string | null, value: number, slot: number) =>
      ev('RIVER_EVENT_BEAT', tick, source, target, { kind: 'TICKET_P0', slot, beat: name, value })
    // Two ticket events. Duck 6 hands the first one away; in the second, duck 3 hands its ticket to duck 6.
    const twoEvents = reportOf(race([
      ev('RIVER_EVENT_STARTED', 900, null, null, { kind: 'TICKET_P0', slot: 0, endTick: 1350, durationSeconds: 7.5, effects: [{ playerId: '6', multiplier: 1.1 }] }),
      ticket('ASSIGN', 900, '6', null, 6, 0),
      ticket('PASS', 1000, '6', '2', 4.3, 0),
      ticket('BLOW', 1260, '2', null, 1.5, 0),
      ev('RIVER_EVENT_ENDED', 1350, null, null, { kind: 'TICKET_P0', slot: 0 }),
      ev('RIVER_EVENT_STARTED', 2400, null, null, { kind: 'TICKET_P0', slot: 1, endTick: 2850, durationSeconds: 7.5, effects: [{ playerId: '3', multiplier: 1.1 }] }),
      ticket('ASSIGN', 2400, '3', null, 6, 1),
      ticket('PASS', 2600, '3', '6', 2.7, 1),
      ticket('BLOW', 2760, '6', null, 1.5, 1),
      ev('RIVER_EVENT_ENDED', 2850, null, null, { kind: 'TICKET_P0', slot: 1 }),
    ]), '6')
    assert.equal(twoEvents.selfInflicted, false)
    assert.equal(twoEvents.cause, 'TICKET')
    assert.deepEqual(twoEvents.timeline.map((line) => `${line.time} ${line.text}`), [
      '00:43 Zịt Chi reassign ticket P0 sang, SLA còn 2.7s.',
      '00:46 Ticket P0 hết SLA trên tay. Ngồi fix 1.5s.',
    ])

    // One event, two tickets (a lobby of 10+): duck 6 passes its own on, then gets the other one from duck 3.
    const twoTickets = reportOf(race([
      ev('RIVER_EVENT_STARTED', 1500, null, null, { kind: 'TICKET_P0', slot: 0, endTick: 1950, durationSeconds: 7.5, effects: [{ playerId: '6', multiplier: 1.1 }, { playerId: '3', multiplier: 1.1 }] }),
      ticket('ASSIGN', 1500, '6', null, 6, 0),
      ticket('ASSIGN', 1500, '3', null, 6, 0),
      ticket('PASS', 1600, '6', '2', 4.3, 0),
      ticket('PASS', 1700, '3', '6', 2.7, 0),
      ticket('BLOW', 1860, '6', null, 1.5, 0),
      ticket('BLOW', 1860, '2', null, 1.5, 0),
    ]), '6')
    assert.equal(twoTickets.selfInflicted, false)
    assert.deepEqual(twoTickets.timeline.map((line) => line.text), ['Zịt Chi reassign ticket P0 sang, SLA còn 2.7s.', 'Ticket P0 hết SLA trên tay. Ngồi fix 1.5s.'])
  })

  test('MARK beats announce and nothing more: no incident, no award, no change to the report', () => {
    const mark = (kind: string, tick: number, source: string, target: string | null = null) => beat(kind, 'MARK', tick, source, target, 2.5)
    const base = [
      ev('RIVER_EVENT_STARTED', 1500, null, null, { kind: 'TICKET_P0', slot: 0, endTick: 1950, durationSeconds: 7.5, effects: [{ playerId: '5', multiplier: 1.1 }] }),
      beat('TICKET_P0', 'ASSIGN', 1500, '5', null, 6),
      beat('TICKET_P0', 'PASS', 1620, '5', '3', 4),
      beat('TICKET_P0', 'PASS', 1800, '3', '5', 1),
      beat('TICKET_P0', 'BLOW', 1860, '5', null, 1.5),
      beat('UFO', 'SWAP', 2600, '2', '6', 0.062),
    ]
    const marks = [mark('TICKET_P0', 1350, '5'), mark('UFO', 2350, '2', '6'), mark('QUACKEN', 2900, '6'), mark('QUACKEN', 2900, '1')]
    const plain = buildRaceStories(race(base))
    const marked = buildRaceStories(race([...base, ...marks]))
    assert.deepEqual(marked.reports, plain.reports)
    assert.deepEqual(marked.awards, plain.awards)

    // Marks alone are no evidence at all.
    const only = buildRaceStories(race(marks))
    assert.ok(only.reports.every((report) => report.cause === 'NO_EVIDENCE' && report.timeline.length === 0))
    assert.deepEqual(only.awards, [])

    // A mark is not "the event told by its beats": the STARTED line still stands when no other beat exists.
    const slammed = reportOf(race([
      mark('QUACKEN', 1350, '6'),
      ev('RIVER_EVENT_STARTED', 1500, null, null, { kind: 'QUACKEN', slot: 0, endTick: 1590, durationSeconds: 1.5, effects: [{ playerId: '6', multiplier: 0.55 }] }),
    ]), '6')
    assert.deepEqual(slammed.timeline.map((line) => line.text), ['Bị Quắc-ken quật xuống nước (-45% tốc độ trong 1.5s).'])
  })

  test('UFO swap: the duck that drops back, whichever side of the pair it is', () => {
    const asTarget = reportOf(race([
      ev('RIVER_EVENT_STARTED', 1680, null, null, { kind: 'UFO', slot: 0, endTick: 1788, durationSeconds: 1.8, effects: [] }),
      beat('UFO', 'ABDUCT', 1680, '2', '6', 0),
      // Value is the source duck's gain: duck 2 moves up 6.2% of the track, so duck 6 drops 6.2%.
      beat('UFO', 'SWAP', 1788, '2', '6', 0.062),
      ev('RIVER_EVENT_ENDED', 1788, null, null, { kind: 'UFO', slot: 0 }),
    ]), '6')
    assert.equal(asTarget.cause, 'RIVER')
    assert.equal(asTarget.suspect, null)
    assert.deepEqual(asTarget.exhibit, { key: 'RIVER_UFO', label: 'ĐĨA BAY' })
    assert.deepEqual(asTarget.timeline.map((line) => `${line.time} ${line.text}`), ['00:29 Bị ĐĨA BAY tráo chỗ với Zịt Bình: lùi 6.2% đường đua.'])
    assert.match(asTarget.conclusion, /ĐĨA BAY|Thiên tai/)

    const asSource = reportOf(race([beat('UFO', 'SWAP', 1788, '6', '2', -0.031)]), '6')
    assert.equal(asSource.timeline[0]!.text, 'Bị ĐĨA BAY tráo chỗ với Zịt Bình: lùi 3.1% đường đua.')

    // The duck that gained from the swap has no incident.
    const gained = reportOf(race([beat('UFO', 'SWAP', 1788, '6', '2', 0.05)]), '6')
    assert.equal(gained.cause, 'NO_EVIDENCE')
    assert.deepEqual(gained.timeline, [])
  })

  test('S3.18 Quắc-ken slam and crocodile chase; beats replace the STARTED effects line', () => {
    const report = reportOf(race([
      ev('RIVER_EVENT_STARTED', 1500, null, null, { kind: 'QUACKEN', slot: 0, endTick: 1590, durationSeconds: 1.5, effects: [{ playerId: '6', multiplier: 0.35 }, { playerId: '1', multiplier: 1.9 }] }),
      beat('QUACKEN', 'SLAM', 1500, '6', null, 0.35),
      beat('QUACKEN', 'FLING', 1500, '1', null, 1.9),
      beat('CROCODILE', 'CHASE', 2700, '6', null, 1.14),
      beat('CROCODILE', 'CHASE', 2760, '5', null, 1.14),
      beat('CROCODILE', 'CHASE', 2820, '6', null, 1.14),
    ]), '6')
    assert.deepEqual(report.timeline.map((line) => `${line.time} ${line.text}`), [
      '00:25 Bị Quắc-ken quật xuống nước (-65% tốc độ).',
      '00:47 2 lần đứng cuối đoàn, bị cá sấu đuổi (+14% tốc độ vì hoảng).',
    ])
    assert.equal(report.exhibit?.key, 'RIVER_QUACKEN')
  })

  test('S3.17 and older: whirlpool, gust and hazards explain a loss without any S3.18 event', () => {
    const report = reportOf(race([
      ev('HAZARD_HIT', 900, '6', null, { hazardId: 'h1', hazardType: 'ANCHOR' }),
      ev('RIVER_EVENT_STARTED', 1800, null, null, { kind: 'WHIRLPOOL', slot: 0, endTick: 1932, durationSeconds: 2.2, effects: [{ playerId: '6', multiplier: 0.6 }, { playerId: '1', multiplier: 0.6 }, { playerId: '2', multiplier: 0.6 }] }),
      ev('RIVER_EVENT_STARTED', 2700, null, null, { kind: 'GUST', slot: 1, endTick: 2880, durationSeconds: 3, effects: [{ playerId: '6', multiplier: 0.9 }, { playerId: '5', multiplier: 1.08 }] }),
    ]), '6')
    assert.equal(report.cause, 'RIVER')
    assert.deepEqual(report.timeline.map((line) => `${line.time} ${line.text}`), [
      '00:15 Đâm vào Mỏ Neo.',
      '00:30 Đang ở top 3 thì bị VỰC XOÁY kéo lại (-40% tốc độ trong 2.2s).',
      '00:45 GIÓ LỐC thổi ngược: -10% tốc độ trong 3s.',
    ])
    assert.deepEqual(report.exhibit, { key: 'RIVER_WHIRLPOOL', label: 'VỰC XOÁY' })
    // A race with no river events and no items at all still produces a report.
    assert.equal(reportOf(race([]), '5').cause, 'NO_EVIDENCE')
  })

  test('REVERSE: the fast ducks lose, and their own Nitro is the self-inflicted cause', () => {
    const input = race([
      ev('NITRO_STARTED', 2400, '1', null, { multiplier: 1.25, durationSeconds: 0.9 }),
      ev('RIVER_EVENT_STARTED', 1800, null, null, { kind: 'FLASH_FLOOD', slot: 0, endTick: 2040, durationSeconds: 4, effects: [{ playerId: '2', multiplier: 1.12 }] }),
      // An attack that slowed duck 2 down did it a favour this week: it is not an incident.
      ev('ROCKET_HIT', 1000, '6', '2', {}),
    ], { loserIds: ['1', '2'], chaos: { type: 'REVERSE', loserIds: ['1', '2'] } })
    const stories = buildRaceStories(input)
    const first = stories.reports.find((entry) => entry.playerId === '1')!
    assert.equal(first.cause, 'REVERSE_SELF')
    assert.equal(first.selfInflicted, true)
    assert.equal(first.suspect, null)
    assert.equal(first.timeline[0]!.text, 'Tự bật Nitro (+25% tốc độ).')
    assert.equal(stories.awards.find((award) => award.id === 'SELF_DESTRUCT')?.playerId, '1')
    const second = stories.reports.find((entry) => entry.playerId === '2')!
    assert.equal(second.cause, 'REVERSE')
    assert.equal(second.suspect, null)
    assert.deepEqual(second.timeline.map((line) => line.text), ['LŨ QUÉT đẩy lên: +12% tốc độ trong 4s.'])
  })

  test('team card: a duck that finished well but lost with its team', () => {
    const input = race([], { loserIds: ['2', '6'], chaos: { type: 'DUO', loserIds: ['2', '6'], groups: [['1', '3'], ['2', '6'], ['4', '5']] } })
    const carried = reportOf(input, '2')
    assert.equal(carried.cause, 'TEAM')
    assert.deepEqual(carried.notes, ['Lá bài tuần này tính theo đội. Cùng đội: Zịt Giang (hạng 6).'])
    assert.doesNotMatch(carried.conclusion, /[{}]/)
    assert.equal(reportOf(input, '6').cause, 'NO_EVIDENCE')
    // The losers are not one block of the standings: nobody "escaped" by finish time.
    assert.equal(buildRaceStories(input).awards.some((award) => award.id === 'NARROW_ESCAPE'), false)
  })

  test('Luật rừng: a Scar passed down from a shielded loser is told as such', () => {
    // Card losers 5 and 6; duck 6 had a Shield, so duck 4 takes the Scar.
    const input = race([], { loserIds: ['4', '5'], chaos: { type: 'NORMAL', loserIds: ['5', '6'] }, shieldedIds: ['6'], events: [...finishes(['1', '2', '3', '4', '5', '6'], 6)] })
    const stories = buildRaceStories(input)
    const passed = stories.reports.find((entry) => entry.playerId === '4')!
    assert.equal(passed.cause, 'PASS_DOWN')
    assert.deepEqual(passed.notes, ['Không nằm trong danh sách phạt của lá bài. Zịt Giang đã bật Khiên, Sẹo chuyển xuống theo Luật rừng.'])
    assert.match(passed.conclusion, /Zịt Giang/)
    assert.deepEqual(stories.shieldSaved, [{ playerId: '6', name: 'Zịt Giang' }])
    assert.equal(stories.awards.find((award) => award.id === 'READ_THE_DOCS')?.playerId, '6')
    // Duck 4 finished 0.1s ahead of the card's losers but took the Scar: it did not escape.
    assert.equal(stories.awards.some((award) => award.id === 'NARROW_ESCAPE'), false)
  })
})

describe('buildRaceStories: awards', () => {
  test('thresholds: nothing is handed out for an uneventful race', () => {
    const stories = buildRaceStories(race([
      ev('ROCKET_HIT', 900, '1', '2', {}),
      ev('BANANA_HIT', 1200, '1', '3', {}),
      ...Array.from({ length: STORY_THRESHOLDS.collisionKingMin - 1 }, (_, index) => ev('DUCK_COLLISION', 100 + index, '3', '4', {})),
    ]))
    assert.deepEqual(stories.awards, [])
  })

  test('events only: escape by finish time, incident maker, physics victim, beneficiary, collision king, firewall', () => {
    const collisions = [
      ...Array.from({ length: 30 }, (_, index) => ev('DUCK_COLLISION', 100 + index * 3, '3', index % 2 ? '1' : '2', {})),
      ...Array.from({ length: 8 }, (_, index) => ev('DUCK_COLLISION', 400 + index * 3, '4', '5', {})),
    ]
    const input = race([
      ...collisions,
      ev('ROCKET_HIT', 900, '1', '6', {}),
      ev('PREDATOR_RUSH_STARTED', 900, '1', null, { trigger: 'ROCKET' }),
      ev('BANANA_HIT', 1200, '1', '6', {}),
      ev('PREDATOR_RUSH_STARTED', 1200, '1', null, { trigger: 'BANANA' }),
      ev('HORN_USED', 1500, '1', null, { targets: ['6', '5'] }),
      ev('HAZARD_HIT', 1800, '6', null, { hazardType: 'ICE_PATCH' }),
      ev('RIVER_EVENT_STARTED', 2100, null, null, { kind: 'GUST', slot: 0, durationSeconds: 3, effects: [{ playerId: '6', multiplier: 0.92 }] }),
      ev('ROCKET_BLOCKED', 2200, '5', '2', { defense: 'BUBBLE_SHIELD' }),
      ev('BANANA_BLOCKED', 2300, '5', '2', { defense: 'FEATHER' }),
      ev('MINI_ROCKET_BLOCKED', 2400, '6', '2', { defense: 'MINI_BUBBLE' }),
    ])
    // Duck 4 (last safe) finishes 0.3s ahead of duck 5 (first loser).
    input.events = [...input.events.filter((event) => event.type !== 'DUCK_FINISHED' && event.type !== 'RACE_FINISHED'),
      ...['1', '2', '3'].map((playerId, index) => ev('DUCK_FINISHED', 3000 + index * 60, playerId, null, { finishTimeMs: 50000 + index * 1000 })),
      ev('DUCK_FINISHED', 3300, '4', null, { finishTimeMs: 55000 }),
      ev('DUCK_FINISHED', 3318, '5', null, { finishTimeMs: 55300 }),
      ev('DUCK_FINISHED', 3420, '6', null, { finishTimeMs: 57000 }),
      ev('RACE_FINISHED', 3420)]
    const stories = buildRaceStories(input)
    const byId = new Map(stories.awards.map((award) => [award.id, award]))
    assert.deepEqual([byId.get('NARROW_ESCAPE')?.playerId, byId.get('NARROW_ESCAPE')?.detail], ['4', 'Về trước Zịt Em 0.30s.'])
    assert.deepEqual([byId.get('INCIDENT_MAKER')?.playerId, byId.get('INCIDENT_MAKER')?.detail], ['1', '4 đòn trúng đích lên 2 vịt khác nhau.'])
    assert.deepEqual([byId.get('PHYSICS_VICTIM')?.playerId, byId.get('PHYSICS_VICTIM')?.detail], ['6', '5 lần dính đòn, bẫy và thiên tai: nhiều nhất cuộc đua.'])
    assert.equal(byId.get('BENEFICIARY')?.playerId, '1')
    assert.deepEqual([byId.get('COLLISION_KING')?.playerId, byId.get('COLLISION_KING')?.detail], ['3', '30 lần va chạm. Trung vị cả đoàn: 11.5.'])
    assert.equal(byId.get('FIREWALL')?.playerId, '2')
    assert.ok(stories.awards.length <= STORY_THRESHOLDS.maxAwards)
    // No duck holds more than two awards; every award is backed by events here.
    for (const player of PLAYERS) assert.ok(stories.awards.filter((award) => award.playerId === player.playerId).length <= STORY_THRESHOLDS.maxAwardsPerDuck)
    assert.ok(stories.awards.every((award) => award.evidence === 'events' && award.quip.length > 0 && award.name.length > 0))
    // Track-only awards are never claimed without a track.
    assert.equal(stories.hasTrack, false)
    assert.equal(byId.has('COMEBACK'), false)
    assert.equal(byId.has('LED_BUT_LOST'), false)
  })

  test('a tie at the top is not an award', () => {
    const stories = buildRaceStories(race([
      ...['2', '3', '4'].map((target, index) => ev('ROCKET_HIT', 600 + index * 60, '1', target, {})),
      ...['1', '3', '4'].map((target, index) => ev('BANANA_HIT', 1200 + index * 60, '2', target, {})),
    ]))
    assert.equal(stories.awards.some((award) => award.id === 'INCIDENT_MAKER'), false)
  })
})

describe('buildRaceStories: with the recorded track', () => {
// 70 seconds. Duck 6 leads until it is hit at 00:41 and sinks to last; duck 2 comes from the back to win;
  // duck 4 is in the bottom two until the last seconds. The ghost (9) is far ahead all race and is skipped.
  const speeds: Record<string, (second: number) => number> = {
    '1': (s) => 0.0195 * s,
    '2': (s) => (s < 40 ? 0.0125 * s : 0.5 + 0.045 * (s - 40)),
    '3': (s) => 0.0175 * s,
    '4': (s) => (s < 52 ? 0.014 * s : 0.728 + 0.06 * (s - 52)),
    '5': (s) => 0.016 * s,
    '6': (s) => (s < 41 ? 0.02 * s : s < 55 ? 0.82 + 0.002 * (s - 41) : 0.848 + 0.012 * (s - 55)),
    '9': (s) => 0.03 * s,
  }
  const ducks = ['1', '2', '3', '4', '5', '6', '9']
  const track = trackOf(ducks, 70, (duck, second) => speeds[duck]!(second))
  const order = ['2', '1', '4', '3', '5', '6']
  const finishSeconds: Record<string, number> = { '2': 51.1, '1': 51.3, '4': 56.5, '3': 57.1, '5': 62.5, '6': 67.7 }
  const input: RaceStoriesInput = {
    raceId: 77,
    events: [
      ev('RACE_STARTED', 0, null, null, { playerCount: 7 }),
      ev('ROCKET_HIT', 2460, '3', '6', {}),
      ...order.map((playerId) => ev('DUCK_FINISHED', Math.round(finishSeconds[playerId]! * TICK_RATE), playerId, null, { finishTimeMs: finishSeconds[playerId]! * 1000 })),
      ev('RACE_FINISHED', Math.round(67.7 * TICK_RATE)),
    ],
    players: [...PLAYERS, { playerId: '9', name: 'Thomas', isGhost: true }],
    standings: order.map((playerId, index) => ({ playerId, rank: index + 1 })),
    loserIds: ['5', '6'],
    chaos: { type: 'NORMAL', loserIds: ['5', '6'] },
    track,
  }

  test('rank drop after the hit, time in the lead, and the moment the losing ranks closed', () => {
    const stories = buildRaceStories(input)
    assert.equal(stories.hasTrack, true)
    const report = stories.reports.find((entry) => entry.playerId === '6')!
    assert.deepEqual(report.timeline.map((line) => `${line.time} ${line.text} [${line.evidence}]`), [
      // The hit cost the lead, so the hit's own line carries the time spent in front.
      '00:41 Trúng tên lửa của Zịt Chi. Mất vị trí dẫn đầu sau tổng cộng 39 giây ở hạng 1. [track]',
      '00:52 Rơi xuống nhóm dzịt và không ra được nữa. [track]',
    ])
    // Ranks are official ranks: with the ghost counted, duck 6 would never have led.
    assert.equal(report.cause, 'LED')
    assert.match(report.conclusion, /39 giây/)
    assert.equal(report.suspect?.playerId, '3')
    const other = stories.reports.find((entry) => entry.playerId === '5')!
    assert.equal(other.cause, 'NO_EVIDENCE')
    assert.deepEqual(other.timeline.map((line) => `${line.time} ${line.text}`), ['00:54 Rơi xuống nhóm dzịt và không ra được nữa.'])
  })

  test('track awards: led but lost, comeback, late escape', () => {
    const byId = new Map(buildRaceStories(input).awards.map((award) => [award.id, award]))
    assert.deepEqual([byId.get('LED_BUT_LOST')?.playerId, byId.get('LED_BUT_LOST')?.title, byId.get('LED_BUT_LOST')?.detail], ['6', 'Dẫn đầu lâu nhất nhưng vẫn làm dzịt', 'Dẫn đầu 39 giây, lâu nhất cuộc đua. Về đích hạng 6/6.'])
    assert.deepEqual([byId.get('COMEBACK')?.playerId, byId.get('COMEBACK')?.detail], ['2', 'Hạng 6 khi vịt dẫn đầu chạm mốc 75%, về đích hạng 1.'])
    assert.deepEqual([byId.get('NARROW_ESCAPE')?.playerId, byId.get('NARROW_ESCAPE')?.evidence, byId.get('NARROW_ESCAPE')?.detail], ['4', 'track', 'Hạng 6 khi vịt dẫn đầu chạm mốc 90%, về đích hạng 3.'])
  })

  test('one lost place is booked once, even when two hits and a river event overlap', () => {
    // A horn half a second before the rocket and a whirlpool around both: duck 6 only sinks from 00:41.
    const crowded: RaceStoriesInput = {
      ...input,
      events: [
        ...input.events,
        ev('HORN_USED', 2430, '1', null, { targets: ['6'] }),
        ev('RIVER_EVENT_STARTED', 2440, null, null, { kind: 'WHIRLPOOL', slot: 0, endTick: 2572, durationSeconds: 2.2, effects: [{ playerId: '6', multiplier: 0.8 }] }),
      ].sort((left, right) => left.tick - right.tick),
    }
    const lines = buildRaceStories(crowded).reports.find((entry) => entry.playerId === '6')!.timeline.map((line) => line.text)
    assert.equal(lines.filter((line) => /Tụt từ hạng|Mất vị trí dẫn đầu/.test(line)).length, 1, lines.join(' | '))
    assert.ok(lines.some((line) => line.startsWith('Bị còi của Zịt An') && !/hạng/.test(line)), lines.join(' | '))
  })

  test('group and target cards, and Scar recipients, give no rank zone: no "losing ranks" line, no escape award', () => {
    const zoneLine = /nhóm dzịt|Nằm trong top|Lọt vào top/
    const fixed = buildRaceStories(input)
    assert.ok(fixed.reports.some((report) => report.timeline.some((line) => zoneLine.test(line.text))))
    assert.ok(fixed.awards.some((award) => award.id === 'NARROW_ESCAPE'))

    // DUO whose losing pair happens to be the bottom two at the finish: earlier samples prove nothing.
    for (const chaos of [
      { type: 'DUO', loserIds: ['5', '6'], groups: [['1', '2'], ['3', '4'], ['5', '6']] },
      { type: 'CONSTRUCTORS', loserIds: ['5', '6'], groups: [['1', '2', '3', '4'], ['5', '6']] },
      { type: 'BOUNTY_HUNT', loserIds: ['5', '6'] },
    ]) {
      const stories = buildRaceStories({ ...input, chaos })
      assert.equal(stories.reports.length, 2, chaos.type)
      assert.ok(stories.reports.every((report) => report.timeline.every((line) => !zoneLine.test(line.text))), chaos.type)
      assert.equal(stories.awards.some((award) => award.id === 'NARROW_ESCAPE'), false, chaos.type)
      // What does not depend on the card's zone is still told.
      assert.match(stories.reports.find((report) => report.playerId === '6')!.timeline[0]!.text, /Trúng tên lửa của Zịt Chi\. Mất vị trí dẫn đầu/)
    }

    // Only Scar recipients known (no card losers): the penalty is not a position.
    const scarsOnly = buildRaceStories({ ...input, chaos: { type: 'NORMAL', loserIds: null } })
    assert.equal(scarsOnly.reports.length, 2)
    assert.ok(scarsOnly.reports.every((report) => report.timeline.every((line) => !zoneLine.test(line.text))))
    assert.equal(scarsOnly.awards.some((award) => award.id === 'NARROW_ESCAPE'), false)

    // A finish-time escape is also off under a team card.
    const close = [ev('RACE_STARTED', 0), ...finishes(['1', '2', '3', '4', '5', '6'], 6)]
    const normal = buildRaceStories({ ...race([]), events: close })
    assert.equal(normal.awards.find((award) => award.id === 'NARROW_ESCAPE')?.playerId, '4')
    const duo = buildRaceStories({ ...race([]), events: close, chaos: { type: 'DUO', loserIds: ['5', '6'], groups: [['1', '2'], ['3', '4'], ['5', '6']] } })
    assert.equal(duo.awards.some((award) => award.id === 'NARROW_ESCAPE'), false)
  })

  test('"from start to finish" only when the track never shows the duck outside the losing ranks', () => {
    // Duck 6 is last at every sample. Duck 5 is ahead of duck 4 for the first two seconds, then behind for good.
    const pace: Record<string, (second: number) => number> = {
      '1': (s) => 0.05 * s, '2': (s) => 0.048 * s, '3': (s) => 0.046 * s, '4': (s) => 0.03 * s,
      '5': (s) => (s < 1 ? 0.05 * s : 0.05 + 0.01 * (s - 1)),
      '6': (s) => 0.02 * s,
    }
    const early = trackOf(['1', '2', '3', '4', '5', '6'], 20, (duck, second) => pace[duck]!(second))
    const stories = buildRaceStories(race([], { track: early }))
    assert.equal(stories.hasTrack, true)
    assert.deepEqual(stories.reports.find((report) => report.playerId === '6')!.timeline.map((line) => `${line.time} ${line.text}`), ['--:-- Nằm trong nhóm dzịt từ đầu đến cuối.'])
    // Entered at 00:02, inside the first three seconds, after safe samples: told with its time.
    assert.deepEqual(stories.reports.find((report) => report.playerId === '5')!.timeline.map((line) => `${line.time} ${line.text}`), ['00:02 Rơi xuống nhóm dzịt và không ra được nữa.'])
  })

  test('ROLLBACK and the final-stretch VỊT MẸ ĐIỂM DANH are told only by what the track shows', () => {
    // Duck 5 passes duck 4 at 00:10; the rollback at 00:11 puts it back behind (the fixture just swaps them).
    const rollbackPace: Record<string, (second: number) => number> = {
      '1': (s) => 0.05 * s, '2': (s) => 0.048 * s, '3': (s) => 0.046 * s,
      '4': (s) => (s >= 10 && s < 11.5 ? 0.02 * s : 0.03 * s),
      '5': (s) => (s >= 10 && s < 11.5 ? 0.03 * s : 0.025 * s),
      '6': (s) => 0.01 * s,
    }
    const rollback = [
      ev('RIVER_EVENT_STARTED', 660, null, null, { kind: 'ROLLBACK', slot: 0, endTick: 720, durationSeconds: 1, effects: [] }),
      ev('RIVER_EVENT_BEAT', 660, null, null, { kind: 'ROLLBACK', slot: 0, beat: 'REWIND', value: 3 }),
      ev('RIVER_EVENT_ENDED', 720, null, null, { kind: 'ROLLBACK', slot: 0 }),
    ]
    const ducks = ['1', '2', '3', '4', '5', '6']
    const rewound = buildRaceStories(race(rollback, { track: trackOf(ducks, 20, (duck, second) => rollbackPace[duck]!(second)) }))
    const lines = (stories: ReturnType<typeof buildRaceStories>, playerId: string) => stories.reports.find((report) => report.playerId === playerId)!.timeline.map((line) => `${line.time} ${line.text} [${line.evidence}]`)
    assert.ok(lines(rewound, '5').includes('00:11 ROLLBACK PRODUCTION: đang hạng 4, tua lại còn hạng 5. [track]'), lines(rewound, '5').join(' | '))
    // Duck 6 was last before and after: nothing to tell. Without the track nobody gets a line.
    assert.ok(lines(rewound, '6').every((line) => !/ROLLBACK/.test(line)))
    const blind = buildRaceStories(race(rollback))
    assert.ok(blind.reports.every((report) => report.timeline.every((line) => !/ROLLBACK/.test(line.text))))

    // Mother Duck in the final-stretch slot: duck 5 closes on duck 4 while in line, places unchanged.
    const linePace: Record<string, (second: number) => number> = {
      '1': (s) => 0.05 * s, '2': (s) => 0.048 * s, '3': (s) => 0.046 * s,
      '4': (s) => 0.04 * s,
      '5': (s) => (s < 12 ? 0.035 * s : s < 15 ? 0.42 + 0.05 * (s - 12) : 0.57 + 0.035 * (s - 15)),
      '6': (s) => 0.01 * s,
    }
    const mother = (slot: number) => [
      ev('RIVER_EVENT_STARTED', 720, null, null, { kind: 'MOTHER_DUCK', slot, endTick: 900, durationSeconds: 3, effects: [] }),
      ev('RIVER_EVENT_ENDED', 900, null, null, { kind: 'MOTHER_DUCK', slot }),
    ]
    const lineTrack = trackOf(ducks, 20, (duck, second) => linePace[duck]!(second))
    const inLine = buildRaceStories(race(mother(1), { track: lineTrack }))
    assert.ok(lines(inLine, '5').includes('00:12 VỊT MẸ ĐIỂM DANH dồn hàng ở đoạn cuối: cách Zịt Dung 6% đường đua, ra hàng còn 3%. [track]'), lines(inLine, '5').join(' | '))
    assert.equal(inLine.reports.find((report) => report.playerId === '5')!.cause, 'NO_EVIDENCE')
    // The mid-race roll call and a race without the track get no such line.
    assert.ok(buildRaceStories(race(mother(0), { track: lineTrack })).reports.every((report) => report.timeline.every((line) => !/VỊT MẸ/.test(line.text))))
    assert.ok(buildRaceStories(race(mother(1))).reports.every((report) => report.timeline.every((line) => !/VỊT MẸ/.test(line.text))))
  })

  test('the same race without the track makes no track claim', () => {
    const stories = buildRaceStories({ ...input, track: null })
    assert.equal(stories.hasTrack, false)
    assert.ok(stories.reports.every((report) => report.timeline.every((line) => line.evidence !== 'track')))
    assert.ok(stories.awards.every((award) => award.evidence !== 'track'))
    assert.deepEqual(stories.reports.find((entry) => entry.playerId === '6')!.timeline.map((line) => line.text), ['Trúng tên lửa của Zịt Chi.'])
  })

  test('a malformed track is ignored, never thrown on', () => {
    const broken = { ...track, progressQ: new Int32Array(3) } as StoryTrack
    const stories = buildRaceStories({ ...input, track: broken })
    assert.equal(stories.hasTrack, false)
    assert.equal(buildRaceStories({ ...input, track: {} as StoryTrack }).hasTrack, false)
  })
})

describe('buildRaceStories: robustness and determinism', () => {
  test('a race with no losers known: no report, awards still work, the text says so', () => {
    const input = race([
      ...['2', '3', '4'].map((target, index) => ev('ROCKET_HIT', 600 + index * 60, '1', target, {})),
    ], { loserIds: undefined, chaos: null })
    const stories = buildRaceStories(input)
    assert.equal(stories.losersKnown, false)
    assert.deepEqual(stories.reports, [])
    assert.equal(stories.awards.find((award) => award.id === 'INCIDENT_MAKER')?.playerId, '1')
    assert.match(raceStoriesAsText(stories), /Chưa có danh sách vịt bị làm dzịt/)

    // Known, and nobody took a Scar (every loser shielded, nobody left to pass it to).
    const none = buildRaceStories(race([], { loserIds: [], chaos: { type: 'NORMAL', loserIds: ['5', '6'] }, shieldedIds: ['5', '6'] }))
    assert.equal(none.losersKnown, true)
    assert.deepEqual(none.reports, [])
    assert.match(raceStoriesAsText(none), /Không có vịt nào bị làm dzịt/)

    // Only the Chaos losers are known: they get the reports.
    const fallback = buildRaceStories(race([], { loserIds: null, chaos: { type: 'NORMAL', loserIds: ['6', '5'] } }))
    assert.deepEqual(fallback.reports.map((report) => report.playerId), ['5', '6'])
  })

  test('unknown event types, missing metadata and broken values never throw', () => {
    const junk = [
      ev('SOME_FUTURE_EVENT', 100, '6', '1', { anything: [1, 2, 3] }),
      ev('RIVER_EVENT_STARTED', 200, null, null, { kind: 'METEOR_SHOWER', effects: 'oops' }),
      ev('RIVER_EVENT_STARTED', 210, null, null, {}),
      ev('RIVER_EVENT_BEAT', 220, '6', null, { kind: 'UFO', beat: 'SWAP' }),
      ev('RIVER_EVENT_BEAT', 230, null, null, { kind: 'TICKET_P0', beat: 'BLOW', value: 'NaN' }),
      ev('RIVER_EVENT_BEAT', 240, '6', '6', { kind: 'UFO', beat: 'SWAP', value: -0.5 }),
      ev('RIVER_EVENT_BEAT', 250, '6', null, { kind: 'NEW_KIND', beat: 'NEW_BEAT', value: 1 }),
      ev('HORN_USED', 260, '1', null, { targets: 'not-a-list' }),
      ev('HORN_USED', 270, null, null, { targets: [6, null, '6'] }),
      ev('ROCKET_HIT', 280, null, '6', {}),
      ev('BOOST_BROKEN', 290, '6', null, { fractionDenied: 'half' }),
      { raceId: '77', type: 'HAZARD_HIT', tick: 300, timestampWithinRaceMs: 5000, sourcePlayerId: '6', metadata: null },
      { type: 'ROCKET_HIT' },
      null,
      { raceId: '77', type: 'CHAOS_RESOLVED', tick: 1, timestampWithinRaceMs: 1, metadata: { loserPlayerIds: ['1'] } },
    ] as unknown as RaceEvent[]
    const input = race([], { events: [...junk, ...finishes()] })
    const stories = buildRaceStories(input)
    const report = stories.reports.find((entry) => entry.playerId === '6')!
    // The hits with a known shape are still told; the rest is skipped.
    assert.deepEqual(report.timeline.map((line) => line.text), ['Trúng tên lửa của một vịt chưa rõ.', 'Đâm vào chướng ngại vật.'])
    assert.equal(report.suspect, null)
    assert.doesNotMatch(raceStoriesAsText(stories), /undefined|NaN|\[object|[{}]/)

    assert.doesNotThrow(() => buildRaceStories({ raceId: 'x', events: [], players: [] }))
    assert.doesNotThrow(() => buildRaceStories({ raceId: 1, events: null as unknown as RaceEvent[], players: null as unknown as [], standings: null, loserIds: ['404'], chaos: { type: 'WHATEVER', loserIds: ['404'], groups: null } }))
    const lonely = buildRaceStories({ raceId: 1, events: [], players: [], loserIds: ['404'] })
    assert.equal(lonely.reports[0]!.name, 'Vịt #404')
    assert.equal(lonely.reports[0]!.cause, 'NO_EVIDENCE')
    assert.deepEqual(lonely.awards, [])
  })

  test('standings are derived from DUCK_FINISHED when none are given', () => {
    const report = reportOf(race([], { standings: [] }), '6')
    assert.equal(report.finalRank, 6)
    assert.equal(report.fieldSize, 6)
  })

  test('same input, same output: nothing random, nothing from the clock, input untouched', () => {
    const make = () => race([
      ev('ROCKET_HIT', 2460, '2', '6', {}),
      ev('HORN_USED', 1500, '3', null, { targets: ['6', '5'] }),
      ev('WILD_BANANA_HIT', 900, '1', '5', {}),
      beat('UFO', 'SWAP', 1788, '2', '5', 0.04),
    ])
    const input = make()
    const snapshot = JSON.stringify(input)
    const first = buildRaceStories(input)
    const second = buildRaceStories(input)
    assert.deepEqual(first, second)
    assert.equal(JSON.stringify(first), JSON.stringify(buildRaceStories(make())))
    assert.equal(JSON.stringify(input), snapshot)
    assert.equal(raceStoriesAsText(first), raceStoriesAsText(second))

    // Copy variants follow the race id: two reports of one race never share a line, and every race id
    // picks from the same documented set.
    assert.notEqual(first.reports[0]!.conclusion, first.reports[1]!.conclusion)
    const conclusions = new Set<string>()
    for (let raceId = 1; raceId <= 40; raceId += 1) {
      const stories = buildRaceStories({ ...make(), raceId })
      assert.deepEqual(stories, buildRaceStories({ ...make(), raceId }))
      conclusions.add(stories.reports.find((entry) => entry.playerId === '6')!.conclusion)
    }
    assert.ok(conclusions.size >= 2 && conclusions.size <= 4, `variants seen: ${conclusions.size}`)

    const source = readFileSync(new URL('../src/race/race-stories.ts', import.meta.url), 'utf8')
    assert.doesNotMatch(source, /Math\.random|Date\.now|new Date|performance\.now/)
  })

  test('formatStoryTime is mm:ss', () => {
    assert.equal(formatStoryTime(0), '00:00')
    assert.equal(formatStoryTime(41_999), '00:41')
    assert.equal(formatStoryTime(75_000), '01:15')
    assert.equal(formatStoryTime(Number.NaN), '00:00')
  })
})
