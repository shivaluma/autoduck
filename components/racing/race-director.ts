/**
 * The race canvas's broadcast director, without Phaser: what the danger zone looks like over time
 * (`DangerTracker`), where the camera should be (`RaceDirector`) and how the deciding crossing is paced
 * (`DecidingMoment`). `race-director-view.ts` draws it.
 *
 * Presentation only: everything here reads duck positions and the Chaos card, and nothing feeds back into
 * the simulation or the result. It is also causal: every decision comes from the race as it stands on this
 * frame (order, gaps, pace). Nothing reads a recorded finish, so a replay shows exactly what a live race
 * would, and the camera cannot give a result away early.
 */
import {
  crossingsToSettle, cutLine, dangerOutlook, dangerZone, groupStandings, halfUp, settlesWithRivalFirst,
  type ChaosSetup, type DangerDuel, type DangerOutlook, type DangerZone, type GroupStanding, type RankedDuck,
} from '@/src/race/danger-zone'

// ---------------------------------------------------------------------------------------------------------
// Hysteresis for the losing set

export interface StabilizerOptions {
  /** A duck gets at most one pop in this time. */
  popCooldownMs?: number
  /** At most this many pops within `burstWindowMs`; further changes still apply, without a pop. */
  burstLimit?: number
  burstWindowMs?: number
}

/**
 * Debounces who is shown as losing: a duck's membership follows the raw set only once the change has held
 * for `holdMs`, so two ducks trading places every few frames don't flicker, and pops are rate-limited so a
 * reshuffle of the whole field (a river event) doesn't spray callouts.
 */
export class DangerStabilizer {
  /** 1 while the duck is shown as losing. */
  readonly stable: Uint8Array
  /** Ducks whose shown state changed in the last `update` (the first `changedCount` entries). */
  readonly changed: Int16Array
  /** For each entry of `changed`: 1 when the change gets a pop. */
  readonly popped: Uint8Array
  changedCount = 0
  private readonly pendingSince: Float64Array
  private readonly lastPopAt: Float64Array
  private readonly recentPops: Float64Array
  private recentCursor = 0
  private readonly popCooldownMs: number
  private readonly burstWindowMs: number

  constructor(count: number, options: StabilizerOptions = {}) {
    this.stable = new Uint8Array(count)
    this.changed = new Int16Array(count)
    this.popped = new Uint8Array(count)
    this.pendingSince = new Float64Array(count).fill(-1)
    this.lastPopAt = new Float64Array(count).fill(-Infinity)
    this.recentPops = new Float64Array(Math.max(1, options.burstLimit ?? 4)).fill(-Infinity)
    this.popCooldownMs = options.popCooldownMs ?? 2500
    this.burstWindowMs = options.burstWindowMs ?? 1500
  }

  /** Adopts `raw` at once, without changes or pops (the first frame, a seek). */
  reset(raw: Uint8Array) {
    this.stable.set(raw)
    this.pendingSince.fill(-1)
    this.changedCount = 0
  }

  /** Returns how many ducks changed their shown state. */
  update(nowMs: number, raw: Uint8Array, holdMs: number): number {
    this.changedCount = 0
    for (let index = 0; index < this.stable.length; index += 1) {
      if (raw[index] === this.stable[index]) {
        this.pendingSince[index] = -1
        continue
      }
      if (this.pendingSince[index]! < 0) {
        this.pendingSince[index] = nowMs
        if (holdMs > 0) continue
      }
      if (nowMs - this.pendingSince[index]! < holdMs) continue
      this.stable[index] = raw[index]!
      this.pendingSince[index] = -1
      // The oldest of the last `burstLimit` pops sits at the cursor: a pop is allowed once it has aged out.
      const pop = nowMs - this.lastPopAt[index]! >= this.popCooldownMs && nowMs - this.recentPops[this.recentCursor]! >= this.burstWindowMs
      if (pop) {
        this.lastPopAt[index] = nowMs
        this.recentPops[this.recentCursor] = nowMs
        this.recentCursor = (this.recentCursor + 1) % this.recentPops.length
      }
      this.changed[this.changedCount] = index
      this.popped[this.changedCount] = pop ? 1 : 0
      this.changedCount += 1
    }
    return this.changedCount
  }
}

// ---------------------------------------------------------------------------------------------------------
// Tracking the danger zone through a race

export const ROLE_LOSER = 1
export const ROLE_BUBBLE = 2
/** In a duel close enough to matter right now. */
export const ROLE_DUEL = 4
/** In the camera's cut-line frame. */
export const ROLE_FOCUS = 8

/** Nothing is marked before the leader has gone this far: off the line the order is only the ids'. */
export const DANGER_ARM_PROGRESS = 0.04
/**
 * Half-way round, the order says little about the result. Until the leader reaches the final stretch the
 * zone is a quiet line on the leaderboard; from `from` on, the ducks in it are named and marked (and the
 * camera goes to them, `CAMERA.focusFrom`). A rewind (ROLLBACK) has to take the leader under `release` to undo it.
 */
export const EMPHASIS = { from: 0.74, release: 0.68 } as const
/** Hold before a change of the losing set is shown. */
export const DANGER_HOLD_MS = 350
/** The hold while a river event is throwing ducks around (UFO swaps, a rollback). */
export const DANGER_TURBULENT_HOLD_MS = 1100

export const SHOWDOWN = {
  /** Progress of the duel's leading duck from which a showdown can start. */
  fromProgress: 0.86,
  /**
   * Under this progress of the duel's leading duck a running showdown stops being one (a rollback took the
   * field back out of the final stretch): a close gap alone does not keep it.
   */
  keepProgress: 0.8,
  /** Gap (share of the track) under which a duel starts a showdown, and over which it stops being one. */
  enterGap: 0.03,
  keepGap: 0.06,
  enterAfterMs: 300,
  exitAfterMs: 1500,
  /** Most ducks named on the plate, and how long a new set of them must hold before the plate changes. */
  maxContenders: 4,
  contendersHoldMs: 600,
} as const

/** Under this time between the deciding duck and the next one, the finish is a photo finish. */
export const PHOTO_FINISH_MS = 150

/** With more losers than this still racing, the camera frames the closest duels instead of all of them. */
const COMPACT_LOSERS = 4
/** Another duel takes over as the closest one only when its gap is under this share of the current one's. */
const DUEL_SWITCH_RATIO = 0.7

export interface TrackerDuck { playerId: string; progress: number; rank: number }

export interface TrackerUpdate {
  /** Adopt the state at once: no hold, no pops, no "just settled" (the first frame, a seek). */
  snap?: boolean
  holdMs?: number
}

