/**
 * Live danger zone: the ducks this week's Chaos card would name as its losers if the race ended now.
 *
 * It is race position under the card and nothing more. Who ends up with a Scar is decided after the race
 * by Season meta (Season Shields, Luật rừng: `crates/server/src/season3/resolve.rs`), which this module
 * knows nothing about; whatever shows the zone must label it as position, not as the Scar.
 *
 * A pure port of the Chaos rules in `crates/race-core/src/chaos.rs` (the source of truth), plus what a
 * viewer needs around them: the duels that would change the losing set, the ducks on the bubble, and
 * whether the losing set can still change. Presentation only: nothing here feeds the simulation, and
 * every function works from the order it is given, never from a recorded result.
 *
 * The order every function takes is the raw standings order: non-ghost ducks, best first, finished ducks
 * by finish and the rest by progress (the engine's `currentRank`). Rank is the index + 1.
 */

export const CHAOS_CARD_TYPES = ['NORMAL', 'REVERSE', 'DUO', 'TRIPLE_ELIMINATION', 'CUT_LINE', 'CONSTRUCTORS', 'BOUNTY_HUNT'] as const
export type ChaosCardType = typeof CHAOS_CARD_TYPES[number]

/** A Chaos card with everything its rule reads (`ChaosPreparedState`). */
export interface ChaosSetup {
  type: ChaosCardType
  /** DUO pairs or the two CONSTRUCTORS teams; empty for the other cards. */
  groups: readonly (readonly string[])[]
  /** BOUNTY_HUNT's Wanted duck. */
  targetPlayerId: string | null
}

const isStringArray = (value: unknown): value is string[] => Array.isArray(value) && value.every((entry) => typeof entry === 'string')

/**
 * Reads a chaos config (`RaceConfig.chaosConfig`, or just the card's type) into a setup. Returns null when
 * the type is unknown or the card needs groups or a target that are not there (an old replay that only
 * knows the type): the caller then shows nothing instead of guessing.
 */
export function readChaosSetup(input: unknown): ChaosSetup | null {
  const record = typeof input === 'string' ? { type: input } : input
  if (!record || typeof record !== 'object') return null
  const { type, groups, targetPlayerId } = record as { type?: unknown; groups?: unknown; targetPlayerId?: unknown }
  if (typeof type !== 'string' || !(CHAOS_CARD_TYPES as readonly string[]).includes(type)) return null
  const card = type as ChaosCardType
  if (card === 'DUO' || card === 'CONSTRUCTORS') {
    if (!Array.isArray(groups) || !groups.every(isStringArray)) return null
    if (card === 'DUO' ? groups.length === 0 : groups.length !== 2) return null
    return { type: card, groups: groups.map((group) => [...group]), targetPlayerId: null }
  }
  if (card === 'BOUNTY_HUNT') {
    if (typeof targetPlayerId !== 'string' || !targetPlayerId) return null
    return { type: card, groups: [], targetPlayerId }
  }
  return { type: card, groups: [], targetPlayerId: null }
}

/** `Math.ceil(length / 2)`: the Top 50% cut of CUT_LINE and BOUNTY_HUNT. */
export const halfUp = (length: number) => Math.ceil(length / 2)

interface GroupScore { group: readonly string[]; total: number; average: number; worst: number; best: number; tieOrder: number }

function scoreGroups(groups: readonly (readonly string[])[], rankByPlayer: ReadonlyMap<string, number>): GroupScore[] | null {
  const scores: GroupScore[] = []
  for (let tieOrder = 0; tieOrder < groups.length; tieOrder += 1) {
    const group = groups[tieOrder]!
    const ranks: number[] = []
    for (const playerId of group) {
      const rank = rankByPlayer.get(playerId)
      if (rank === undefined) return null
      ranks.push(rank)
    }
    const total = ranks.reduce((sum, rank) => sum + rank, 0)
    // An empty custom group scores NaN / -Infinity / +Infinity, exactly as the TS rule the engine ports.
    scores.push({ group, total, average: total / group.length, worst: Math.max(...ranks), best: Math.min(...ranks), tieOrder })
  }
  return scores
}

/**
 * `resolve_chaos_rule`: the card's losers for raw standings `order` (best first), in the engine's order.
 * Null wherever the engine's rule errors: fewer than two ducks, a duck twice, missing groups or target,
 * or a group member or target outside the ranking.
 */