/**
 * Follows the danger zone of one race: the raw losers for the current order, the debounced set that is
 * shown, the duels with their live gaps, whether the result is settled, and whether the finish is a showdown.
 * Steady frames allocate nothing: the zone is recomputed only when the order or the finished count changes.
 */
export class DangerTracker {
  readonly setup: ChaosSetup | null
  /** Official (non-ghost) ducks; every per-duck array is indexed like this list. */
  readonly ids: readonly string[]
  readonly indexOf: ReadonlyMap<string, number>
  /** Duck indices in raw standings order (the first `count` entries). */
  readonly order: Int16Array
  /** 1-based official rank per duck (ghosts don't count). */
  readonly rank: Int16Array
  readonly progress: Float32Array
  readonly role: Uint8Array
  readonly stabilizer: DangerStabilizer
  count = 0
  finished = 0
  zone: DangerZone | null = null
  outlook: DangerOutlook | null = null
  groups: GroupStanding[] = []
  /** Where the HUD draws its cut line, for the shown losing set. */
  line: { after: number; side: 'above' | 'below' } | null = null
  settled = false
  /** False until the leader has passed `DANGER_ARM_PROGRESS`: nobody is shown as losing yet. */
  armed = false
  /** The final stretch has begun (`EMPHASIS`): the zone is named and marked, not just a line. */
  emphasis = false
  /** Progress of the duck in front. */
  leader = 0
  /**
   * If the racers come home in the order they are in now, `decider` is the duck whose crossing leaves
   * nothing to decide and `rival` the duck right behind it (-1 without one); `rivalAlsoSettles` says the
   * result is settled just the same when the rival gets there first. Examined only once the front racer is
   * past `DECIDING.watchFrom`. A projection of the present order: the tracker never knows who will cross.
   */
  decider = -1
  rival = -1
  rivalAlsoSettles = false
  showdown = false
  /**
   * The duel the show is about, and its gap: the closest one, held until another is clearly closer
   * (`DUEL_SWITCH_RATIO`) so the camera doesn't hunt between two duels of about the same gap.
   */
  closestDuel: DangerDuel | null = null
  closestGap = Infinity
  /** Ducks named by the showdown plate, in a fixed order (their index) so names don't trade places. */
  contenders: number[] = []
  // What the last update changed.
  orderChanged = false
  shownChanged = false
  justSettled = false
  showdownChanged = false
  emphasisChanged = false

  private readonly rawLoser: Uint8Array
  private readonly noLoser: Uint8Array
  private readonly nextOrder: Int16Array
  private readonly duelAhead: Int16Array
  private readonly duelBehind: Int16Array
  private readonly ranked: RankedDuck[] = []
  private started = false
  private watching = false
  private showdownSince = -1
  private showdownLostSince = -1
  private contendersKey = 0
  private pendingKey = 0
  private pendingSince = 0
  private primaryAhead = -1
  private primaryBehind = -1
  private secondDuel: DangerDuel | null = null

  constructor(setup: ChaosSetup | null, playerIds: readonly string[], options: StabilizerOptions = {}) {
    this.setup = setup
    this.ids = [...playerIds]
    this.indexOf = new Map(this.ids.map((playerId, index) => [playerId, index] as const))
    const size = this.ids.length
    this.order = new Int16Array(size)
    this.nextOrder = new Int16Array(size)
    this.rank = new Int16Array(size)
    this.progress = new Float32Array(size)
    this.role = new Uint8Array(size)
    this.rawLoser = new Uint8Array(size)
    this.noLoser = new Uint8Array(size)
    this.duelAhead = new Int16Array(size)
    this.duelBehind = new Int16Array(size)
    this.stabilizer = new DangerStabilizer(size, options)
  }

  /** True while the shown losing set includes this duck. */
  isLoser(index: number) {
    return this.stabilizer.stable[index] === 1
  }

  /** `ducks` in any order; ghosts and unknown ids are skipped. Official ranks follow the engine's `rank`. */
  update(nowMs: number, ducks: readonly TrackerDuck[], options: TrackerUpdate = {}) {
    const snap = options.snap === true || !this.started
    this.orderChanged = false
    this.shownChanged = false
    this.justSettled = false
    this.showdownChanged = false
    this.emphasisChanged = false

    // Official order: the engine's ranks with the ghosts taken out. The array's own order means nothing
    // (the engine shuffles it by seed): ducks are keyed by player id and put in rank order by an insertion pass.
    let count = 0
    let previousRank = -Infinity
    let sorted = true
    let leader = 0
    for (let at = 0; at < ducks.length; at += 1) {
      const duck = ducks[at]!
      const index = this.indexOf.get(duck.playerId)
      if (index === undefined) continue
      this.progress[index] = duck.progress
      if (duck.progress > leader) leader = duck.progress
      this.rank[index] = duck.rank
      if (duck.rank < previousRank) sorted = false
      previousRank = duck.rank
      this.nextOrder[count] = index
      count += 1
    }
    if (!sorted) {
      for (let at = 1; at < count; at += 1) {
        const index = this.nextOrder[at]!
        let slot = at - 1
        while (slot >= 0 && this.rank[this.nextOrder[slot]!]! > this.rank[index]!) {
          this.nextOrder[slot + 1] = this.nextOrder[slot]!
          slot -= 1
        }
        this.nextOrder[slot + 1] = index
      }
    }
    let finished = 0
    while (finished < count && this.progress[this.nextOrder[finished]!]! >= 1) finished += 1
    let changed = !this.started || count !== this.count || finished !== this.finished
    for (let at = 0; at < count && !changed; at += 1) changed = this.nextOrder[at] !== this.order[at]
    const finishedChanged = !this.started || finished !== this.finished || count !== this.count
    // The next crossing starts to matter when the front racer nears the line: look again as it gets there.
    const watching = finished < count && this.progress[this.nextOrder[finished]!]! >= DECIDING.watchFrom - 1e-6
    if (watching !== this.watching) changed = true
    this.watching = watching
    this.started = true
    this.leader = leader
    const emphasis = snap ? leader >= EMPHASIS.from : this.emphasis ? leader >= EMPHASIS.release : leader >= EMPHASIS.from
    this.emphasisChanged = emphasis !== this.emphasis
    this.emphasis = emphasis
    for (let at = 0; at < count; at += 1) this.rank[this.nextOrder[at]!] = at + 1

    if (changed) {
      this.orderChanged = true
      this.order.set(this.nextOrder)
      this.count = count
      this.finished = finished
      this.recompute(finishedChanged)
    }

    const duelsChanged = this.refreshDuels()

    const wasSettled = this.settled
    this.settled = this.outlook?.settled === true
    this.justSettled = this.settled && !wasSettled && !snap

    const armed = this.zone !== null && (leader >= DANGER_ARM_PROGRESS || this.settled)
    const justArmed = armed && !this.armed
    this.armed = armed
    if (!armed) this.stabilizer.reset(this.noLoser)
    else if (snap || justArmed) this.stabilizer.reset(this.rawLoser)
    // Once nothing can change, the shown set is the final one right away.
    else if (this.stabilizer.update(nowMs, this.rawLoser, this.settled ? 0 : options.holdMs ?? DANGER_HOLD_MS) > 0) this.shownChanged = true
    if (justArmed) this.shownChanged = true
    if (snap || this.shownChanged || this.orderChanged || duelsChanged) this.refreshShown()

    this.updateShowdown(nowMs, snap)
  }