export function resolveChaosLosers(setup: ChaosSetup, order: readonly string[]): string[] | null {
  const count = order.length
  if (count < 2) return null
  const rankByPlayer = new Map<string, number>()
  for (let index = 0; index < count; index += 1) rankByPlayer.set(order[index]!, index + 1)
  if (rankByPlayer.size !== count) return null

  switch (setup.type) {
    case 'NORMAL':
      return order.slice(-2)
    case 'REVERSE':
      // The reversed standings' last two: raw second, then raw first.
      return [order[1]!, order[0]!]
    case 'TRIPLE_ELIMINATION':
      return order.slice(-3)
    case 'CUT_LINE':
      return order.slice(halfUp(count))
    case 'DUO': {
      if (setup.groups.length === 0) return null
      const scores = scoreGroups(setup.groups, rankByPlayer)
      if (!scores) return null
      // Worst average first; ties by the worst member, then the best member, then the draw order.
      scores.sort((left, right) => right.average - left.average || right.worst - left.worst || right.best - left.best || left.tieOrder - right.tieOrder)
      return [...scores[0]!.group]
    }
    case 'CONSTRUCTORS': {
      if (setup.groups.length !== 2) return null
      const scores = scoreGroups(setup.groups, rankByPlayer)
      if (!scores) return null
      const [first, second] = scores as [GroupScore, GroupScore]
      // Equal averages: both teams lose. A NaN average is never equal and never greater, so team 2 loses.
      const losing = first.average === second.average ? [first.group, second.group] : first.average > second.average ? [first.group] : [second.group]
      return order.filter((playerId) => losing.some((group) => group.includes(playerId)))
    }
    case 'BOUNTY_HUNT': {
      const wantedRank = setup.targetPlayerId === null ? undefined : rankByPlayer.get(setup.targetPlayerId)
      if (wantedRank === undefined) return null
      // Wanted inside the Top 50%: the raw bottom two lose. Otherwise Wanted and everyone behind.
      return wantedRank <= halfUp(count) ? order.slice(-2) : order.slice(wantedRank - 1)
    }
  }
}

// ---------------------------------------------------------------------------------------------------------
// Duels and the bubble

/** Two neighbours in the order, both still racing, whose swap would change the losing set. */
export interface DangerDuel {
  aheadId: string
  behindId: string
  /** `ahead.progress - behind.progress` (0..1 of the track); 0 when the caller gave no progress. */
  gap: number
  /** Ducks that would start losing if `behind` got past `ahead`. */
  enter: string[]
  /** Ducks that would stop losing. */
  escape: string[]
}

/** A safe duck one overtake away from losing. */
export interface BubbleDuck {
  playerId: string
  /** The smallest gap of a duel that would drop it in. */
  gap: number
  /** The duck it would trade with: a loser that escapes through that duel, else the other duck of the duel. */
  rivalId: string
}

export interface DangerZone {
  /** The order the zone was computed for. */
  order: string[]
  /** Who would lose if the race ended now, in the engine's order. */
  losers: string[]
  /** Duels, closest first. */
  duels: DangerDuel[]
  /** Safe ducks one overtake away from losing, closest first. */
  bubble: BubbleDuck[]
}

/** A duck in the raw standings order. A duck is finished once its progress reaches 1. */
export interface RankedDuck { playerId: string; progress: number }

const isFinished = (duck: RankedDuck) => duck.progress >= 1

/** How many ducks at the front of `ducks` have finished (finished ducks always lead the order). */
export function finishedCount(ducks: readonly RankedDuck[]): number {
  let count = 0
  while (count < ducks.length && isFinished(ducks[count]!)) count += 1
  return count
}

/**
 * The danger zone for ducks in raw standings order: the losers right now, and every single overtake between
 * two racing neighbours that would change them. Null when the card cannot be resolved for these ducks.
 */
export function dangerZone(setup: ChaosSetup, ducks: readonly RankedDuck[]): DangerZone | null {
  const order = ducks.map((duck) => duck.playerId)
  const losers = resolveChaosLosers(setup, order)
  if (!losers) return null
  const loserSet = new Set(losers)
  const duels: DangerDuel[] = []
  const swapped = [...order]
  for (let index = finishedCount(ducks); index + 1 < order.length; index += 1) {
    swapped[index] = order[index + 1]!
    swapped[index + 1] = order[index]!
    const after = resolveChaosLosers(setup, swapped)
    swapped[index] = order[index]!
    swapped[index + 1] = order[index + 1]!
    if (!after) continue
    const afterSet = new Set(after)
    const enter = after.filter((playerId) => !loserSet.has(playerId))
    const escape = losers.filter((playerId) => !afterSet.has(playerId))
    if (enter.length === 0 && escape.length === 0) continue
    duels.push({ aheadId: order[index]!, behindId: order[index + 1]!, gap: Math.max(0, ducks[index]!.progress - ducks[index + 1]!.progress), enter, escape })
  }
  duels.sort((left, right) => left.gap - right.gap)
  return { order, losers, duels, bubble: bubbleOf(duels) }
}