  /** Live gaps of the duels, and which one leads the show. Returns true when the leading pair changed. */
  private refreshDuels() {
    const duels = this.zone?.duels
    let best: DangerDuel | null = null
    let second: DangerDuel | null = null
    let held: DangerDuel | null = null
    if (duels) {
      for (let at = 0; at < duels.length; at += 1) {
        const duel = duels[at]!
        duel.gap = Math.max(0, this.progress[this.duelAhead[at]!]! - this.progress[this.duelBehind[at]!]!)
        if (this.duelAhead[at] === this.primaryAhead && this.duelBehind[at] === this.primaryBehind) held = duel
        if (!best || duel.gap < best.gap) {
          second = best
          best = duel
        } else if (!second || duel.gap < second.gap) {
          second = duel
        }
      }
    }
    // Keep the duel already on show unless another one is clearly closer.
    const primary = held && best && held !== best && best.gap >= held.gap * DUEL_SWITCH_RATIO ? held : best
    if (primary && primary !== best) second = best
    const previousSecond = this.secondDuel
    this.closestDuel = primary
    this.closestGap = primary ? primary.gap : Infinity
    this.secondDuel = second
    const ahead = primary ? this.indexOf.get(primary.aheadId)! : -1
    const behind = primary ? this.indexOf.get(primary.behindId)! : -1
    const changed = ahead !== this.primaryAhead || behind !== this.primaryBehind || previousSecond !== second
    this.primaryAhead = ahead
    this.primaryBehind = behind
    return changed
  }

  private recompute(finishedChanged: boolean) {
    this.ranked.length = this.count
    for (let at = 0; at < this.count; at += 1) {
      const index = this.order[at]!
      const entry = this.ranked[at] ?? (this.ranked[at] = { playerId: '', progress: 0 })
      entry.playerId = this.ids[index]!
      entry.progress = this.progress[index]!
    }
    this.zone = this.setup ? dangerZone(this.setup, this.ranked) : null
    this.rawLoser.fill(0)
    if (!this.zone || !this.setup) {
      this.outlook = null
      this.groups = []
      this.decider = -1
      this.rival = -1
      this.rivalAlsoSettles = false
      return
    }
    for (const playerId of this.zone.losers) this.rawLoser[this.indexOf.get(playerId)!] = 1
    for (let at = 0; at < this.zone.duels.length; at += 1) {
      this.duelAhead[at] = this.indexOf.get(this.zone.duels[at]!.aheadId)!
      this.duelBehind[at] = this.indexOf.get(this.zone.duels[at]!.behindId)!
    }
    if (finishedChanged || !this.outlook) this.outlook = dangerOutlook(this.setup, this.zone.order, this.finished)
    this.groups = groupStandings(this.setup, this.zone.order)
    this.decider = -1
    this.rival = -1
    this.rivalAlsoSettles = false
    if (!this.watching) return
    const crossings = crossingsToSettle(this.setup, this.zone.order, this.finished)
    if (crossings === null || crossings < 1) return
    const at = this.finished + crossings - 1
    if (at >= this.count) return
    this.decider = this.order[at]!
    this.rival = at + 1 < this.count ? this.order[at + 1]! : -1
    this.rivalAlsoSettles = settlesWithRivalFirst(this.setup, this.zone.order, this.finished, crossings)
  }

  /** Roles and the HUD cut line, from the shown losing set and the current duels. */
  private refreshShown() {
    this.role.fill(0)
    this.line = null
    const zone = this.zone
    if (!zone || !this.armed) return
    const shown: string[] = []
    let racingLosers = 0
    for (let at = 0; at < this.count; at += 1) {
      const index = this.order[at]!
      if (!this.isLoser(index)) continue
      this.role[index]! |= ROLE_LOSER
      shown.push(this.ids[index]!)
      if (this.progress[index]! < 1) racingLosers += 1
    }
    this.line = cutLine(zone.order, shown)
    // On the bubble: the ducks the closest duel would drop in. A card with groups has many duels; marking
    // every duck one overtake from losing would colour most of the board.
    // CONSTRUCTORS has no bubble to mark: every safe duck is simply the other team.
    if (this.closestDuel && !this.settled && this.setup?.type !== 'CONSTRUCTORS') {
      for (const playerId of this.closestDuel.enter) {
        const index = this.indexOf.get(playerId)!
        if (!this.isLoser(index)) this.role[index]! |= ROLE_BUBBLE
      }
    }
    // The camera's cut-line frame: a small losing set with its bubble, or the closest duels of a big one.
    const compact = racingLosers <= COMPACT_LOSERS
    if (compact) {
      for (let index = 0; index < this.role.length; index += 1) {
        if (this.role[index]! & (ROLE_LOSER | ROLE_BUBBLE) && this.progress[index]! < 1) this.role[index]! |= ROLE_FOCUS
      }
    }
    if (this.settled) return
    for (const duel of compact ? [this.closestDuel] : [this.closestDuel, this.secondDuel]) {
      if (!duel) continue
      this.role[this.indexOf.get(duel.aheadId)!]! |= ROLE_DUEL | ROLE_FOCUS
      this.role[this.indexOf.get(duel.behindId)!]! |= ROLE_DUEL | ROLE_FOCUS
    }
  }

  private updateShowdown(nowMs: number, snap: boolean) {
    const duel = this.closestDuel
    const lead = duel ? this.progress[this.indexOf.get(duel.aheadId)!]! : 0
    const eligible = this.armed && !this.settled && duel !== null && lead >= SHOWDOWN.fromProgress && this.closestGap <= SHOWDOWN.enterGap
    const keep = !this.settled && duel !== null && lead >= SHOWDOWN.keepProgress && this.closestGap <= SHOWDOWN.keepGap
    const before = this.showdown
    if (this.settled || !this.armed) {
      this.showdown = false
      this.showdownSince = -1
      this.showdownLostSince = -1
    } else if (!this.showdown) {
      if (!eligible) this.showdownSince = -1
      else if (this.showdownSince < 0) this.showdownSince = nowMs
      if (eligible && (snap || nowMs - this.showdownSince >= SHOWDOWN.enterAfterMs)) {
        this.showdown = true
        this.showdownLostSince = -1
      }
    } else if (keep) {
      this.showdownLostSince = -1
    } else {
      if (this.showdownLostSince < 0) this.showdownLostSince = nowMs
      if (nowMs - this.showdownLostSince >= SHOWDOWN.exitAfterMs) {
        this.showdown = false
        this.showdownSince = -1
      }
    }
    if (this.showdown !== before) this.showdownChanged = true
    if (!this.showdown) {
      if (this.contenders.length > 0) this.contenders = []
      this.contendersKey = 0
      this.pendingKey = 0
      return
    }
    // Contenders: the ducks of every duel inside the keep gap. A new set must hold before the plate changes.
    let key = 1
    for (let index = 0; index < this.ids.length; index += 1) {
      if (this.inCloseDuel(index)) key = (Math.imul(key, 31) + index + 1) | 0
    }
    // Between two duels (key 1: nobody) the plate keeps its names until the showdown ends.
    if (key === this.contendersKey || (key === 1 && this.contenders.length > 0)) {
      this.pendingKey = 0
      return
    }
    if (this.contenders.length > 0 && !snap) {
      if (key !== this.pendingKey) {
        this.pendingKey = key
        this.pendingSince = nowMs
        return
      }
      if (nowMs - this.pendingSince < SHOWDOWN.contendersHoldMs) return
    }
    this.contendersKey = key
    this.pendingKey = 0
    this.contenders = []
    for (let index = 0; index < this.ids.length && this.contenders.length < SHOWDOWN.maxContenders; index += 1) {
      if (this.inCloseDuel(index)) this.contenders.push(index)
    }
    this.showdownChanged = true
  }

  private inCloseDuel(index: number) {
    const duels = this.zone?.duels
    if (!duels) return false
    for (let at = 0; at < duels.length; at += 1) {
      if (duels[at]!.gap <= SHOWDOWN.keepGap && (this.duelAhead[at] === index || this.duelBehind[at] === index)) return true
    }
    return false
  }

  /** The first duck of the order that is still racing, or -1. */
  nextToFinish() {
    return this.finished < this.count ? this.order[this.finished]! : -1
  }
}

// ---------------------------------------------------------------------------------------------------------
// The deciding crossing

export const DECIDING = {
  /** Progress of the front racer from which the next crossing is examined. */
  watchFrom: 0.9,
  /** The camera goes to the two front racers this long before a crossing that would settle the result. */
  cameraLeadSeconds: 1.6,
  /** With the rival further behind than this, the deciding duck is taken to get there first. */
  sureGapSeconds: 0.5,
  /** Slow motion: how long before the crossing it starts, and the playback speed it reaches. */
  photo: { leadSeconds: 0.55, scale: 0.3 },
  clear: { leadSeconds: 0.3, scale: 0.55 },
  /** Share of the lead spent easing down to the scale. */
  easeIn: 0.35,
  /** Slow motion never runs longer than this (wall clock): a duck knocked back on the line does not stall the race. */
  maxSlowMs: 2500,
} as const

/**
 * Playback speed for a crossing expected in `etaSeconds`: 1 until the lead, then eased down to the
 * profile's scale. A pure function of the time left as estimated now.
 */
export function decidingTimeScale(etaSeconds: number, photo: boolean): number {
  const profile = photo ? DECIDING.photo : DECIDING.clear
  if (!(etaSeconds < profile.leadSeconds)) return 1
  const into = (profile.leadSeconds - Math.max(0, etaSeconds)) / (profile.leadSeconds * DECIDING.easeIn)
  return into >= 1 ? profile.scale : 1 + (profile.scale - 1) * smooth(into)
}

/** Time for a duck to cover `remainingProgress` at `progressPerSecond`, in seconds; null when it is not moving forward. */
export function etaSeconds(remainingProgress: number, progressPerSecond: number): number | null {
  if (!(progressPerSecond > 0) || !(remainingProgress >= 0)) return null
  return remainingProgress / progressPerSecond
}

export interface DecidingInput {
  /** The zone is shown and the result is still open. */
  open: boolean
  /** `DangerTracker.decider` exists, and `DangerTracker.rivalAlsoSettles`. */
  settles: boolean
  rivalAlsoSettles: boolean
  /** Estimated time to the line of the deciding duck and of its rival, from their progress and pace now. */
  eta: number | null
  rivalEta: number | null
}

/**
 * The moment before a crossing that would settle the result, found from the present alone: with the
 * racers in the order they are in now, the deciding duck is about to cross (and the duck right behind it
 * is either too far back to get there first, or settles the result just the same). It tells the camera to
 * go to the two ducks (`spot`) and gives a playback speed (`scale`) that a timeline the viewer owns may
 * apply; a live race ignores the scale.
 *
 * It can be wrong, like any commentator: a duck may be hit on the line, or a third one may come through.
 * Then the slow motion simply ends (the order changes, or the cap runs out).
 */
export class DecidingMoment {
  scale = 1
  spot = false
  /** The two crossings are expected within `PHOTO_FINISH_MS` of each other. */
  photo = false
  private locked: 'photo' | 'clear' | null = null
  private slowSince = -1
  private spent = false

  reset() {
    this.scale = 1
    this.spot = false
    this.photo = false
    this.locked = null
    this.slowSince = -1
    this.spent = false
  }

  update(nowMs: number, input: DecidingInput) {
    const { eta, rivalEta } = input
    const gap = eta !== null && rivalEta !== null ? rivalEta - eta : null
    const decisive = input.open && eta !== null && input.settles
      && (input.rivalAlsoSettles || gap === null || gap > DECIDING.sureGapSeconds)
    if (!decisive || eta === null) {
      // Settled, or no longer the moment: full speed at once. A new moment may slow down again.
      const spent = this.spent && input.open
      this.reset()
      this.spent = spent
      return
    }
    this.spot = eta <= DECIDING.cameraLeadSeconds
    this.photo = gap !== null && gap * 1000 < PHOTO_FINISH_MS
    if (this.locked === null) {
      if (this.photo && eta <= DECIDING.photo.leadSeconds) this.locked = 'photo'
      else if (eta <= DECIDING.clear.leadSeconds) this.locked = 'clear'
    } else if (eta > DECIDING.photo.leadSeconds * 2) {
      // The duck was thrown back from the line: not this crossing after all.
      this.locked = null
      this.slowSince = -1
      this.scale = 1
    }
    if (this.locked === null || this.spent) {
      this.scale = 1
      return
    }
    if (this.slowSince < 0) this.slowSince = nowMs
    if (nowMs - this.slowSince > DECIDING.maxSlowMs) {
      this.spent = true
      this.scale = 1
      return
    }
    // Only ever slower while the moment lasts: a noisy estimate must not make the picture pump.
    this.scale = Math.min(this.scale, decidingTimeScale(eta, this.locked === 'photo'))
  }
}