/** The bubble of a duel list that is sorted closest first. */
export function bubbleOf(duels: readonly DangerDuel[]): BubbleDuck[] {
  const bubble: BubbleDuck[] = []
  for (const duel of duels) {
    for (const playerId of duel.enter) {
      if (bubble.some((entry) => entry.playerId === playerId)) continue
      const rivalId = duel.escape[0] ?? (duel.aheadId === playerId ? duel.behindId : duel.aheadId)
      bubble.push({ playerId, gap: duel.gap, rivalId })
    }
  }
  return bubble
}

/**
 * Where the HUD draws its cut line: after `after` rows of the order, with the danger rows on `side`.
 * Null when the losers are not one block at either end of the order (DUO, CONSTRUCTORS).
 */
export function cutLine(order: readonly string[], losers: readonly string[]): { after: number; side: 'above' | 'below' } | null {
  const count = losers.length
  if (count === 0 || count >= order.length) return null
  const loserSet = new Set(losers)
  if (order.slice(-count).every((playerId) => loserSet.has(playerId))) return { after: order.length - count, side: 'below' }
  if (order.slice(0, count).every((playerId) => loserSet.has(playerId))) return { after: count, side: 'above' }
  return null
}

// ---------------------------------------------------------------------------------------------------------
// Can the losing set still change?

export interface DangerOutlook {
  /** Lose whatever happens from here. */
  certain: string[]
  /** Could still lose (includes `certain`). */
  possible: string[]
  /** True once the losing set can no longer change: `possible` equals `certain`. */
  settled: boolean
  /** False when the answer is a safe over-estimate (many ducks still racing under DUO). */
  exact: boolean
}

/** The most racing ducks whose finishing orders are tried one by one (6! = 720 orders). */
const EXHAUSTIVE_LIMIT = 6

/**
 * What can still happen once the first `finished` ducks of `order` are home: they keep their places, the
 * rest can still finish in any order. Null when the card cannot be resolved. With at most
 * `exhaustiveLimit` ducks racing every finishing order is tried; above it each card has its own rule.
 */
export function dangerOutlook(setup: ChaosSetup, order: readonly string[], finished: number, exhaustiveLimit = EXHAUSTIVE_LIMIT): DangerOutlook | null {
  const count = order.length
  const now = resolveChaosLosers(setup, order)
  if (!now) return null
  const done = Math.max(0, Math.min(count, Math.floor(finished)))
  const racing = count - done
  if (racing <= 1) return { certain: [...now], possible: [...now], settled: true, exact: true }
  if (racing <= exhaustiveLimit) return exhaustiveOutlook(setup, order, done)
  const same = (): DangerOutlook => ({ certain: [...now], possible: [...now], settled: true, exact: true })

  const racers = order.slice(done)
  const open = (certain: string[]): DangerOutlook => ({ certain, possible: unique([...certain, ...racers]), settled: false, exact: true })
  switch (setup.type) {
    // The losing places are the last ones: every racer takes one once there are no more racers than
    // losing places; until then any racer can still take one or miss them.
    case 'NORMAL':
    case 'TRIPLE_ELIMINATION':
    case 'CUT_LINE':
      return racing <= now.length ? same() : open([])
    case 'REVERSE':
      return done >= 2 ? same() : open(order.slice(0, done))
    case 'BOUNTY_HUNT': {
      const wanted = setup.targetPlayerId!
      const wantedIndex = order.indexOf(wanted)
      // Wanted finished outside the Top 50%: Wanted and everyone behind lose, in whatever order they come in.
      if (wantedIndex < done) return wantedIndex + 1 > halfUp(count) || racing <= 2 ? same() : open([])
      // The Top 50% is already full: Wanted loses for sure, with whoever finishes behind.
      return open(done >= halfUp(count) ? [wanted] : [])
    }
    case 'CONSTRUCTORS': {
      const [first, second] = setup.groups as [readonly string[], readonly string[]]
      const everyoneOnATeam = first.length + second.length === count && new Set([...first, ...second]).size === count
      if (!everyoneOnATeam) return { certain: [], possible: [...order], settled: false, exact: false }
      // Team 1's rank total runs over every value between its racers taking the best and the worst places
      // left; team 2 has the rest, so "team 1 has the worse average" is monotonic in that total.
      const firstSet = new Set(first)
      let fixed = 0
      let racersOnFirst = 0
      for (let index = 0; index < count; index += 1) {
        if (!firstSet.has(order[index]!)) continue
        if (index < done) fixed += index + 1
        else racersOnFirst += 1
      }
      let low = fixed
      let high = fixed
      for (let slot = 0; slot < racersOnFirst; slot += 1) {
        low += done + 1 + slot
        high += count - slot
      }
      const everyTotal = (count * (count + 1)) / 2
      const lead = (total: number) => total / first.length - (everyTotal - total) / second.length
      if (low === high || lead(low) > 0 || lead(high) < 0) return same()
      // Still open; a team that at best ties loses either way.
      const doomed = lead(low) === 0 ? firstSet : lead(high) === 0 ? new Set(second) : null
      return { certain: doomed ? order.filter((playerId) => doomed.has(playerId)) : [], possible: [...order], settled: false, exact: true }
    }
    case 'DUO':
      return { certain: [], possible: [...order], settled: false, exact: false }
  }
}