function smooth(value: number) {
  const t = Math.max(0, Math.min(1, value))
  return t * t * (3 - 2 * t)
}

// ---------------------------------------------------------------------------------------------------------
// The camera

export type ShotKind = 'pack' | 'cutline' | 'event' | 'river' | 'showdown' | 'decider' | 'settled'

export const CAMERA = {
  zoomMin: 0.6,
  /** The pack shot stays wide however tight the pack is; the cut-line frame may come this close. */
  packZoomMax: 0.9,
  zoomMax: 1.08,
  riverZoomMin: 0.5,
  riverZoomMax: 0.74,
  showdownZoomMax: 1.24,
  eventZoomMax: 1.12,
  reducedMotionZoom: 0.8,
  /** World pixels kept around the framed ducks (names, markers, room to swim into). */
  padX: 380,
  padY: 250,
  /** A duck further than this from the pack's middle (from the duel, for the cut-line frame) is left out of the frame. */
  packReach: 1500,
  focusReach: 950,
  /**
   * Leader progress over which the frame moves from the whole pack to the cut line: the final stretch.
   * Before it the order is close to noise, so the camera does not pick a fight to follow.
   */
  focusFrom: EMPHASIS.from,
  focusFull: 0.84,
  focusShare: 0.85,
  /** Progress of the framed ducks' front runner over which the finish line itself comes into the frame. */
  finishFrom: 0.88,
  finishFull: 0.95,
  /** During a river event's warning the frame leans this far towards the ducks it has marked. */
  markPull: 0.6,
  /** Time constants of the camera's exponential smoothing. */
  positionMs: 420,
  zoomMs: 620,
  tightPositionMs: 300,
  tightZoomMs: 460,
  focusBlendMs: 700,
  /** An event shot runs at least this long, at most `eventMaxMs`, and the next one waits `eventCooldownMs`. */
  eventMinMs: 900,
  eventMaxMs: 2000,
  eventCooldownMs: 1500,
  /** A more important event may replace the current shot once it has run this long. */
  eventReplaceAfterMs: 450,
  /** An event on a duck outside the cut-line frame pulls the camera by its relevance; under this it is ignored. */
  eventMinRelevance: 0.25,
  eventPull: 0.8,
  eventBoxX: 260,
  eventBoxY: 160,
} as const

export interface DirectorOptions {
  count: number
  viewWidth: number
  viewHeight: number
  /** Screen pixels on the right covered by the HUD: the shot is composed in what is left. */
  safeRight?: number
  reducedMotion?: boolean
}

interface Box { minX: number; maxX: number; minY: number; maxY: number }

const emptyBox = (): Box => ({ minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity })

/**
 * Importance-scored framing. The canvas writes duck positions and roles; `update` moves `camX`, `camY`
 * (the world point shown at the centre of the safe area) and `camZoom` smoothly towards the shot:
 *
 * - the whole pack until the final stretch, then the cut-line frame (the shown losers, the bubble, the
 *   closest duels), and in the last seconds the finish line with them;
 * - only ducks still racing: a duck that is home is out of the picture;
 * - wide for a river event (leaning towards the ducks its warning marks) unless the racers are on the
 *   line, tight for the showdown and the deciding crossing;
 * - event shots (a rocket hit...) with a minimum duration and a cooldown, pulled by how much the duck
 *   matters to the cut line.
 */
export class RaceDirector {
  readonly x: Float32Array
  readonly y: Float32Array
  readonly progress: Float32Array
  /** ROLE_* bits per duck; ghosts and unknown ducks stay 0. */
  readonly role: Uint8Array
  camX = 0
  camY = 0
  camZoom = 1
  shot: ShotKind = 'pack'
  /** A river event is announced or running. */
  riverActive = false
  showdown = false
  settled = false
  /** False when the Chaos card is unknown: the frame stays on the pack. */
  hasZone = false
  /** How far the frame has moved from the pack (0) to the cut line (1). */
  focusAmount = 0
  /** The finish line's middle in world pixels; NaN when the canvas has not said. */
  finishX = Number.NaN
  finishY = Number.NaN
  /** How far the finish line has come into the frame (0..1). */
  finishAmount = 0
  /** How much of a river event's pull-back applies (0..1): it lets go as the racers reach the line. */
  riverAmount = 0

  private readonly count: number
  private readonly viewWidth: number
  private readonly viewHeight: number
  private readonly reducedMotion: boolean
  private eventIndex = -1
  private eventStartedAt = 0
  private eventUntil = 0
  private eventPriority = 0
  private eventCooldownUntil = 0
  private spotA = -1
  private spotB = -1
  private spotUntil = 0
  private readonly marked: Uint8Array
  private markUntil = 0
  private primed = false
  private readonly wide = emptyBox()
  private readonly focus = emptyBox()
  private readonly box = emptyBox()
  private readonly markBox = emptyBox()

  constructor(options: DirectorOptions) {
    this.count = options.count
    this.viewWidth = Math.max(1, options.viewWidth - (options.safeRight ?? 0))
    this.viewHeight = options.viewHeight
    this.reducedMotion = options.reducedMotion === true
    this.x = new Float32Array(options.count)
    this.y = new Float32Array(options.count)
    this.progress = new Float32Array(options.count)
    this.role = new Uint8Array(options.count)
    this.marked = new Uint8Array(options.count)
  }

  /** A river event's warning has marked this duck (a MARK beat): the wide shot leans towards it until `untilMs`. */
  mark(untilMs: number, index: number) {
    if (index < 0 || index >= this.count) return
    if (untilMs > this.markUntil) this.markUntil = untilMs
    this.marked[index] = 1
  }

  clearMarks() {
    if (this.markUntil === 0) return
    this.markUntil = 0
    this.marked.fill(0)
  }

  /**
   * Drops everything chosen for a moment of the race: the event shot and its cooldown, the spotlight, the
   * marks. A seek calls it before the destination is applied, so no deadline set at the old position (they
   * are wall-clock times) can pull the frame to a duck that means nothing where the race now is. What
   * follows from the race itself (roles, showdown, river state, the blends) is written again by the caller.
   */
  resetTransient() {
    this.eventIndex = -1
    this.eventStartedAt = 0
    this.eventUntil = 0
    this.eventPriority = 0
    this.eventCooldownUntil = 0
    this.spotA = -1
    this.spotB = -1
    this.spotUntil = 0
    this.clearMarks()
  }