function unique(ids: string[]) {
  return [...new Set(ids)]
}

function exhaustiveOutlook(setup: ChaosSetup, order: readonly string[], done: number): DangerOutlook | null {
  const working = [...order]
  const hits = new Map<string, number>()
  let outcomes = 0
  let failed = false
  const visit = (from: number) => {
    if (failed) return
    if (from >= working.length - 1) {
      const losers = resolveChaosLosers(setup, working)
      if (!losers) {
        failed = true
        return
      }
      outcomes += 1
      for (const playerId of losers) hits.set(playerId, (hits.get(playerId) ?? 0) + 1)
      return
    }
    for (let index = from; index < working.length; index += 1) {
      const held = working[from]!
      working[from] = working[index]!
      working[index] = held
      visit(from + 1)
      working[index] = working[from]!
      working[from] = held
    }
  }
  visit(done)
  if (failed || outcomes === 0) return null
  const possible = order.filter((playerId) => hits.has(playerId))
  const certain = possible.filter((playerId) => hits.get(playerId) === outcomes)
  return { certain, possible, settled: certain.length === possible.length, exact: true }
}

/**
 * How many more crossings settle the result if the racers come home in the order they are in now (1: the
 * next one does; 0: it is settled already). Null when the card cannot be resolved. It projects the order as
 * it stands, so an overtake changes the answer; nothing here, or anywhere on screen, reads a recorded result.
 */
export function crossingsToSettle(setup: ChaosSetup, order: readonly string[], finished: number): number | null {
  const limit = projectionLimit(setup)
  for (let done = Math.max(0, finished); done <= order.length; done += 1) {
    const outlook = dangerOutlook(setup, order, done, limit)
    if (!outlook) return null
    if (outlook.settled) return done - finished
  }
  return order.length - finished
}

/**
 * The crossing `crossings` from now settles the result when the duck at `finished + crossings - 1` makes it.
 * Does it also settle when the duck right behind gets there first instead?
 */
export function settlesWithRivalFirst(setup: ChaosSetup, order: readonly string[], finished: number, crossings: number): boolean {
  const at = finished + crossings - 1
  if (crossings < 1 || at + 1 >= order.length) return false
  const swapped = [...order]
  swapped[at] = order[at + 1]!
  swapped[at + 1] = order[at]!
  return dangerOutlook(setup, swapped, finished + crossings, projectionLimit(setup))?.settled === true
}

/**
 * The projection runs on every change of order near the line, so it uses each card's own rule (they are
 * exact) instead of trying every finishing order; DUO has no such rule and tries them for a few racers.
 */
const projectionLimit = (setup: ChaosSetup) => (setup.type === 'DUO' ? 5 : 0)

// ---------------------------------------------------------------------------------------------------------
// Groups (DUO pairs, CONSTRUCTORS teams)

export interface GroupStanding {
  /** Index into `setup.groups`. */
  index: number
  members: readonly string[]
  /** Average rank right now (lower is better). */
  average: number
  losing: boolean
}

/** Every group's average rank for `order`, in `setup.groups` order. Empty for cards without groups. */
export function groupStandings(setup: ChaosSetup, order: readonly string[]): GroupStanding[] {
  if (setup.groups.length === 0) return []
  const rankByPlayer = new Map(order.map((playerId, index) => [playerId, index + 1] as const))
  const scores = scoreGroups(setup.groups, rankByPlayer)
  const losers = resolveChaosLosers(setup, order)
  if (!scores || !losers) return []
  const loserSet = new Set(losers)
  return scores.map((score) => ({
    index: score.tieOrder,
    members: score.group,
    average: score.average,
    losing: score.group.length > 0 && score.group.every((playerId) => loserSet.has(playerId)),
  }))
}