  /**
   * Asks for a shot of one duck. Refused during a river event, a showdown or another shot's minimum
   * duration, and while the last shot's cooldown runs; a higher `priority` may take over a running shot.
   */
  requestEvent(nowMs: number, index: number, durationMs: number, priority = 1): boolean {
    if (index < 0 || index >= this.count || this.reducedMotion || this.riverActive || this.showdown || nowMs < this.spotUntil) return false
    if (this.eventRelevance(index) < CAMERA.eventMinRelevance) return false
    const running = this.eventIndex >= 0 && nowMs < this.eventUntil
    if (running) {
      if (index === this.eventIndex) {
        this.eventUntil = Math.min(this.eventStartedAt + CAMERA.eventMaxMs, Math.max(this.eventUntil, nowMs + durationMs))
        this.eventPriority = Math.max(this.eventPriority, priority)
        return true
      }
      if (priority <= this.eventPriority || nowMs - this.eventStartedAt < CAMERA.eventReplaceAfterMs) return false
    } else if (nowMs < this.eventCooldownUntil) {
      return false
    }
    this.eventIndex = index
    this.eventStartedAt = nowMs
    this.eventUntil = nowMs + Math.min(CAMERA.eventMaxMs, Math.max(CAMERA.eventMinMs, durationMs))
    this.eventPriority = priority
    return true
  }

  /** How much a duck matters to the frame right now: 1 in the cut-line frame, less the further the frame has left the pack. */
  private eventRelevance(index: number) {
    return (this.role[index]! & ROLE_FOCUS) !== 0 || !this.hasZone ? 1 : 1 - this.focusAmount
  }

  /** Holds the frame on one or two ducks until `untilMs` (the deciding crossing). */
  spotlight(untilMs: number, first: number, second = -1) {
    this.spotA = first
    this.spotB = second
    this.spotUntil = untilMs
  }

  /** The duck of the running event shot, or -1. */
  eventTarget(nowMs: number) {
    return this.eventIndex >= 0 && nowMs < this.eventUntil ? this.eventIndex : -1
  }

  update(nowMs: number, deltaMs: number, snap = false) {
    const { wide, focus, box } = this
    let racing = 0
    let leader = 0
    for (let index = 0; index < this.count; index += 1) {
      if (this.progress[index]! > leader) leader = this.progress[index]!
      if (this.progress[index]! < 1) racing += 1
    }
    // Ducks that are home are out of the picture, unless nobody is left to show.
    const everyone = racing === 0
    resetBox(wide)
    resetBox(focus)
    // Where the action is: the ducks still racing, and the duel at the cut line.
    let packX = 0
    let packY = 0
    let packCount = 0
    let duelX = 0
    let duelY = 0
    let duelCount = 0
    for (let index = 0; index < this.count; index += 1) {
      if (!everyone && this.progress[index]! >= 1) continue
      packX += this.x[index]!
      packY += this.y[index]!
      packCount += 1
      if (!(this.role[index]! & ROLE_DUEL)) continue
      duelX += this.x[index]!
      duelY += this.y[index]!
      duelCount += 1
    }
    if (packCount === 0) return
    packX /= packCount
    packY /= packCount
    if (duelCount > 0) {
      duelX /= duelCount
      duelY /= duelCount
    }
    // The boxes leave out a duck far from the action (a straggler half a river behind): framing it would
    // shrink everyone else to dots. The canvas points at it with an edge arrow instead.
    let wideSumX = 0
    let wideSumY = 0
    let wideCount = 0
    let focusSumX = 0
    let focusSumY = 0
    let focusCount = 0
    let wideFront = 0
    let focusFront = 0
    for (let index = 0; index < this.count; index += 1) {
      if (!everyone && this.progress[index]! >= 1) continue
      const x = this.x[index]!
      const y = this.y[index]!
      const progress = this.progress[index]!
      if (within(x - packX, y - packY, CAMERA.packReach)) {
        grow(wide, x, y)
        wideSumX += x
        wideSumY += y
        wideCount += 1
        if (progress > wideFront) wideFront = progress
      }
      const role = this.role[index]!
      if (!(role & ROLE_FOCUS)) continue
      if (duelCount > 0 && !(role & ROLE_DUEL) && !within(x - duelX, y - duelY, CAMERA.focusReach)) continue
      grow(focus, x, y)
      focusSumX += x
      focusSumY += y
      focusCount += 1
      if (progress > focusFront) focusFront = progress
    }
    if (wideCount === 0) {
      // Two groups far apart, nobody near the middle: the shot is the middle.
      grow(wide, packX, packY)
      wideSumX = packX
      wideSumY = packY
      wideCount = 1
    }

    // A river event pulls the frame back to the whole pack, except in the last seconds: with the racers
    // on the line, the finish is the picture (an event in the final stretch must not hide who gets home).
    const closing = everyone ? 0 : smooth((wideFront - CAMERA.finishFrom) / (CAMERA.finishFull - CAMERA.finishFrom))
    const river = this.riverActive ? 1 - closing : 0
    this.riverAmount = snap || !this.primed ? river : this.riverAmount + (river - this.riverAmount) * ease(deltaMs, CAMERA.focusBlendMs)
    const riverAmount = this.riverAmount

    // How far the frame has moved from the pack to the cut line.
    let wanted = 0
    if (this.hasZone && focusCount > 0) {
      wanted = (this.showdown ? 1 : this.settled ? 0.9 : CAMERA.focusShare * smooth((leader - CAMERA.focusFrom) / (CAMERA.focusFull - CAMERA.focusFrom))) * (1 - river)
    }
    this.focusAmount = snap || !this.primed ? wanted : this.focusAmount + (wanted - this.focusAmount) * ease(deltaMs, CAMERA.focusBlendMs)
    const amount = focusCount > 0 ? this.focusAmount : 0

    // Without a focus duck its box is empty (infinite): the frame is the pack's.
    const target = focusCount > 0 ? focus : wide
    box.minX = mix(wide.minX, target.minX, amount)
    box.maxX = mix(wide.maxX, target.maxX, amount)
    box.minY = mix(wide.minY, target.minY, amount)
    box.maxY = mix(wide.maxY, target.maxY, amount)
    let anchorX = wideSumX / wideCount
    let anchorY = wideSumY / wideCount
    if (focusCount > 0) {
      const toX = duelCount > 0 ? duelX : focusSumX / focusCount
      const toY = duelCount > 0 ? duelY : focusSumY / focusCount
      anchorX = mix(anchorX, toX, amount)
      anchorY = mix(anchorY, toY, amount)
    }

    // The last seconds: the line the framed ducks are about to cross is part of the picture.
    const front = everyone ? 0 : mix(wideFront, focusCount > 0 ? focusFront : wideFront, amount)
    const finishWanted = Number.isFinite(this.finishX) ? smooth((front - CAMERA.finishFrom) / (CAMERA.finishFull - CAMERA.finishFrom)) * (1 - river) : 0
    this.finishAmount = snap || !this.primed ? finishWanted : this.finishAmount + (finishWanted - this.finishAmount) * ease(deltaMs, CAMERA.focusBlendMs)
    if (this.finishAmount > 0.001) include(box, this.finishX, this.finishY, this.finishAmount)

    let zoomMin: number = mix(CAMERA.zoomMin, CAMERA.riverZoomMin, riverAmount)
    let zoomMax: number = mix(this.showdown ? CAMERA.showdownZoomMax : mix(CAMERA.packZoomMax, CAMERA.zoomMax, amount), CAMERA.riverZoomMax, riverAmount)

    // A river event's warning: lean towards the ducks it has marked, without leaving the pack.
    if (this.markUntil > 0) {
      if (nowMs >= this.markUntil || !this.riverActive) {
        this.clearMarks()
      } else {
        const markBox = this.markBox
        resetBox(markBox)
        for (let index = 0; index < this.count; index += 1) {
          if (this.marked[index] && (everyone || this.progress[index]! < 1)) grow(markBox, this.x[index]!, this.y[index]!)
        }
        if (markBox.minX <= markBox.maxX) {
          box.minX = mix(box.minX, markBox.minX, CAMERA.markPull)
          box.maxX = mix(box.maxX, markBox.maxX, CAMERA.markPull)
          box.minY = mix(box.minY, markBox.minY, CAMERA.markPull)
          box.maxY = mix(box.maxY, markBox.maxY, CAMERA.markPull)
          anchorX = mix(anchorX, (markBox.minX + markBox.maxX) / 2, CAMERA.markPull)
          anchorY = mix(anchorY, (markBox.minY + markBox.maxY) / 2, CAMERA.markPull)
          zoomMax = CAMERA.packZoomMax
        }
      }
    }
    let shot: ShotKind = river > 0.5 ? 'river' : this.showdown ? 'showdown' : this.settled && amount > 0.4 ? 'settled' : amount > 0.4 ? 'cutline' : 'pack'
    let tight = this.showdown && river < 0.5

    // An event shot: pulled towards the duck by how much it matters to the cut line.
    if (this.eventIndex >= 0) {
      if (nowMs >= this.eventUntil) {
        this.eventIndex = -1
        this.eventCooldownUntil = nowMs + CAMERA.eventCooldownMs
      } else if (!this.riverActive && !this.showdown && nowMs >= this.spotUntil) {
        const relevance = this.eventRelevance(this.eventIndex)
        if (relevance >= CAMERA.eventMinRelevance) {
          const pull = relevance * CAMERA.eventPull
          const x = this.x[this.eventIndex]!
          const y = this.y[this.eventIndex]!
          box.minX = mix(box.minX, x - CAMERA.eventBoxX / 2, pull)
          box.maxX = mix(box.maxX, x + CAMERA.eventBoxX / 2, pull)
          box.minY = mix(box.minY, y - CAMERA.eventBoxY / 2, pull)
          box.maxY = mix(box.maxY, y + CAMERA.eventBoxY / 2, pull)
          anchorX = mix(anchorX, x, pull)
          anchorY = mix(anchorY, y, pull)
          zoomMax = Math.max(zoomMax, CAMERA.eventZoomMax)
          shot = 'event'
        }
      }
    }

    // The deciding crossing: the two ducks it is between.
    if (nowMs < this.spotUntil && this.spotA >= 0) {
      resetBox(box)
      grow(box, this.x[this.spotA]!, this.y[this.spotA]!)
      if (this.spotB >= 0) grow(box, this.x[this.spotB]!, this.y[this.spotB]!)
      anchorX = (box.minX + box.maxX) / 2
      anchorY = (box.minY + box.maxY) / 2
      // The line they are racing for, when it is close enough to share the frame.
      if (Number.isFinite(this.finishX) && within(this.finishX - anchorX, this.finishY - anchorY, CAMERA.padX * 2)) grow(box, this.finishX, this.finishY)
      zoomMin = CAMERA.zoomMin
      zoomMax = CAMERA.showdownZoomMax
      shot = 'decider'
      tight = true
    }

    let zoom = Math.min(this.viewWidth / (box.maxX - box.minX + CAMERA.padX), this.viewHeight / (box.maxY - box.minY + CAMERA.padY))
    zoom = Math.max(zoomMin, Math.min(zoomMax, zoom))
    if (this.reducedMotion) zoom = CAMERA.reducedMotionZoom
    // A frame too big for the widest shot stays on its anchor (the duels) instead of its middle.
    const targetX = centre(box.minX, box.maxX, CAMERA.padX, this.viewWidth / zoom, anchorX)
    const targetY = centre(box.minY, box.maxY, CAMERA.padY, this.viewHeight / zoom, anchorY)
    this.shot = shot

    if (snap || !this.primed) {
      this.primed = true
      this.camX = targetX
      this.camY = targetY
      this.camZoom = zoom
      return
    }
    const move = ease(deltaMs, tight ? CAMERA.tightPositionMs : CAMERA.positionMs)
    this.camX += (targetX - this.camX) * move
    this.camY += (targetY - this.camY) * move
    this.camZoom += (zoom - this.camZoom) * ease(deltaMs, tight ? CAMERA.tightZoomMs : CAMERA.zoomMs)
  }
}

function resetBox(box: Box) {
  box.minX = Infinity
  box.maxX = -Infinity
  box.minY = Infinity
  box.maxY = -Infinity
}

function grow(box: Box, x: number, y: number) {
  if (x < box.minX) box.minX = x
  if (x > box.maxX) box.maxX = x
  if (y < box.minY) box.minY = y
  if (y > box.maxY) box.maxY = y
}

/** Grows the box towards a point by `amount` (1: the point is inside). */
function include(box: Box, x: number, y: number, amount: number) {
  if (x < box.minX) box.minX = mix(box.minX, x, amount)
  if (x > box.maxX) box.maxX = mix(box.maxX, x, amount)
  if (y < box.minY) box.minY = mix(box.minY, y, amount)
  if (y > box.maxY) box.maxY = mix(box.maxY, y, amount)
}

const mix = (from: number, to: number, amount: number) => from + (to - from) * amount

/** Exponential smoothing factor for a frame of `deltaMs` with time constant `tauMs` (frame-rate independent). */
const ease = (deltaMs: number, tauMs: number) => 1 - Math.exp(-Math.max(0, deltaMs) / tauMs)

const within = (dx: number, dy: number, reach: number) => dx * dx + dy * dy <= reach * reach

/**
 * The view's centre for a frame `min..max`: its middle while it fits; when it is too big, as close to the
 * anchor as keeps the view inside the frame; and on the anchor itself once the frame is half again as big
 * as the view (showing more of an empty river helps nobody).
 */
function centre(min: number, max: number, pad: number, view: number, anchor: number) {
  const middle = (min + max) / 2
  const overflow = max - min + pad - view
  if (overflow <= 0) return middle
  const inside = Math.max(middle - overflow / 2, Math.min(middle + overflow / 2, anchor))
  return mix(inside, anchor, smooth(overflow / (view * 0.5)))
}

// ---------------------------------------------------------------------------------------------------------
// Off-screen indicators

export interface EdgePlacement { x: number; y: number; angle: number; offscreen: boolean }

/**
 * Where an indicator for a point at screen (`sx`, `sy`) goes: clamped into the inset frame, with the
 * angle (radians) pointing from the frame's centre out to the point. `offscreen` is false while the point
 * is inside the frame.
 */
export function edgePlacement(sx: number, sy: number, left: number, top: number, right: number, bottom: number, out: EdgePlacement): EdgePlacement {
  out.offscreen = sx < left || sx > right || sy < top || sy > bottom
  out.x = Math.max(left, Math.min(right, sx))
  out.y = Math.max(top, Math.min(bottom, sy))
  out.angle = Math.atan2(sy - (top + bottom) / 2, sx - (left + right) / 2)
  return out
}

// ---------------------------------------------------------------------------------------------------------
// Copy (Vietnamese, short)

export const TEAM_COLORS = [0xfb923c, 0x38bdf8] as const
export const TEAM_NAMES = ['CAM', 'XANH'] as const
export const PAIR_COLORS = [0xfb923c, 0x38bdf8, 0xa3e635, 0xf472b6, 0xfacc15, 0xc084fc, 0x2dd4bf, 0xf87171] as const

/** "A", "B", ... for DUO pairs. */
export const pairLetter = (index: number) => String.fromCharCode(65 + (index % 26))

export function shortName(name: string, max = 12) {
  const trimmed = name.trim()
  return [...trimmed].length > max ? `${[...trimmed].slice(0, max - 1).join('')}…` : trimmed
}

/** "A, B và C". */
export function joinNames(names: readonly string[]) {
  if (names.length <= 1) return names[0] ?? ''
  return `${names.slice(0, -1).join(', ')} và ${names[names.length - 1]}`
}

/**
 * The card's danger zone in one HUD line. Everything the canvas says about the zone is about race position
 * under the week's card: who ends up with a Scar is decided after the race, by Season meta (Shields, Luật rừng).
 */
export function cardRuleLine(setup: ChaosSetup, count: number, wantedName = 'Wanted'): string {
  switch (setup.type) {
    case 'NORMAL': return 'Nguy hiểm: 2 vịt về cuối'
    case 'REVERSE': return 'Nguy hiểm: 2 vịt về ĐẦU'
    case 'TRIPLE_ELIMINATION': return 'Nguy hiểm: 3 vịt về cuối'
    case 'CUT_LINE': return `Nguy hiểm: nửa dưới (${count - halfUp(count)} vịt)`
    case 'DUO': return 'Nguy hiểm: cặp TB tệ nhất'
    case 'CONSTRUCTORS': return 'Nguy hiểm: đội TB tệ hơn'
    case 'BOUNTY_HUNT': return `🎯 ${shortName(wantedName, 10)} phải vào top ${halfUp(count)}`
  }
}

/** Under the zone's names, and on the verdict: position only. */
export const DANGER_ZONE_NOTE = 'Theo vị trí · Khiên, Luật rừng tính sau'
export const DANGER_ZONE_QUIET = 'Tạm tính theo vị trí · còn xa đích'
export const VERDICT_TITLE = 'CHỐT VÙNG NGUY HIỂM'

export interface DangerLineInput {
  setup: ChaosSetup
  /** Shown losers' names, in standings order. */
  loserNames: readonly string[]
  settled: boolean
  /** Indices into `setup.groups` of the groups that are losing right now. */
  losingGroups: readonly number[]
}

/** The HUD's compact "who is in the danger zone right now" line. */
export function dangerLine(input: DangerLineInput): string {
  const head = input.settled ? 'CHỐT VÙNG NGUY HIỂM' : 'VÙNG NGUY HIỂM'
  const { setup, loserNames, losingGroups } = input
  if (loserNames.length === 0) return `${head}: —`
  if (setup.type === 'CONSTRUCTORS') {
    if (losingGroups.length === 2) return `${head}: CẢ 2 ĐỘI (hoà)`
    if (losingGroups.length === 1) return `${head}: ĐỘI ${TEAM_NAMES[losingGroups[0]!] ?? ''} (${loserNames.length} vịt)`
  }
  if (loserNames.length > 4) return `${head}: ${loserNames.length} vịt`
  return `${head}: ${loserNames.map((name) => shortName(name, 10)).join(', ')}`
}

/** The showdown plate's question. `wantedInDuel`: BOUNTY_HUNT's Wanted is one of the ducks fighting. */
export function showdownTitle(setup: ChaosSetup, wantedInDuel = false): string {
  switch (setup.type) {
    case 'DUO': return 'CẶP NÀO DÍNH?'
    case 'CONSTRUCTORS': return 'ĐỘI NÀO DÍNH?'
    case 'BOUNTY_HUNT': return wantedInDuel ? 'WANTED THOÁT KHÔNG?' : 'AI THOÁT?'
    default: return 'AI THOÁT?'
  }
}

/** The verdict plate's names line. */
export function verdictNames(input: DangerLineInput): string {
  const { setup, loserNames, losingGroups } = input
  if (setup.type === 'CONSTRUCTORS' && losingGroups.length === 2) return 'HOÀ: CẢ 2 ĐỘI'
  if (setup.type === 'CONSTRUCTORS' && losingGroups.length === 1) return `ĐỘI ${TEAM_NAMES[losingGroups[0]!] ?? ''}`
  if (loserNames.length > 5) return `${loserNames.length} VỊT`
  return joinNames(loserNames.map((name) => shortName(name, 12)))
}
