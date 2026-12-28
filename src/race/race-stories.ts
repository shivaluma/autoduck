/**
 * Race stories: the "biên bản sự cố" (incident report) of each duck that was "làm dzịt", and the awards
 * of the race. Pure and deterministic: no clock, no randomness, no I/O. Every line comes from a recorded
 * engine event, from a sample of the recorded track, or from the race's own config/standings; when there
 * is no evidence the report says so instead of inventing a cause.
 *
 * Inputs the race page already has:
 * - the engine event stream (meta events such as CHAOS_RESOLVED are ignored if they are passed in);
 * - players (ghost ducks flagged) and the official standings;
 * - who got the Scar, the Chaos card's own losers and who used a Season Shield, when known;
 * - optionally the decoded DTRK track. Claims marked "track" below are made only with it.
 *
 * Event shapes are read as recorded by the Rust engine (S3.17) plus the S3.18 river events of
 * docs/2027/06-race-mechanics.md (RIVER_EVENT_BEAT). Unknown event types and missing metadata are skipped.
 *
 * Who is who in the recorded events (checked against a stored race):
 *   ROCKET_HIT, MINI_ROCKET_HIT, BANANA_HIT, WILD_BANANA_HIT   source = attacker, target = victim
 *   HORN_USED, WILD_HORN_USED                                  source = attacker, metadata.targets = victims
 *   BOOST_BROKEN, ITEM_SILENCED                                source = victim, target = attacker
 *   MOMENTUM_STOLEN                                            source = thief, target = victim
 *   GUARD_SURGE, BUBBLE_POPPED, SHOCK_ABSORBER_PROC            source = defender, target = attacker
 *   HAZARD_HIT                                                 source = the duck that hit it
 */
import type { RaceEvent } from '@/src/engine/protocol'
import { META_EVENT_TYPES } from './event-vocab'

// ─────────────────────────────────────────────────────────────────────────────
// Thresholds (documented for the awards row; change them here only)

export const STORY_THRESHOLDS = {
  /** At most this many lines per incident report. */
  timelineMax: 5,
  /** Follow-up sentences printed after an incident's own sentence. */
  extrasMax: 2,
  /** A river event's push or drag below this share of speed is not worth a line. */
  riverEffectMin: 0.03,
  /** An incident lighter than this never reaches the timeline. */
  incidentMinWeight: 2,
  /** Track: ranks are compared just before a hit and this long after it. */
  rankWindowSeconds: 2.5,
  /** Track: the first seconds of a race do not count as "leading" (ranks are not settled yet). */
  leadWarmupSeconds: 3,
  /** Track: a loser's report mentions the lead from this many seconds. */
  leadLineMinSeconds: 3,
  /** Track: the conclusion becomes "led for N seconds" from here. */
  ledConclusionMinSeconds: 8,
  /** Award "Dẫn đầu … nhưng vẫn làm dzịt": seconds in first place. */
  ledButLostMinSeconds: 5,
  /** Award "Thoát chết trong gang tấc": finish-time margin to the nearest loser. */
  narrowEscapeMaxMarginMs: 500,
  /** Award "Thoát chết trong gang tấc" (track): still in the losing ranks when the leader reached this. */
  lateMarkProgress: 0.9,
  /** Award "Cú lội ngược dòng" (track): ranks are compared from when the leader reached this. */
  comebackMarkProgress: 0.75,
  comebackMinGain: 3,
  /** In a lobby of at most `smallLobby` ducks a comeback needs this many places. */
  comebackMinGainSmallLobby: 2,
  smallLobby: 5,
  /** Award "Vua va chạm": collisions, and how far above the lobby median. */
  collisionKingMin: 20,
  collisionKingMedianRatio: 1.25,
  /** Award "Nạn nhân của vật lý": setbacks received, and the lead over the next duck. */
  physicsVictimMin: 4,
  physicsVictimLead: 2,
  /** Award "Chuyên gia tạo sự cố production": attacks landed (strictly the most). */
  incidentMakerMin: 3,
  /** Award "Hưởng lợi nhiều nhất từ tai nạn người khác": boosts earned from others' trouble (strictly the most). */
  beneficiaryMin: 2,
  /** Award "Tường lửa": attacks blocked or dodged (strictly the most). */
  firewallMin: 3,
  /** Award "Reassign thần tốc": P0 ticket passed on with at most this much fuse left. */
  ticketDodgerMaxFuseSeconds: 1,
  maxAwards: 6,
  maxAwardsPerDuck: 2,
} as const

// ─────────────────────────────────────────────────────────────────────────────
// Public types

export interface StoryPlayer {
  playerId: string
  name: string
  /** Ghost ducks race but are not in the official standings: they can be a suspect, never a victim or a winner. */
  isGhost?: boolean
  /** Prep loadout, when known (used for "brought it, never used it"). */
  itemIds?: readonly string[]
}

export interface StoryStanding {
  playerId: string
  /** Official final rank, 1 = first across the line. */
  rank: number
  finishTimeMs?: number | null
}

export interface StoryChaos {
  /** Chaos card (NORMAL, REVERSE, DUO, …). Unknown or absent reads as NORMAL. */
  type?: string | null
  /** The card's own losers (CHAOS_RESOLVED.loserPlayerIds), before Season Shields. */
  loserIds?: readonly string[] | null
  /** DUO pairs / CONSTRUCTORS teams. */
  groups?: readonly (readonly string[])[] | null
}

/** The part of a decoded DTRK track the stories read (DecodedReplayTrack satisfies it). */
export interface StoryTrack {
  header: { ducks: readonly string[]; tickRate: number; q: { progress: number } }
  sampleCount: number
  firstTick: number
  lastTick: number
  /** Duck-major columns: index = duck * sampleCount + sample. */
  progressQ: ArrayLike<number>
  rank: ArrayLike<number>
}

export interface RaceStoriesInput {
  raceId: string | number
  events: readonly RaceEvent[]
  players: readonly StoryPlayer[]
  /** Official standings (no ghosts). Empty or absent: derived from DUCK_FINISHED. */
  standings?: readonly StoryStanding[] | null
  /** Ducks that were "làm dzịt" (got the Scar). null/undefined: fall back to the Chaos losers, else unknown. */
  loserIds?: readonly string[] | null
  chaos?: StoryChaos | null
  /** Ducks that used a Season Shield this race. */
  shieldedIds?: readonly string[] | null
  track?: StoryTrack | null
}

export type StoryEvidence = 'events' | 'track' | 'config'

export interface StoryLine {
  /** null for a whole-race fact (no single moment). */
  timeMs: number | null
  /** mm:ss, or '--:--' for a whole-race fact. */
  time: string
  text: string
  /** What the line rests on. 'track' lines (and rank changes inside any line) need the recorded track. */
  evidence: StoryEvidence
  tone: 'bad' | 'neutral' | 'good'
}

export type StoryCause =
  | 'ATTACK' | 'SELF' | 'TICKET' | 'RIVER' | 'PHYSICS' | 'LED' | 'NO_EVIDENCE'
  | 'REVERSE' | 'REVERSE_SELF' | 'TEAM' | 'PASS_DOWN'

export interface StoryExhibit {
  /** Item id, `HAZARD_<type>` or `RIVER_<kind>`: the UI maps it to art. */
  key: string
  label: string
}

export interface IncidentReport {
  playerId: string
  name: string
  finalRank: number | null
  fieldSize: number
  finishTimeMs: number | null
  /** "Về đích hạng 6/7 lúc 00:57." (null when the duck has no recorded finish). */
  finishLine: string | null
  /** The other duck that hurt this one most; only set when an event has it as source and this duck as target. */
  suspect: { playerId: string; name: string; isGhost: boolean; hits: number; /** What it used for its heaviest hit. */ weapon: StoryExhibit | null } | null
  /** Other ducks that also hit this one, heaviest first. */
  accomplices: Array<{ playerId: string; name: string }>
  /** True when the decisive incident was the duck's own doing (the UI shows "Chính chủ"). */
  selfInflicted: boolean
  exhibit: StoryExhibit | null
  timeline: StoryLine[]
  /** Facts without a moment that frame the case (team card, Scar passed down). */
  notes: string[]
  cause: StoryCause
  conclusion: string
  /** False when nothing recorded explains the result. */
  hasEvidence: boolean
}

export type StoryAwardId =
  | 'SELF_DESTRUCT' | 'NARROW_ESCAPE' | 'LED_BUT_LOST' | 'COMEBACK' | 'TICKET_DODGER' | 'READ_THE_DOCS'
  | 'INCIDENT_MAKER' | 'PHYSICS_VICTIM' | 'BENEFICIARY' | 'COLLISION_KING' | 'FIREWALL'

export interface StoryAward {
  id: StoryAwardId
  title: string
  playerId: string
  name: string
  /** The measured fact behind the award. */
  detail: string
  /** One dry line, picked from the race id. */
  quip: string
  evidence: StoryEvidence
}

export interface RaceStories {
  raceId: string
  /** False when neither the Scar holders nor the Chaos losers were given. */
  losersKnown: boolean
  hasTrack: boolean
  reports: IncidentReport[]
  awards: StoryAward[]
  /** Chaos losers saved by a Season Shield (no report: they were not "làm dzịt"). */
  shieldSaved: Array<{ playerId: string; name: string }>
}

// ─────────────────────────────────────────────────────────────────────────────
// Vocabulary

const ITEM_LABEL: Record<string, string> = {
  HOMING_ROCKET: 'Tên Lửa Tầm Nhiệt',
  MINI_ROCKET: 'Mini Rocket',
  BANANA: 'Vỏ Chuối',
  QUACK_HORN: 'Còi Quack',
  NITRO: 'Nitro',
  MINI_NITRO: 'Mini Nitro',
  PADDLE_BURST: 'Paddle Burst',
  DRAFT_FIN: 'Draft Fin',
  BUBBLE_SHIELD: 'Khiên Bong Bóng',
  MINI_BUBBLE: 'Mini Bubble',
  FEATHER: 'Lông Vũ',
  SHOCK_ABSORBER: 'Áo Chống Sốc',
  TAILWIND: 'Tailwind',
  SLIPSTREAM_MAGNET: 'Nam Châm Hút Tốc',
  IMMUNITY: 'trạng thái miễn nhiễm',
}

const HAZARD_LABEL: Record<string, string> = {
  ANCHOR: 'Mỏ Neo',
  WHIRLPOOL: 'Xoáy Nước',
  ICE_PATCH: 'Băng Trơn',
  STICKY_GOO: 'Vũng Keo',
}

const RIVER_LABEL: Record<string, string> = {
  FLASH_FLOOD: 'LŨ QUÉT',
  WHIRLPOOL: 'VỰC XOÁY',
  GUST: 'GIÓ LỐC',
  BREAD_RAIN: 'MƯA BÁNH MÌ',
  CROCODILE: 'CÁ SẤU SĂN MỒI',
  MOTHER_DUCK: 'VỊT MẸ ĐIỂM DANH',
  TICKET_P0: 'TICKET P0',
  QUACKEN: 'THỦY QUÁI QUẮC-KEN',
  UFO: 'ĐĨA BAY',
  ROLLBACK: 'ROLLBACK PRODUCTION',
}

/** Prep items whose use is one unmistakable event from the duck itself. */
const ITEM_USE_EVENT: Record<string, string> = {
  NITRO: 'NITRO_STARTED',
  PADDLE_BURST: 'PADDLE_BURST_STARTED',
  DRAFT_FIN: 'DRAFT_FIN_STARTED',
  HOMING_ROCKET: 'ROCKET_FIRED',
  BANANA: 'BANANA_DROPPED',
  QUACK_HORN: 'HORN_USED',
}

const itemLabel = (id: string) => ITEM_LABEL[id] ?? id
const hazardLabel = (type: string) => HAZARD_LABEL[type] ?? 'chướng ngại vật'
const riverLabel = (kind: string) => RIVER_LABEL[kind] ?? (kind || 'sự kiện dòng sông')

// ─────────────────────────────────────────────────────────────────────────────
// Small helpers

function num(value: unknown): number | null {
  const parsed = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN
  return Number.isFinite(parsed) ? parsed : null
}

function str(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : []
}

/** mm:ss from race milliseconds. */
export function formatStoryTime(ms: number): string {
  const seconds = Math.max(0, Math.floor((Number.isFinite(ms) ? ms : 0) / 1000))
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
}

/** 1.5 → "1.5", 2 → "2" (one decimal at most). */
function tenths(value: number): string {
  const rounded = Math.round(value * 10) / 10
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1)
}

/** A finish margin: "0.42s", or "0.001s" below a hundredth. */
function marginSeconds(ms: number): string {
  const seconds = Math.max(0, ms) / 1000
  return seconds < 0.01 ? `${Math.max(0.001, seconds).toFixed(3)}s` : `${seconds.toFixed(2)}s`
}

function percentChange(multiplier: number): string {
  const percent = Math.round((multiplier - 1) * 100)
  return `${percent > 0 ? '+' : ''}${percent}%`
}

/** FNV-1a (32 bit): the same race and key always pick the same copy variant. */
export function storyHash(text: string): number {
  let hash = 0x811c9dc5
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }
  return hash >>> 0
}

function pick<T>(variants: readonly T[], raceId: string, key: string): T {
  return variants[storyHash(`${raceId}:${key}`) % variants.length]!
}

function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? String(values[key]) : match))
}

function median(values: number[]): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((left, right) => left - right)
  const middle = sorted.length >> 1
  return sorted.length % 2 === 1 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2
}

// ─────────────────────────────────────────────────────────────────────────────
// Event stream

interface Ev {
  type: string
  tick: number
  ms: number
  src: string | null
  tgt: string | null
  meta: Record<string, unknown>
}

function readEvents(events: readonly RaceEvent[]): Ev[] {
  if (!Array.isArray(events)) return []
  const out: Array<Ev & { order: number }> = []
  events.forEach((raw, order) => {
    if (!raw || typeof raw !== 'object') return
    const type = str((raw as { type?: unknown }).type)
    if (!type || META_EVENT_TYPES.has(type)) return
    const meta = (raw as { metadata?: unknown }).metadata
    out.push({
      type,
      tick: num(raw.tick) ?? 0,
      ms: num(raw.timestampWithinRaceMs) ?? 0,
      src: str(raw.sourcePlayerId) || null,
      tgt: str(raw.targetPlayerId) || null,
      meta: meta && typeof meta === 'object' && !Array.isArray(meta) ? meta as Record<string, unknown> : {},
      order,
    })
  })
  // Stored engine events are already in tick order; the stable sort only guards a caller that mixed them.
  return out.sort((left, right) => left.tick - right.tick || left.order - right.order)
}

// ─────────────────────────────────────────────────────────────────────────────
// Track view (official ranks: ghosts are skipped)

interface TrackView {
  tickRate: number
  firstTick: number
  lastTick: number
  /** The official duck one place ahead at `tick`, or null (leading, or not on the track). */
  aheadOf(playerId: string, tick: number): string | null
  /** Progress `otherId` has over `playerId` at `tick`, as a share of the track; null once either has finished. */
  gapTo(playerId: string, otherId: string, tick: number): number | null
  rankAt(playerId: string, tick: number): number | null
  finishTick(playerId: string): number | null
  /** First tick at which the best official duck has reached `progress`. */
  markTick(progress: number): number | null
  /** Seconds in official first place before finishing, and the last tick of it. */
  lead(playerId: string): { seconds: number; lastTick: number } | null
  /** Start tick of the final unbroken stretch inside `inZone` that lasts to the duck's finish, or null. */
  zoneEntryTick(playerId: string, inZone: (rank: number) => boolean): number | null
}

function buildTrackView(track: StoryTrack | null | undefined, officialIds: ReadonlySet<string>): TrackView | null {
  try {
    if (!track || !track.header || !Array.isArray(track.header.ducks)) return null
    const ducks = track.header.ducks
    const sampleCount = Math.floor(track.sampleCount)
    const tickRate = Number(track.header.tickRate)
    const scale = Number(track.header.q?.progress)
    if (!(sampleCount > 1) || !(tickRate > 0) || !(scale > 0)) return null
    if (track.progressQ.length < ducks.length * sampleCount || track.rank.length < ducks.length * sampleCount) return null
    const firstTick = Number(track.firstTick) || 0
    const lastTick = firstTick + sampleCount - 1
    const indexOf = new Map(ducks.map((playerId, index) => [playerId, index]))
    const official = ducks.map((playerId, index) => ({ playerId, index })).filter((duck) => officialIds.has(duck.playerId))
    if (official.length < 2) return null

    const sampleOf = (tick: number) => Math.max(0, Math.min(sampleCount - 1, Math.round(tick) - firstTick))
    const officialRank = (duck: number, sample: number) => {
      const own = track.rank[duck * sampleCount + sample]!
      let ahead = 0
      for (const other of official) {
        if (other.index !== duck && track.rank[other.index * sampleCount + sample]! < own) ahead += 1
      }
      return ahead + 1
    }
    const finishSample = (duck: number) => {
      for (let sample = 0; sample < sampleCount; sample += 1) {
        if (track.progressQ[duck * sampleCount + sample]! >= scale) return sample
      }
      return null
    }
    const finishCache = new Map<number, number | null>()
    const finishOf = (duck: number) => {
      if (!finishCache.has(duck)) finishCache.set(duck, finishSample(duck))
      return finishCache.get(duck)!
    }

    return {
      tickRate,
      firstTick,
      lastTick,
      aheadOf(playerId, tick) {
        const duck = indexOf.get(playerId)
        if (duck === undefined || !officialIds.has(playerId)) return null
        const sample = sampleOf(tick)
        const rank = officialRank(duck, sample)
        return rank <= 1 ? null : official.find((other) => officialRank(other.index, sample) === rank - 1)?.playerId ?? null
      },
      gapTo(playerId, otherId, tick) {
        const duck = indexOf.get(playerId)
        const other = indexOf.get(otherId)
        if (duck === undefined || other === undefined) return null
        const sample = sampleOf(tick)
        const own = track.progressQ[duck * sampleCount + sample]!
        const theirs = track.progressQ[other * sampleCount + sample]!
        return own >= scale || theirs >= scale ? null : (theirs - own) / scale
      },
      rankAt(playerId, tick) {
        const duck = indexOf.get(playerId)
        return duck === undefined || !officialIds.has(playerId) ? null : officialRank(duck, sampleOf(tick))
      },
      finishTick(playerId) {
        const duck = indexOf.get(playerId)
        const sample = duck === undefined ? null : finishOf(duck)
        return sample === null ? null : firstTick + sample
      },
      markTick(progress) {
        const target = progress * scale
        for (let sample = 0; sample < sampleCount; sample += 1) {
          for (const duck of official) {
            if (track.progressQ[duck.index * sampleCount + sample]! >= target) return firstTick + sample
          }
        }
        return null
      },
      lead(playerId) {
        const duck = indexOf.get(playerId)
        if (duck === undefined || !officialIds.has(playerId)) return null
        const from = Math.min(sampleCount - 1, Math.round(STORY_THRESHOLDS.leadWarmupSeconds * tickRate))
        const until = finishOf(duck) ?? sampleCount - 1
        let samples = 0
        let last = -1
        for (let sample = from; sample < until; sample += 1) {
          if (officialRank(duck, sample) === 1) {
            samples += 1
            last = sample
          }
        }
        return samples > 0 ? { seconds: samples / tickRate, lastTick: firstTick + last } : null
      },
      zoneEntryTick(playerId, inZone) {
        const duck = indexOf.get(playerId)
        if (duck === undefined || !officialIds.has(playerId)) return null
        const until = finishOf(duck) ?? sampleCount - 1
        if (!inZone(officialRank(duck, until))) return null
        let sample = until
        while (sample > 0 && inZone(officialRank(duck, sample - 1))) sample -= 1
        return firstTick + sample
      },
    }
  } catch {
    // A malformed track never breaks the report: the stories fall back to events only.
    return null
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Incidents

type Category = 'ATTACK' | 'SELF' | 'TICKET' | 'RIVER' | 'PHYSICS' | 'OWN' | 'CONTEXT'

/** Lower `rank` = more telling: a place lost (0), a boost or a rival's gain (1-2), the small print (3-4). */
interface Extra { rank: number; text: string }

interface Incident {
  tick: number
  /** null: a whole-race fact. */
  ms: number | null
  weight: number
  category: Category
  text: string
  /** Follow-up sentences; only the `extrasMax` most telling are printed. */
  extras: Extra[]
  tone: StoryLine['tone']
  evidence: StoryEvidence
  suspectId?: string
  exhibit?: StoryExhibit
  /** The duck's own doing, heavy enough to be the cause (award "Pha tự huỷ của tuần"). */
  selfDestruct?: boolean
  /** Track: compare the rank before `tick` with the rank at `measureUntil` (default: a short window later). */
  measure?: boolean
  measureUntil?: number
  /** Track: what that comparison found. */
  measured?: { before: number; after: number; until: number; bonus: number; evidence: StoryLine['evidence'] }
  /** Late hits decide more than early ones; whole-race facts are not scaled. */
  scaleByTime?: boolean
}

interface Context {
  raceId: string
  events: Ev[]
  durationMs: number
  tickRate: number
  complete: boolean
  nameOf(playerId: string): string
  isGhost(playerId: string): boolean
  players: Map<string, StoryPlayer>
  officialIds: Set<string>
  rankOf: Map<string, number>
  finishMs: Map<string, number>
  fieldSize: number
  chaosType: string
  fastLoses: boolean
  /** Ranks that lose under the card, when its losers are one block at the bottom (or the top under REVERSE). */
  inLosingZone: ((rank: number) => boolean) | null
  zoneSize: number
  track: TrackView | null
  collisions: Map<string, number>
  collisionPairs: Map<string, Map<string, number>>
}

const rocketExhibit = (mini: boolean): StoryExhibit => (mini ? { key: 'MINI_ROCKET', label: itemLabel('MINI_ROCKET') } : { key: 'HOMING_ROCKET', label: itemLabel('HOMING_ROCKET') })
const riverExhibit = (kind: string): StoryExhibit => ({ key: `RIVER_${kind}`, label: riverLabel(kind) })

function riverEffectOf(event: Ev, playerId: string): number | null {
  const effects = event.meta.effects
  if (!Array.isArray(effects)) return null
  for (const effect of effects) {
    if (effect && typeof effect === 'object' && (effect as { playerId?: unknown }).playerId === playerId) {
      return num((effect as { multiplier?: unknown }).multiplier)
    }
  }
  return null
}

function riverEffectCount(event: Ev, predicate: (multiplier: number) => boolean): number {
  const effects = event.meta.effects
  if (!Array.isArray(effects)) return 0
  return effects.filter((effect) => {
    const multiplier = effect && typeof effect === 'object' ? num((effect as { multiplier?: unknown }).multiplier) : null
    return multiplier !== null && predicate(multiplier)
  }).length
}

function riverEndTick(event: Ev, context: Context): number {
  return num(event.meta.endTick) ?? event.tick + Math.round((num(event.meta.durationSeconds) ?? 0) * context.tickRate)
}

/** Everything recorded that set this duck back (the usual cards: the slow ducks lose). */
function collectSetbacks(playerId: string, context: Context): Incident[] {
  const { events, nameOf } = context
  const incidents: Incident[] = []
  /** Hits by tick, so a boost break / silence / stolen momentum at the same tick joins its hit. */
  const hitsAt = new Map<number, Incident[]>()
  const addHit = (incident: Incident) => {
    incidents.push(incident)
    hitsAt.set(incident.tick, [...(hitsAt.get(incident.tick) ?? []), incident])
  }
  const sameTickHit = (tick: number, attackerId: string | null) => {
    const hits = hitsAt.get(tick) ?? []
    return hits.find((hit) => hit.suspectId === attackerId) ?? null
  }

  // Pass 1: direct hits, hazards, river events.
  for (const event of events) {
    switch (event.type) {
      case 'ROCKET_HIT':
      case 'MINI_ROCKET_HIT': {
        if (event.tgt !== playerId) break
        const mini = event.type === 'MINI_ROCKET_HIT'
        const absorbed = event.meta.shockAbsorbed === true
        const self = event.src === playerId
        addHit({
          tick: event.tick, ms: event.ms, weight: mini ? 6 : absorbed ? 6 : 10, category: self ? 'SELF' : 'ATTACK',
          text: self ? `Trúng ${mini ? 'Mini Rocket' : 'tên lửa'} của chính mình.` : `Trúng ${mini ? 'Mini Rocket' : 'tên lửa'} của ${event.src ? nameOf(event.src) : 'một vịt chưa rõ'}.`,
          extras: absorbed ? [{ rank: 3, text: 'Áo Chống Sốc đỡ được một phần.' }] : [],
          tone: 'bad', evidence: 'events', suspectId: !self && event.src ? event.src : undefined,
          exhibit: rocketExhibit(mini), selfDestruct: self, measure: true, scaleByTime: true,
        })
        break
      }
      case 'BANANA_HIT':
      case 'WILD_BANANA_HIT': {
        if (event.tgt !== playerId) break
        const self = event.src === playerId
        addHit({
          tick: event.tick, ms: event.ms, weight: event.meta.shockAbsorbed === true ? 4 : 7, category: self ? 'SELF' : 'ATTACK',
          text: self ? 'Trượt vỏ chuối do chính mình thả.' : `Trượt vỏ chuối của ${event.src ? nameOf(event.src) : 'một vịt chưa rõ'}.`,
          extras: [], tone: 'bad', evidence: 'events', suspectId: !self && event.src ? event.src : undefined,
          exhibit: { key: 'BANANA', label: itemLabel('BANANA') }, selfDestruct: self, measure: true, scaleByTime: true,
        })
        break
      }
      case 'HORN_USED':
      case 'WILD_HORN_USED': {
        if (!event.src || event.src === playerId || !strings(event.meta.targets).includes(playerId)) break
        addHit({
          tick: event.tick, ms: event.ms, weight: 3, category: 'ATTACK',
          text: `Bị còi của ${nameOf(event.src)} thổi dạt khỏi làn.`,
          extras: [], tone: 'bad', evidence: 'events', suspectId: event.src,
          exhibit: { key: 'QUACK_HORN', label: itemLabel('QUACK_HORN') }, measure: true, scaleByTime: true,
        })
        break
      }
      case 'HAZARD_HIT': {
        if (event.src !== playerId) break
        const type = str(event.meta.hazardType)
        addHit({
          tick: event.tick, ms: event.ms, weight: 5, category: 'PHYSICS',
          text: `Đâm vào ${hazardLabel(type)}.`,
          extras: [], tone: 'bad', evidence: 'events',
          exhibit: { key: `HAZARD_${type || 'UNKNOWN'}`, label: hazardLabel(type) }, measure: true, scaleByTime: true,
        })
        break
      }
      case 'RIVER_EVENT_STARTED': {
        const kind = str(event.meta.kind)
        // TICKET_P0, QUACKEN, UFO and CROCODILE are told by their beats when the stream has them.
        const multiplier = riverEffectOf(event, playerId)
        const seconds = num(event.meta.durationSeconds)
        const lasting = seconds !== null ? ` trong ${tenths(seconds)}s` : ''
        const endTick = riverEndTick(event, context)
        if (kind === 'QUACKEN' || kind === 'TICKET_P0' || kind === 'CROCODILE' || kind === 'UFO') {
          // MARK only announces who is in for it (on the warning tick): it tells nothing by itself.
          const hasBeat = events.some((other) => other.type === 'RIVER_EVENT_BEAT' && str(other.meta.kind) === kind && str(other.meta.beat) !== 'MARK')
          if (hasBeat) break
        }
        if (kind === 'ROLLBACK') {
          // Told only by what the track shows it cost: the rank before the rewind against the rank after it.
          const slot = num(event.meta.slot)
          const rewind = events.find((other) => other.type === 'RIVER_EVENT_BEAT' && str(other.meta.kind) === 'ROLLBACK' && str(other.meta.beat) === 'REWIND' && num(other.meta.slot) === slot && other.tick >= event.tick && other.tick <= endTick)
          const from = rewind?.tick ?? event.tick
          const before = context.track?.rankAt(playerId, from - 1) ?? null
          const after = context.track?.rankAt(playerId, endTick) ?? null
          if (before !== null && after !== null && after > before && endTick > from) {
            incidents.push({
              tick: event.tick, ms: event.ms, weight: 4 + 2 * (after - before), category: 'RIVER',
              text: `${riverLabel(kind)}: đang hạng ${before}, tua lại còn hạng ${after}.`,
              extras: [], tone: 'bad', evidence: 'track', exhibit: riverExhibit(kind), scaleByTime: true,
            })
          }
          break
        }
        if (kind === 'MOTHER_DUCK' && num(event.meta.slot) === 1 && context.track) {
          // The final-stretch roll call: a place lost in the line, else what the line did to the gap ahead.
          const before = context.track.rankAt(playerId, event.tick - 1)
          const after = context.track.rankAt(playerId, endTick)
          if (before !== null && after !== null && after > before && endTick > event.tick) {
            incidents.push({
              tick: event.tick, ms: event.ms, weight: 3 + 2 * (after - before), category: 'RIVER',
              text: `${riverLabel(kind)} ở đoạn cuối: vào hàng hạng ${before}, ra hàng hạng ${after}.`,
              extras: [], tone: 'bad', evidence: 'track', exhibit: riverExhibit(kind), scaleByTime: true,
            })
            break
          }
          const ahead = context.track.aheadOf(playerId, event.tick - 1)
          const gapBefore = ahead ? context.track.gapTo(playerId, ahead, event.tick - 1) : null
          const gapAfter = ahead ? context.track.gapTo(playerId, ahead, endTick) : null
          if (ahead && gapBefore !== null && gapAfter !== null && gapBefore > 0 && gapAfter >= 0 && endTick > event.tick && tenths(gapBefore * 100) !== tenths(gapAfter * 100)) {
            incidents.push({
              tick: event.tick, ms: event.ms, weight: 3, category: 'CONTEXT',
              text: `${riverLabel(kind)} dồn hàng ở đoạn cuối: cách ${nameOf(ahead)} ${tenths(gapBefore * 100)}% đường đua, ra hàng ${gapAfter < gapBefore ? 'còn' : 'thành'} ${tenths(gapAfter * 100)}%.`,
              extras: [], tone: 'neutral', evidence: 'track', exhibit: riverExhibit(kind),
            })
          }
          break
        }
        if (multiplier !== null && multiplier <= 1 - STORY_THRESHOLDS.riverEffectMin) {
          const leading = context.track?.rankAt(playerId, event.tick - 1) === 1
          const text = kind === 'WHIRLPOOL'
            ? `${leading ? 'Đang dẫn đầu' : 'Đang ở top 3'} thì bị ${riverLabel(kind)} kéo lại (${percentChange(multiplier)} tốc độ${lasting}).`
            : kind === 'GUST'
              ? `${riverLabel(kind)} thổi ngược: ${percentChange(multiplier)} tốc độ${lasting}.`
              : kind === 'QUACKEN'
                ? `Bị Quắc-ken quật xuống nước (${percentChange(multiplier)} tốc độ${lasting}).`
                : `${riverLabel(kind)}: ${percentChange(multiplier)} tốc độ${lasting}.`
          incidents.push({
            tick: event.tick, ms: event.ms, weight: 3 + (1 - multiplier) * 10 * Math.max(1, Math.min(3, seconds ?? 1)) / 2, category: 'RIVER',
            text, extras: [], tone: 'bad', evidence: leading ? 'track' : 'events', exhibit: riverExhibit(kind),
            measure: true, measureUntil: endTick, scaleByTime: true,
          })
          break
        }
        const boosted = riverEffectCount(event, (value) => value > 1)
        if (multiplier === null && boosted >= 2 && (kind === 'FLASH_FLOOD' || kind === 'BREAD_RAIN')) {
          const leading = context.track?.rankAt(playerId, event.tick - 1) === 1
          incidents.push({
            tick: event.tick, ms: event.ms, weight: 3.5, category: 'RIVER',
            text: kind === 'BREAD_RAIN'
              ? `${leading ? 'Đang dẫn đầu thì ' : ''}${riverLabel(kind)} tiếp sức cho ${boosted} vịt phía sau${lasting}. ${nameOf(playerId)} không có phần.`
              : `${leading ? 'Đang dẫn đầu thì ' : ''}${riverLabel(kind)} đẩy ${boosted} vịt khác lên${lasting}. ${nameOf(playerId)} không được đẩy.`,
            extras: [], tone: 'bad', evidence: leading ? 'track' : 'events', exhibit: riverExhibit(kind),
            measure: true, measureUntil: endTick, scaleByTime: true,
          })
          break
        }
        // With the track: any river event during which this duck lost two places or more.
        if (context.track && (multiplier === null || Math.abs(multiplier - 1) < STORY_THRESHOLDS.riverEffectMin)) {
          const before = context.track.rankAt(playerId, event.tick - 1)
          const after = context.track.rankAt(playerId, endTick)
          if (before !== null && after !== null && after - before >= 2) {
            incidents.push({
              tick: event.tick, ms: event.ms, weight: 3 + 2 * (after - before), category: 'RIVER',
              text: `Tụt từ hạng ${before} xuống hạng ${after} trong lúc ${riverLabel(kind)}.`,
              extras: [], tone: 'bad', evidence: 'track', exhibit: riverExhibit(kind), scaleByTime: true,
            })
          }
        }
        break
      }
      case 'RIVER_EVENT_BEAT': {
        const kind = str(event.meta.kind)
        const beat = str(event.meta.beat)
        const value = num(event.meta.value)
        if (kind === 'UFO' && beat === 'SWAP' && (event.src === playerId || event.tgt === playerId) && event.src !== event.tgt) {
          const partner = event.src === playerId ? event.tgt : event.src
          // `value` is the source duck's progress gain; the target's is the opposite.
          const gain = value === null ? null : event.src === playerId ? value : -value
          if (gain !== null && gain < 0) {
            incidents.push({
              tick: event.tick, ms: event.ms, weight: 8 + Math.min(6, -gain * 100), category: 'RIVER',
              text: `Bị ${riverLabel(kind)} tráo chỗ với ${partner ? nameOf(partner) : 'một vịt khác'}: lùi ${tenths(-gain * 100)}% đường đua.`,
              extras: [], tone: 'bad', evidence: 'events', exhibit: riverExhibit(kind), measure: true, scaleByTime: true,
            })
          }
        } else if (kind === 'QUACKEN' && beat === 'SLAM' && event.src === playerId) {
          incidents.push({
            tick: event.tick, ms: event.ms, weight: 9, category: 'RIVER',
            text: `Bị Quắc-ken quật xuống nước${value !== null ? ` (${percentChange(value)} tốc độ)` : ''}.`,
            extras: [], tone: 'bad', evidence: 'events', exhibit: riverExhibit(kind), measure: true, scaleByTime: true,
          })
        } else if (kind === 'TICKET_P0' && beat === 'BLOW' && event.src === playerId) {
          incidents.push(...ticketBlowIncidents(playerId, event, context))
        }
        break
      }
      default:
        break
    }
  }

  // The crocodile chases whoever is last: a boost, but also a record of being last.
  const chases = events.filter((event) => event.type === 'RIVER_EVENT_BEAT' && str(event.meta.kind) === 'CROCODILE' && str(event.meta.beat) === 'CHASE' && event.src === playerId)
  if (chases.length > 0) {
    const last = chases[chases.length - 1]!
    const multiplier = num(last.meta.value)
    incidents.push({
      tick: last.tick, ms: last.ms, weight: 2.5, category: 'CONTEXT',
      text: `${chases.length > 1 ? `${chases.length} lần đứng cuối đoàn` : 'Đứng cuối đoàn'}, bị cá sấu đuổi${multiplier !== null ? ` (${percentChange(multiplier)} tốc độ vì hoảng)` : ''}.`,
      extras: [], tone: 'neutral', evidence: 'events', exhibit: riverExhibit('CROCODILE'),
    })
  }

  // Pass 2: what came with a hit (or stands alone when no hit was recorded at that tick).
  for (const event of events) {
    if (event.type === 'BOOST_BROKEN' && event.src === playerId) {
      const hit = sameTickHit(event.tick, event.tgt)
      const denied = num(event.meta.fractionDenied)
      if (hit) {
        hit.extras.push({ rank: 1, text: 'Mất luôn đợt tăng tốc đang chạy.' })
        hit.weight += 2 + (denied ?? 0) * 2
      } else if (event.tgt && event.tgt !== playerId) {
        incidents.push({
          tick: event.tick, ms: event.ms, weight: 4 + (denied ?? 0) * 2, category: 'ATTACK',
          text: `Bị ${nameOf(event.tgt)} cắt ngang đợt tăng tốc${denied !== null ? ` (mất ${Math.round(denied * 100)}% thời lượng)` : ''}.`,
          extras: [], tone: 'bad', evidence: 'events', suspectId: event.tgt, measure: true, scaleByTime: true,
        })
      }
    } else if (event.type === 'ITEM_SILENCED' && event.src === playerId) {
      const hit = sameTickHit(event.tick, event.tgt)
      const seconds = num(event.meta.durationSeconds)
      if (hit) {
        hit.extras.push({ rank: 4, text: `Bị khoá vật phẩm${seconds !== null ? ` ${tenths(seconds)}s` : ''}.` })
        hit.weight += 1
      }
    } else if (event.type === 'MOMENTUM_STOLEN' && event.tgt === playerId && event.src && event.src !== playerId) {
      const hit = sameTickHit(event.tick, event.src)
      if (hit) {
        hit.extras.push({ rank: 2, text: `${nameOf(event.src)} còn cướp luôn đà.` })
        hit.weight += 2
      } else {
        incidents.push({
          tick: event.tick, ms: event.ms, weight: 4, category: 'ATTACK',
          text: `Bị ${nameOf(event.src)} cướp đà.`,
          extras: [], tone: 'bad', evidence: 'events', suspectId: event.src, scaleByTime: true,
        })
      }
    } else if ((event.type === 'ROCKET_BLOCKED' || event.type === 'MINI_ROCKET_BLOCKED') && event.src === playerId && event.tgt) {
      const defense = str(event.meta.defense)
      const surged = events.some((other) => other.type === 'GUARD_SURGE' && other.tick === event.tick && other.src === event.tgt && other.tgt === playerId)
      incidents.push({
        tick: event.tick, ms: event.ms, weight: surged ? 3.5 : 2, category: 'OWN',
        text: `Bắn tên lửa vào ${nameOf(event.tgt)}, bị ${defense ? itemLabel(defense) : 'phòng thủ'} chặn.`,
        extras: surged ? [{ rank: 1, text: `${nameOf(event.tgt)} còn được tăng tốc nhờ pha chặn.` }] : [],
        tone: 'neutral', evidence: 'events', exhibit: rocketExhibit(event.type === 'MINI_ROCKET_BLOCKED'),
      })
    } else if ((event.type === 'ROCKET_EXPIRED' || event.type === 'MINI_ROCKET_EXPIRED') && event.src === playerId) {
      incidents.push({
        tick: event.tick, ms: event.ms, weight: 2, category: 'OWN',
        text: `Tên lửa bắn${event.tgt ? ` vào ${nameOf(event.tgt)}` : ''} bay hết tầm, không trúng ai.`,
        extras: [], tone: 'neutral', evidence: 'events', exhibit: rocketExhibit(event.type === 'MINI_ROCKET_EXPIRED'),
      })
    } else if (event.type === 'WILD_ITEM_AUTO_USED' && event.src === playerId && event.meta.discarded === true) {
      const item = str(event.meta.itemId)
      incidents.push({
        tick: event.tick, ms: event.ms, weight: 2, category: 'OWN',
        text: `Nhặt được ${item ? itemLabel(item) : 'một vật phẩm'} rồi bỏ đi, không dùng.`,
        extras: [], tone: 'neutral', evidence: 'events',
      })
    }
  }

  // Whole-race facts.
  const gates = events.filter((event) => event.type === 'BOOST_GATE_PASSED' && event.src === playerId)
  const neutralGates = gates.filter((event) => str(event.meta.tier) === 'NEUTRAL').length
  if (gates.length >= 3 && neutralGates >= 2) {
    incidents.push({
      tick: Number.MAX_SAFE_INTEGER, ms: null, weight: 1.5 + neutralGates, category: 'OWN',
      text: `Qua ${gates.length} cổng tăng tốc, ${neutralGates} lần chọn đúng làn không tăng tốc.`,
      extras: [], tone: 'neutral', evidence: 'events',
    })
  }
  const collisions = context.collisions.get(playerId) ?? 0
  const lobbyMedian = median([...context.officialIds].map((id) => context.collisions.get(id) ?? 0))
  if (collisions >= STORY_THRESHOLDS.collisionKingMin && collisions >= lobbyMedian * STORY_THRESHOLDS.collisionKingMedianRatio) {
    const partner = [...(context.collisionPairs.get(playerId) ?? new Map<string, number>())].sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))[0]
    incidents.push({
      // Bumps go both ways, so they are context and never the cause.
      tick: Number.MAX_SAFE_INTEGER, ms: null, weight: 3, category: 'CONTEXT',
      text: `Va chạm ${collisions} lần${partner ? `, nhiều nhất với ${nameOf(partner[0])} (${partner[1]} lần)` : ''}.`,
      extras: [], tone: 'neutral', evidence: 'events',
    })
  }
  if (context.complete) {
    for (const item of context.players.get(playerId)?.itemIds ?? []) {
      const useEvent = ITEM_USE_EVENT[item]
      if (!useEvent) continue
      const used = events.some((event) => event.src === playerId && (event.type === useEvent || ((event.type === 'ITEM_ACTIVATED' || event.type === 'SPEED_BOOST_QUEUED') && str(event.meta.itemId) === item)))
      if (!used) {
        incidents.push({
          tick: Number.MAX_SAFE_INTEGER, ms: null, weight: 3, category: 'OWN',
          text: `Mang theo ${itemLabel(item)} nhưng cả cuộc đua không dùng lần nào.`,
          extras: [], tone: 'neutral', evidence: 'config', exhibit: { key: item, label: itemLabel(item) },
        })
      }
    }
  }

  return incidents
}

/** The P0 ticket blew up on this duck: how it got there, then the blow. */
function ticketBlowIncidents(playerId: string, blow: Ev, context: Context): Incident[] {
  const { nameOf } = context
  // Only this ticket's own history: same slot, from that event's STARTED to the blow.
  const slot = num(blow.meta.slot)
  const sameSlot = (event: Ev) => slot === null || num(event.meta.slot) === slot
  const started = [...context.events].reverse().find((event) => event.type === 'RIVER_EVENT_STARTED' && str(event.meta.kind) === 'TICKET_P0' && sameSlot(event) && event.tick <= blow.tick) ?? null
  const beats = context.events.filter((event) => event.type === 'RIVER_EVENT_BEAT' && str(event.meta.kind) === 'TICKET_P0' && sameSlot(event) && event.tick <= blow.tick && (started === null || event.tick >= started.tick) && event !== blow)
  const exhibit = riverExhibit('TICKET_P0')
  const out: Incident[] = []
  // Walk this ticket's own chain back from the blow (a lobby of 10+ has two tickets in one event): each
  // step is the beat that put the ticket in the then-holder's hands. MARK and other beats are not steps.
  const chain: Ev[] = []
  let holder: string | null = playerId
  let before = blow.tick + 1
  while (holder !== null && chain.length <= beats.length) {
    let step: Ev | null = null
    for (const beat of beats) {
      const kind = str(beat.meta.beat)
      if (beat.tick < before && ((kind === 'PASS' && beat.tgt === holder) || (kind === 'ASSIGN' && beat.src === holder))) step = beat
    }
    if (!step) break
    chain.push(step)
    holder = str(step.meta.beat) === 'PASS' ? step.src : null
    before = step.tick
  }
  const arrival = chain[0] ?? null
  if (arrival && str(arrival.meta.beat) === 'PASS' && arrival.src && arrival.src !== playerId) {
    const sender = arrival.src
    const fuse = num(arrival.meta.value)
    // Boomerang: this duck handed the ticket away earlier and it came back.
    const handedAway = chain.slice(1).find((beat) => str(beat.meta.beat) === 'PASS' && beat.src === playerId) ?? null
    if (handedAway) {
      out.push({
        tick: handedAway.tick, ms: handedAway.ms, weight: 11, category: 'SELF',
        text: `Chuyển ticket P0 cho ${handedAway.tgt ? nameOf(handedAway.tgt) : 'vịt khác'}.`,
        extras: [], tone: 'neutral', evidence: 'events', exhibit, selfDestruct: true,
      })
    }
    out.push({
      tick: arrival.tick, ms: arrival.ms, weight: 9, category: 'ATTACK',
      text: handedAway
        ? `Ticket P0 quay về từ ${nameOf(sender)}${fuse !== null ? `, SLA còn ${tenths(fuse)}s` : ''}.`
        : `${nameOf(sender)} reassign ticket P0 sang${fuse !== null ? `, SLA còn ${tenths(fuse)}s` : ''}.`,
      extras: [], tone: 'bad', evidence: 'events', suspectId: sender, exhibit,
    })
  } else if (arrival) {
    const fuse = num(arrival.meta.value)
    out.push({
      tick: arrival.tick, ms: arrival.ms, weight: 5, category: 'TICKET',
      text: `Được giao ticket P0${fuse !== null ? ` (SLA ${tenths(fuse)}s)` : ''} và không chuyển được cho ai.`,
      extras: [], tone: 'bad', evidence: 'events', exhibit,
    })
  }
  const penalty = num(blow.meta.value)
  out.push({
    tick: blow.tick, ms: blow.ms, weight: 12, category: 'TICKET',
    text: `Ticket P0 hết SLA trên tay.${penalty !== null ? ` Ngồi fix ${tenths(penalty)}s.` : ''}`,
    extras: [], tone: 'bad', evidence: 'events', exhibit, measure: true,
    measureUntil: penalty !== null ? blow.tick + Math.round(penalty * context.tickRate) : undefined, scaleByTime: true,
  })
  return out
}

/** REVERSE: the fast ducks lose, so the "incidents" are whatever sped this duck up. */
function collectBoosts(playerId: string, context: Context): Incident[] {
  const { events, nameOf } = context
  const incidents: Incident[] = []
  const OWN_BOOST: Record<string, { item: string; weight: number }> = {
    NITRO_STARTED: { item: 'NITRO', weight: 7 },
    PADDLE_BURST_STARTED: { item: 'PADDLE_BURST', weight: 6 },
    DRAFT_FIN_STARTED: { item: 'DRAFT_FIN', weight: 6 },
  }
  const PICKED_BOOST: Record<string, string> = { TAILWIND_STARTED: 'TAILWIND', MAGNET_STARTED: 'SLIPSTREAM_MAGNET' }
  for (const event of events) {
    const own = OWN_BOOST[event.type]
    if (own && event.src === playerId) {
      const multiplier = num(event.meta.multiplier)
      incidents.push({
        tick: event.tick, ms: event.ms, weight: own.weight, category: 'SELF',
        text: `Tự bật ${itemLabel(own.item)}${multiplier !== null ? ` (${percentChange(multiplier)} tốc độ)` : ''}.`,
        extras: [], tone: 'bad', evidence: 'events', exhibit: { key: own.item, label: itemLabel(own.item) },
        selfDestruct: true, measure: true, scaleByTime: true,
      })
      continue
    }
    const picked = PICKED_BOOST[event.type]
    if (picked && event.src === playerId) {
      incidents.push({
        tick: event.tick, ms: event.ms, weight: 4, category: 'OWN',
        text: `Nhặt được ${itemLabel(picked)}, tăng tốc ngoài ý muốn.`,
        extras: [], tone: 'bad', evidence: 'events', exhibit: { key: picked, label: itemLabel(picked) }, measure: true, scaleByTime: true,
      })
      continue
    }
    if (event.type === 'MOMENTUM_STOLEN' && event.src === playerId && event.tgt) {
      const stolen = str(event.meta.stolenItemId)
      incidents.push({
        tick: event.tick, ms: event.ms, weight: 4, category: 'OWN',
        text: `Cướp đà${stolen ? ` ${itemLabel(stolen)}` : ''} của ${nameOf(event.tgt)} và bơi nhanh hơn.`,
        extras: [], tone: 'bad', evidence: 'events', scaleByTime: true,
      })
    } else if (event.type === 'RIVER_EVENT_STARTED') {
      const kind = str(event.meta.kind)
      const multiplier = riverEffectOf(event, playerId)
      if (multiplier !== null && multiplier >= 1 + STORY_THRESHOLDS.riverEffectMin && kind !== 'QUACKEN' && kind !== 'TICKET_P0') {
        const seconds = num(event.meta.durationSeconds)
        incidents.push({
          tick: event.tick, ms: event.ms, weight: 3 + (multiplier - 1) * 20, category: 'RIVER',
          text: `${riverLabel(kind)} đẩy lên: ${percentChange(multiplier)} tốc độ${seconds !== null ? ` trong ${tenths(seconds)}s` : ''}.`,
          extras: [], tone: 'bad', evidence: 'events', exhibit: riverExhibit(kind),
          measure: true, measureUntil: riverEndTick(event, context), scaleByTime: true,
        })
      }
    } else if (event.type === 'RIVER_EVENT_BEAT') {
      const kind = str(event.meta.kind)
      const beat = str(event.meta.beat)
      const value = num(event.meta.value)
      if (kind === 'UFO' && beat === 'SWAP' && (event.src === playerId || event.tgt === playerId) && event.src !== event.tgt) {
        const partner = event.src === playerId ? event.tgt : event.src
        const gain = value === null ? null : event.src === playerId ? value : -value
        if (gain !== null && gain > 0) {
          incidents.push({
            tick: event.tick, ms: event.ms, weight: 8 + Math.min(6, gain * 100), category: 'RIVER',
            text: `Bị ${riverLabel(kind)} tráo lên chỗ của ${partner ? nameOf(partner) : 'một vịt khác'}: tiến ${tenths(gain * 100)}% đường đua.`,
            extras: [], tone: 'bad', evidence: 'events', exhibit: riverExhibit(kind), measure: true, scaleByTime: true,
          })
        }
      } else if (kind === 'QUACKEN' && beat === 'FLING' && event.src === playerId) {
        incidents.push({
          tick: event.tick, ms: event.ms, weight: 9, category: 'RIVER',
          text: `Bị Quắc-ken quăng lên phía trước${value !== null ? ` (${percentChange(value)} tốc độ)` : ''}.`,
          extras: [], tone: 'bad', evidence: 'events', exhibit: riverExhibit(kind), measure: true, scaleByTime: true,
        })
      }
    }
  }
  const fastGates = events.filter((event) => event.type === 'BOOST_GATE_PASSED' && event.src === playerId && (str(event.meta.tier) === 'HYPER' || str(event.meta.tier) === 'SUPER'))
  if (fastGates.length >= 2) {
    incidents.push({
      tick: Number.MAX_SAFE_INTEGER, ms: null, weight: 2 + fastGates.length, category: 'OWN',
      text: `${fastGates.length} lần chọn đúng làn tăng tốc mạnh ở cổng.`,
      extras: [], tone: 'bad', evidence: 'events',
    })
  }
  return incidents
}

// ─────────────────────────────────────────────────────────────────────────────
// Copy

const CONCLUSIONS: Record<StoryCause | 'ATTACK_MANY', readonly string[]> = {
  ATTACK: [
    'Nguyên nhân gốc: {item} của {suspect}. Chưa có bản vá.',
    'Sự cố do tác động bên ngoài. Bên ngoài tên là {suspect}.',
    'Đã xác định nguyên nhân: {suspect}. Không khắc phục kịp trước vạch đích.',
    '{suspect} đã được ghi tên vào biên bản. {name} xin phép không bình luận thêm.',
  ],
  ATTACK_MANY: [
    'Bị {count} vịt khác nhau tác động. Đây không còn là sự cố, đây là quy trình.',
    '{count} nghi phạm, đứng đầu là {suspect}. Hồ sơ chuyển sang dạng tập thể.',
    'Nguyên nhân phân tán trên {count} vịt. {suspect} đóng góp nhiều nhất.',
  ],
  SELF: [
    'Nguyên nhân sự cố đã được xác định. Chính chủ.',
    'Không có tác động bên ngoài đáng kể. Tự triển khai, tự gặp sự cố.',
    'Người báo cáo sự cố và người gây ra sự cố là một.',
  ],
  TICKET: [
    'Ticket P0 hết SLA trên tay {name}. Không ai nhận lại.',
    'Hết SLA. Ticket được đóng theo cách không ai mong muốn.',
    'Root cause: cầm ticket đúng lúc không còn ai để assign.',
  ],
  RIVER: [
    'Nguyên nhân: {item}. Bất khả kháng, không quy trách nhiệm cá nhân.',
    'Thiên tai. Ban tổ chức đã ghi nhận, dòng sông chưa phản hồi.',
    'Sự cố hạ tầng: {item}. Nằm ngoài phạm vi kiểm soát của {name}.',
  ],
  PHYSICS: [
    'Không có nghi phạm. Chỉ có {item} và các định luật vật lý.',
    'Va chạm với môi trường. Môi trường không bị ảnh hưởng.',
    'Nguyên nhân: {item}. Vật cản đứng yên từ đầu, không có lỗi.',
  ],
  LED: [
    'Đứng đầu suốt {seconds} giây. Thành tích không được ghi nhận.',
    'Dẫn đầu {seconds} giây, làm dzịt ở đoạn cuối. Demo chạy tốt, production thì không.',
    '{seconds} giây ở vị trí số 1. Tiếc là cuộc đua dài hơn thế.',
  ],
  NO_EVIDENCE: [
    'Không có ai hại. Tự bơi chậm.',
    'Không tìm thấy nguyên nhân bên ngoài. Hệ thống chạy đúng thiết kế, chỉ là chậm.',
    'Không ghi nhận tác động nào từ bên ngoài. Kết quả phản ánh đúng hiệu năng.',
    'Không có nghi phạm, không có tang vật. Chỉ có tốc độ.',
  ],
  REVERSE: [
    'Về đích quá sớm trong tuần luật ngược. Tối ưu sai chỉ số.',
    'Hiệu năng vượt yêu cầu. Tuần này yêu cầu là về chậm.',
    'Bơi nhanh nhất đúng tuần không ai cần. Đã ghi nhận.',
  ],
  REVERSE_SELF: [
    'Tự bật {item} trong tuần luật ngược. Nguyên nhân sự cố: chính chủ.',
    'Đọc thiếu một dòng trong luật tuần này. {item} thì vẫn chạy rất tốt.',
    'Tuần luật ngược, vẫn bật {item}. Tối ưu đúng cách, sai mục tiêu.',
  ],
  TEAM: [
    'Cá nhân về hạng {rank}. Đội xếp cuối. Kết quả tính theo đội.',
    'Phần việc cá nhân đạt. Phần việc nhóm không đạt.',
    'Hạng {rank} là không đủ khi kết quả tính theo hạng trung bình của đội.',
  ],
  PASS_DOWN: [
    'Theo lá bài thì an toàn. Theo Luật rừng thì không: Sẹo chuyển xuống từ {shielded}.',
    'Không thua trên đường đua. Sẹo đến từ {shielded}, qua đường Khiên.',
    '{shielded} bật Khiên. Sẹo cần một địa chỉ mới và tìm thấy {name}.',
  ],
}

const AWARD_COPY: Record<StoryAwardId, { title: string; quips: readonly string[] }> = {
  SELF_DESTRUCT: { title: 'Pha tự huỷ của tuần', quips: ['Không cần đối thủ.', 'Tự triển khai, tự rollback.', 'Một mình một quy trình khép kín.'] },
  NARROW_ESCAPE: { title: 'Thoát chết trong gang tấc', quips: ['Deadline là động lực.', 'Merge trước giờ đóng băng đúng một phút.', 'Đủ dùng là đủ.'] },
  LED_BUT_LOST: { title: 'Dẫn đầu lâu nhất nhưng vẫn làm dzịt', quips: ['Thành tích không được ghi nhận.', 'Chạy tốt trên máy mình.', 'Quan trọng là lúc về đích.'] },
  COMEBACK: { title: 'Cú lội ngược dòng', quips: ['Sprint cuối mới là sprint thật.', 'Ước lượng ban đầu sai, kết quả vẫn kịp.', 'Để dành sức cho đoạn có người xem.'] },
  TICKET_DODGER: { title: 'Reassign thần tốc', quips: ['Kỹ năng mềm quan trọng nhất.', 'Không phải ticket của mình.', 'Chuyển đúng người, đúng lúc, sát giờ.'] },
  READ_THE_DOCS: { title: 'Đọc kỹ tài liệu', quips: ['Đã bật khiên. Lần đầu tiên đọc kỹ tài liệu.', 'Có phương án dự phòng, và đã dùng đến.', 'Backup có chạy. Hiếm nhưng có.'] },
  INCIDENT_MAKER: { title: 'Chuyên gia tạo sự cố production', quips: ['Mỗi lần ra tay là một vịt mất ngủ.', 'Không có môi trường nào là an toàn.', 'Gây sự cố có hệ thống.'] },
  PHYSICS_VICTIM: { title: 'Nạn nhân của vật lý', quips: ['Mọi sự cố đều đi qua đây.', 'Điểm chịu tải của cả đoàn.', 'Kiểm thử chịu lỗi: đã chạy đủ ca.'] },
  BENEFICIARY: { title: 'Hưởng lợi nhiều nhất từ tai nạn người khác', quips: ['Trong nguy có cơ, cơ thuộc về vịt này.', 'Sự cố của người là đà của mình.', 'Không bỏ phí một biến cố nào.'] },
  COLLISION_KING: { title: 'Vua va chạm', quips: ['Review code bằng vai.', 'Không né ai, cũng không ai né.', 'Giao tiếp trực tiếp, rất trực tiếp.'] },
  FIREWALL: { title: 'Tường lửa', quips: ['Không có gì lọt qua.', 'Từ chối mọi kết nối lạ.', 'Chặn trước, hỏi sau.'] },
}

/** Cards whose losers are a fixed block of ranks, so "in the losing ranks at that moment" can be read off a rank. */
const FIXED_RANK_CARDS: ReadonlySet<string> = new Set(['NORMAL', 'REVERSE', 'TRIPLE_ELIMINATION', 'CUT_LINE'])

/** Order in which awards are handed out when more than `maxAwards` qualify. */
const AWARD_PRIORITY: readonly StoryAwardId[] = [
  'SELF_DESTRUCT', 'NARROW_ESCAPE', 'LED_BUT_LOST', 'COMEBACK', 'TICKET_DODGER', 'READ_THE_DOCS',
  'INCIDENT_MAKER', 'PHYSICS_VICTIM', 'BENEFICIARY', 'COLLISION_KING', 'FIREWALL',
]

// ─────────────────────────────────────────────────────────────────────────────
// Reports

interface BuiltReport {
  report: IncidentReport
  /** The self-destruct incident, when one decided the case (for the award). */
  selfDestruct: Incident | null
  leadSeconds: number
}

interface ReportExtra {
  chaosLoserIds: Set<string> | null
  shieldedIds: Set<string>
  groups: readonly (readonly string[])[]
  /** Only the loser that led longest gets the "led for N seconds" conclusion. */
  ledOwnerId: string | null
  /** Picks a copy variant; two reports of one race never share one while another is free. */
  pickConclusion(key: StoryCause | 'ATTACK_MANY', playerId: string, known: { item: boolean; suspect: boolean }): string
}

function buildReport(playerId: string, context: Context, extra: ReportExtra): BuiltReport {
  const { nameOf, track } = context
  const name = nameOf(playerId)
  const finalRank = context.rankOf.get(playerId) ?? null
  const finishTimeMs = context.finishMs.get(playerId) ?? null
  const incidents = context.fastLoses ? collectBoosts(playerId, context) : collectSetbacks(playerId, context)

  // Track: rank changes around each incident.
  if (track) {
    // A hit's window closes when the next hit lands, so one lost place is never booked twice.
    const hitTicks = [...new Set(incidents.filter((incident) => incident.measure).map((incident) => incident.tick))].sort((left, right) => left - right)
    for (const incident of incidents) {
      if (!incident.measure) continue
      const finish = track.finishTick(playerId) ?? track.lastTick
      const nextHit = hitTicks.find((tick) => tick > incident.tick)
      const windowEnd = incident.measureUntil ?? Math.min(incident.tick + Math.round(STORY_THRESHOLDS.rankWindowSeconds * track.tickRate), nextHit !== undefined ? nextHit - 1 : Number.POSITIVE_INFINITY)
      const until = Math.min(finish, windowEnd)
      const before = track.rankAt(playerId, incident.tick - 1)
      const after = track.rankAt(playerId, until)
      if (before === null || after === null || until <= incident.tick) continue
      const moved = context.fastLoses ? before - after : after - before
      if (moved <= 0) continue
      incident.measured = { before, after, until, bonus: 2 * moved, evidence: incident.evidence }
      incident.extras.push({ rank: 0, text: context.fastLoses ? `Từ hạng ${before} lên hạng ${after}.` : `Tụt từ hạng ${before} xuống hạng ${after}.` })
      incident.weight += 2 * moved
      incident.evidence = 'track'
    }
    // A river event's window can still cover a hit: the bigger move keeps the claim, the other gives it back.
    const measured = incidents.filter((incident) => incident.measured).sort((left, right) => left.tick - right.tick)
    for (let index = 0; index < measured.length; index += 1) {
      for (let later = index + 1; later < measured.length; later += 1) {
        const first = measured[index]
        const second = measured[later]
        if (!first.measured || !second.measured || second.tick > first.measured.until) continue
        const dropped = first.measured.bonus >= second.measured.bonus ? second : first
        if (!dropped.measured) continue
        dropped.extras = dropped.extras.filter((extra) => extra.rank !== 0)
        dropped.weight -= dropped.measured.bonus
        dropped.evidence = dropped.measured.evidence
        dropped.measured = undefined
      }
    }
  }
  for (const incident of incidents) {
    if (incident.scaleByTime && incident.ms !== null && context.durationMs > 0) {
      incident.weight *= 0.8 + 0.4 * Math.max(0, Math.min(1, incident.ms / context.durationMs))
    }
  }

  // Track: time in the lead, and when the losing ranks closed on this duck for good.
  let leadSeconds = 0
  if (track) {
    const lead = track.lead(playerId)
    if (lead && !context.fastLoses) {
      leadSeconds = lead.seconds
      if (lead.seconds >= STORY_THRESHOLDS.leadLineMinSeconds) {
        // When a recorded hit is what cost the lead, the hit's own line says so.
        const culprit = incidents.find((incident) => incident.measured?.before === 1 && lead.lastTick >= incident.tick - 2 && lead.lastTick <= incident.measured.until)
        if (culprit) {
          culprit.extras = culprit.extras.filter((extra) => extra.rank !== 0)
          culprit.extras.push({ rank: 0, text: `Mất vị trí dẫn đầu sau tổng cộng ${Math.floor(lead.seconds)} giây ở hạng 1.` })
          culprit.weight += 3
        } else {
          incidents.push({
            tick: lead.lastTick, ms: (lead.lastTick / track.tickRate) * 1000, weight: 6, category: 'CONTEXT',
            text: `Mất vị trí dẫn đầu, sau tổng cộng ${Math.floor(lead.seconds)} giây ở hạng 1.`,
            extras: [], tone: 'neutral', evidence: 'track',
          })
        }
      }
    }
    if (context.inLosingZone) {
      const entry = track.zoneEntryTick(playerId, context.inLosingZone)
      if (entry !== null) {
        const entryMs = (entry / track.tickRate) * 1000
        // "From start to finish" only when the track never shows this duck outside the zone.
        const fromStart = entry <= track.firstTick
        incidents.push({
          tick: entry, ms: fromStart ? null : entryMs, weight: fromStart ? 2.5 : 6.5, category: 'CONTEXT',
          text: context.fastLoses
            ? (fromStart ? `Nằm trong top ${context.zoneSize} từ đầu đến cuối.` : `Lọt vào top ${context.zoneSize} và ở đó đến hết cuộc đua.`)
            : (fromStart ? 'Nằm trong nhóm dzịt từ đầu đến cuối.' : 'Rơi xuống nhóm dzịt và không ra được nữa.'),
          extras: [], tone: 'bad', evidence: 'track',
        })
      }
    }
  }

  const causal = incidents.filter((incident) => incident.category !== 'CONTEXT' && incident.category !== 'OWN')
  const hasEvidence = incidents.some((incident) => incident.category !== 'CONTEXT' && incident.weight >= STORY_THRESHOLDS.incidentMinWeight)

  // Suspect: the duck whose recorded hits on this one weigh most.
  const bySuspect = new Map<string, { weight: number; hits: number }>()
  for (const incident of incidents) {
    if (!incident.suspectId) continue
    const entry = bySuspect.get(incident.suspectId) ?? { weight: 0, hits: 0 }
    entry.weight += incident.weight
    entry.hits += 1
    bySuspect.set(incident.suspectId, entry)
  }
  const suspects = [...bySuspect].sort((left, right) => right[1].weight - left[1].weight || right[1].hits - left[1].hits || left[0].localeCompare(right[0]))
  const top = suspects[0] ?? null
  const weaponOf = (suspectId: string) => [...incidents].filter((incident) => incident.suspectId === suspectId && incident.exhibit).sort((left, right) => right.weight - left.weight || left.tick - right.tick)[0]?.exhibit ?? null
  const suspect = top ? { playerId: top[0], name: nameOf(top[0]), isGhost: context.isGhost(top[0]), hits: top[1].hits, weapon: weaponOf(top[0]) } : null
  const accomplices = suspects.slice(1).map(([id]) => ({ playerId: id, name: nameOf(id) }))

  // Cause: the heaviest category, unless the duck did it to itself.
  const weightOf = (category: Category) => causal.filter((incident) => incident.category === category).reduce((sum, incident) => sum + incident.weight, 0)
  const selfDestruct = [...incidents].filter((incident) => incident.selfDestruct).sort((left, right) => right.weight - left.weight || left.tick - right.tick)[0] ?? null
  const ranked = (['TICKET', 'ATTACK', 'RIVER', 'PHYSICS'] as const)
    .map((category) => ({ category, weight: weightOf(category) }))
    .filter((entry) => entry.weight > 0)
    .sort((left, right) => right.weight - left.weight)
  const heaviest = (category: Category) => [...incidents].filter((incident) => incident.category === category && incident.exhibit).sort((left, right) => right.weight - left.weight || left.tick - right.tick)[0] ?? null

  let cause: StoryCause
  let exhibit: StoryExhibit | null
  const notes: string[] = []
  const shieldedLosers = extra.chaosLoserIds ? [...extra.chaosLoserIds].filter((id) => extra.shieldedIds.has(id)) : []
  const passedDown = extra.chaosLoserIds !== null && !extra.chaosLoserIds.has(playerId) && shieldedLosers.length > 0
  const team = extra.groups.find((group) => group.includes(playerId)) ?? null
  const teamCard = (context.chaosType === 'DUO' || context.chaosType === 'CONSTRUCTORS') && team !== null
  const carried = teamCard && finalRank !== null && finalRank <= Math.ceil(context.fieldSize / 2)

  if (context.fastLoses) {
    cause = selfDestruct ? 'REVERSE_SELF' : 'REVERSE'
    exhibit = (selfDestruct?.exhibit ?? [...incidents].filter((incident) => incident.exhibit).sort((left, right) => right.weight - left.weight)[0]?.exhibit) ?? null
  } else if (selfDestruct) {
    cause = 'SELF'
    exhibit = selfDestruct.exhibit ?? null
  } else if (ranked.length > 0) {
    cause = ranked[0]!.category
    exhibit = heaviest(ranked[0]!.category)?.exhibit ?? null
  } else {
    cause = 'NO_EVIDENCE'
    exhibit = null
  }
  // A suspect always comes with the thing it used, even when the main cause is elsewhere.
  if (!exhibit && suspect) exhibit = suspect.weapon

  if (teamCard && team) {
    const mates = team.filter((id) => id !== playerId)
    if (mates.length > 0) {
      const described = mates.map((id) => `${nameOf(id)}${context.rankOf.has(id) ? ` (hạng ${context.rankOf.get(id)})` : ''}`).join(', ')
      notes.push(`Lá bài tuần này tính theo đội. Cùng đội: ${described}.`)
    }
  }
  if (passedDown) {
    notes.push(`Không nằm trong danh sách phạt của lá bài. ${shieldedLosers.map(nameOf).join(', ')} đã bật Khiên, Sẹo chuyển xuống theo Luật rừng.`)
  }

  let conclusionKey: StoryCause | 'ATTACK_MANY' = cause
  if (passedDown) conclusionKey = 'PASS_DOWN'
  else if (carried && cause !== 'SELF') conclusionKey = 'TEAM'
  else if (!context.fastLoses && cause !== 'SELF' && extra.ledOwnerId === playerId && leadSeconds >= STORY_THRESHOLDS.ledConclusionMinSeconds) conclusionKey = 'LED'
  else if (cause === 'ATTACK' && suspects.length >= 3) conclusionKey = 'ATTACK_MANY'
  const finalCause: StoryCause = conclusionKey === 'ATTACK_MANY' ? 'ATTACK' : conclusionKey

  const conclusion = fill(extra.pickConclusion(conclusionKey, playerId, { item: exhibit !== null, suspect: suspect !== null }), {
    name,
    suspect: suspect?.name ?? 'chưa rõ',
    item: exhibit?.label ?? 'tang vật chưa rõ',
    count: suspects.length,
    seconds: Math.floor(leadSeconds),
    rank: finalRank ?? '?',
    shielded: shieldedLosers.map(nameOf).join(', '),
  })

  // Timeline: the heaviest incidents, told in order.
  const chosen = [...incidents]
    .filter((incident) => incident.weight >= STORY_THRESHOLDS.incidentMinWeight)
    .sort((left, right) => right.weight - left.weight || right.tick - left.tick || left.text.localeCompare(right.text))
    .slice(0, STORY_THRESHOLDS.timelineMax)
    .sort((left, right) => left.tick - right.tick || right.weight - left.weight)
  const timeline: StoryLine[] = chosen.map((incident) => ({
    timeMs: incident.ms,
    time: incident.ms === null ? '--:--' : formatStoryTime(incident.ms),
    text: [incident.text, ...[...incident.extras].sort((left, right) => left.rank - right.rank).slice(0, STORY_THRESHOLDS.extrasMax).map((extra) => extra.text)].join(' '),
    evidence: incident.evidence,
    tone: incident.tone,
  }))

  const finishLine = finalRank !== null
    ? `Về đích hạng ${finalRank}/${context.fieldSize}${finishTimeMs !== null ? ` lúc ${formatStoryTime(finishTimeMs)}` : ''}.`
    : null

  return {
    report: {
      playerId, name, finalRank, fieldSize: context.fieldSize, finishTimeMs, finishLine,
      suspect: finalCause === 'REVERSE' || finalCause === 'REVERSE_SELF' ? null : suspect,
      accomplices: finalCause === 'REVERSE' || finalCause === 'REVERSE_SELF' ? [] : accomplices,
      selfInflicted: cause === 'SELF' || cause === 'REVERSE_SELF',
      exhibit, timeline, notes, cause: finalCause, conclusion, hasEvidence,
    },
    selfDestruct: cause === 'SELF' || cause === 'REVERSE_SELF' ? selfDestruct : null,
    leadSeconds,
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Awards

interface Tally {
  collisions: number
  landed: number
  victims: Set<string>
  setbacks: number
  blocked: number
  gains: number
}

function tallyEvents(context: Context): Map<string, Tally> {
  const tallies = new Map<string, Tally>()
  const of = (playerId: string) => {
    let tally = tallies.get(playerId)
    if (!tally) {
      tally = { collisions: context.collisions.get(playerId) ?? 0, landed: 0, victims: new Set(), setbacks: 0, blocked: 0, gains: 0 }
      tallies.set(playerId, tally)
    }
    return tally
  }
  for (const playerId of context.officialIds) of(playerId)
  const land = (attacker: string | null, victim: string | null) => {
    if (victim) of(victim).setbacks += 1
    if (attacker && attacker !== victim) {
      of(attacker).landed += 1
      if (victim) of(attacker).victims.add(victim)
    }
  }
  const blowHolders = new Set<string>()
  for (const event of context.events) {
    if (event.type === 'RIVER_EVENT_BEAT' && str(event.meta.kind) === 'TICKET_P0' && str(event.meta.beat) === 'BLOW' && event.src) blowHolders.add(`${event.tick}:${event.src}`)
  }
  for (const event of context.events) {
    switch (event.type) {
      case 'ROCKET_HIT': case 'MINI_ROCKET_HIT': case 'BANANA_HIT': case 'WILD_BANANA_HIT':
        land(event.src, event.tgt)
        break
      case 'HORN_USED': case 'WILD_HORN_USED':
        for (const target of strings(event.meta.targets)) land(event.src, target)
        break
      case 'HAZARD_HIT':
        if (event.src) of(event.src).setbacks += 1
        break
      case 'ROCKET_BLOCKED': case 'MINI_ROCKET_BLOCKED': case 'BANANA_BLOCKED': case 'WILD_BANANA_BLOCKED':
        if (event.tgt) of(event.tgt).blocked += 1
        break
      case 'HAZARD_DODGED':
        if (event.src) of(event.src).blocked += 1
        break
      case 'MOMENTUM_STOLEN': case 'PREDATOR_RUSH_STARTED':
        if (event.src) of(event.src).gains += 1
        break
      case 'GUARD_SURGE':
        // A glide is the duck's own item; only a blocked attack is someone else's trouble.
        if (event.src && event.meta.glide !== true && event.meta.blocked !== undefined) of(event.src).gains += 1
        break
      case 'RIVER_EVENT_STARTED': {
        const kind = str(event.meta.kind)
        const told = kind === 'QUACKEN' && context.events.some((other) => other.type === 'RIVER_EVENT_BEAT' && str(other.meta.kind) === 'QUACKEN' && str(other.meta.beat) !== 'MARK')
        if (told || !Array.isArray(event.meta.effects)) break
        for (const effect of event.meta.effects) {
          const playerId = effect && typeof effect === 'object' ? str((effect as { playerId?: unknown }).playerId) : ''
          const multiplier = effect && typeof effect === 'object' ? num((effect as { multiplier?: unknown }).multiplier) : null
          if (playerId && multiplier !== null && multiplier <= 1 - STORY_THRESHOLDS.riverEffectMin) of(playerId).setbacks += 1
        }
        break
      }
      case 'RIVER_EVENT_BEAT': {
        const kind = str(event.meta.kind)
        const beat = str(event.meta.beat)
        const value = num(event.meta.value)
        if (kind === 'QUACKEN' && beat === 'SLAM' && event.src) of(event.src).setbacks += 1
        if (kind === 'TICKET_P0' && beat === 'BLOW' && event.src) of(event.src).setbacks += 1
        if (kind === 'UFO' && beat === 'SWAP' && value !== null && value !== 0 && event.src && event.tgt) {
          of(value < 0 ? event.src : event.tgt).setbacks += 1
          of(value < 0 ? event.tgt : event.src).gains += 1
        }
        break
      }
      default:
        break
    }
  }
  return tallies
}

/** The official duck with strictly the highest score (at least `min`, and `lead` ahead of the next), or null. */
function strictTop(context: Context, score: (playerId: string) => number, min: number, lead = 1): { playerId: string; value: number } | null {
  const ranked = [...context.officialIds].map((playerId) => ({ playerId, value: score(playerId) })).sort((left, right) => right.value - left.value || left.playerId.localeCompare(right.playerId))
  const best = ranked[0]
  if (!best || best.value < min) return null
  if (ranked[1] && best.value - ranked[1].value < lead) return null
  return best
}

function buildAwards(context: Context, built: BuiltReport[], extra: { chaosLoserIds: Set<string> | null; shieldedIds: Set<string>; loserIds: Set<string> }): StoryAward[] {
  const { nameOf, track, raceId } = context
  const tallies = tallyEvents(context)
  const tally = (playerId: string) => tallies.get(playerId)!
  const candidates = new Map<StoryAwardId, { playerId: string; detail: string; evidence: StoryEvidence; title?: string }>()
  const standings = [...context.rankOf].sort((left, right) => left[1] - right[1]).map(([playerId]) => playerId)

  // Pha tự huỷ của tuần: a loser whose decisive incident was its own doing.
  const selfDestructs = built.filter((entry) => entry.selfDestruct).sort((left, right) => right.selfDestruct!.weight - left.selfDestruct!.weight || left.report.playerId.localeCompare(right.report.playerId))
  if (selfDestructs[0]) {
    const entry = selfDestructs[0]
    const at = entry.selfDestruct!.ms !== null ? `${formatStoryTime(entry.selfDestruct!.ms)} · ` : ''
    candidates.set('SELF_DESTRUCT', { playerId: entry.report.playerId, detail: `${at}${entry.selfDestruct!.text}`, evidence: 'events' })
  }

  // Thoát chết trong gang tấc: the last safe duck by finish time, or (track) one that left the losing ranks late.
  if (context.inLosingZone && context.zoneSize > 0 && context.zoneSize < standings.length) {
    const zone = context.inLosingZone
    const boundarySafe = context.fastLoses ? standings[context.zoneSize] : standings[standings.length - context.zoneSize - 1]
    const boundaryLoser = context.fastLoses ? standings[context.zoneSize - 1] : standings[standings.length - context.zoneSize]
    const safeMs = boundarySafe ? context.finishMs.get(boundarySafe) : undefined
    const loserMs = boundaryLoser ? context.finishMs.get(boundaryLoser) : undefined
    // Under Luật rừng the duck next to the cut can still take a passed-down Scar: then it did not escape.
    if (boundarySafe && boundaryLoser && !extra.loserIds.has(boundarySafe) && safeMs !== undefined && loserMs !== undefined && Math.abs(loserMs - safeMs) <= STORY_THRESHOLDS.narrowEscapeMaxMarginMs) {
      candidates.set('NARROW_ESCAPE', {
        playerId: boundarySafe,
        detail: context.fastLoses
          ? `Về sau ${nameOf(boundaryLoser)} ${marginSeconds(Math.abs(loserMs - safeMs))}: vừa đủ chậm để an toàn.`
          : `Về trước ${nameOf(boundaryLoser)} ${marginSeconds(Math.abs(loserMs - safeMs))}.`,
        evidence: 'events',
      })
    } else if (track) {
      const mark = track.markTick(STORY_THRESHOLDS.lateMarkProgress)
      if (mark !== null) {
        const escaped = standings
          .filter((playerId) => !zone(context.rankOf.get(playerId)!) && !extra.loserIds.has(playerId))
          .map((playerId) => ({ playerId, at: track.rankAt(playerId, mark) }))
          .filter((entry): entry is { playerId: string; at: number } => entry.at !== null && zone(entry.at))
          .sort((left, right) => (context.fastLoses ? left.at - right.at : right.at - left.at) || left.playerId.localeCompare(right.playerId))[0]
        if (escaped) {
          candidates.set('NARROW_ESCAPE', {
            playerId: escaped.playerId,
            detail: `Hạng ${escaped.at} khi vịt dẫn đầu chạm mốc ${Math.round(STORY_THRESHOLDS.lateMarkProgress * 100)}%, về đích hạng ${context.rankOf.get(escaped.playerId)}.`,
            evidence: 'track',
          })
        }
      }
    }
  }

  // Dẫn đầu … nhưng vẫn làm dzịt (track; not under REVERSE, where leading is the offence).
  if (track && !context.fastLoses) {
    const leads = standings.map((playerId) => ({ playerId, seconds: track.lead(playerId)?.seconds ?? 0 })).sort((left, right) => right.seconds - left.seconds)
    const loserLead = leads.filter((entry) => extra.loserIds.has(entry.playerId))[0]
    if (loserLead && loserLead.seconds >= STORY_THRESHOLDS.ledButLostMinSeconds) {
      const longest = leads[0]!.playerId === loserLead.playerId
      candidates.set('LED_BUT_LOST', {
        playerId: loserLead.playerId,
        detail: `Dẫn đầu ${Math.floor(loserLead.seconds)} giây${longest ? ', lâu nhất cuộc đua' : ''}. Về đích hạng ${context.rankOf.get(loserLead.playerId)}/${context.fieldSize}.`,
        evidence: 'track',
        title: longest ? undefined : 'Từng dẫn đầu nhưng vẫn làm dzịt',
      })
    }
  }

  // Cú lội ngược dòng (track).
  if (track) {
    const mark = track.markTick(STORY_THRESHOLDS.comebackMarkProgress)
    const minGain = context.fieldSize <= STORY_THRESHOLDS.smallLobby ? STORY_THRESHOLDS.comebackMinGainSmallLobby : STORY_THRESHOLDS.comebackMinGain
    if (mark !== null) {
      const best = standings
        .map((playerId) => ({ playerId, from: track.rankAt(playerId, mark), to: context.rankOf.get(playerId)! }))
        .filter((entry): entry is { playerId: string; from: number; to: number } => entry.from !== null && entry.from - entry.to >= minGain)
        .sort((left, right) => (right.from - right.to) - (left.from - left.to) || left.to - right.to)[0]
      if (best) {
        candidates.set('COMEBACK', {
          playerId: best.playerId,
          detail: `Hạng ${best.from} khi vịt dẫn đầu chạm mốc ${Math.round(STORY_THRESHOLDS.comebackMarkProgress * 100)}%, về đích hạng ${best.to}.`,
          evidence: 'track',
        })
      }
    }
  }

  // Reassign thần tốc: passed the P0 ticket on with almost no fuse left, and it did not come back to blow.
  const passes = context.events
    .filter((event) => event.type === 'RIVER_EVENT_BEAT' && str(event.meta.kind) === 'TICKET_P0' && str(event.meta.beat) === 'PASS' && event.src && event.tgt && context.officialIds.has(event.src))
    .map((event) => ({ event, fuse: num(event.meta.value) }))
    .filter((entry): entry is { event: Ev; fuse: number } => entry.fuse !== null && entry.fuse <= STORY_THRESHOLDS.ticketDodgerMaxFuseSeconds)
    .filter((entry) => !context.events.some((other) => other.type === 'RIVER_EVENT_BEAT' && str(other.meta.kind) === 'TICKET_P0' && str(other.meta.beat) === 'BLOW' && other.src === entry.event.src && other.tick >= entry.event.tick))
    .sort((left, right) => left.fuse - right.fuse || left.event.tick - right.event.tick)
  if (passes[0]) {
    const { event, fuse } = passes[0]
    candidates.set('TICKET_DODGER', { playerId: event.src!, detail: `${formatStoryTime(event.ms)} · Chuyển ticket P0 cho ${nameOf(event.tgt!)} khi SLA còn ${tenths(fuse)}s.`, evidence: 'events' })
  }

  // Đọc kỹ tài liệu: a Chaos loser that had a Season Shield up.
  if (extra.chaosLoserIds) {
    const saved = standings.filter((playerId) => extra.chaosLoserIds!.has(playerId) && extra.shieldedIds.has(playerId) && !extra.loserIds.has(playerId))
    const worst = saved[context.fastLoses ? 0 : saved.length - 1]
    if (worst) candidates.set('READ_THE_DOCS', { playerId: worst, detail: `Thuộc diện phạt của lá bài (hạng ${context.rankOf.get(worst)}). Đã bật Khiên từ trước.`, evidence: 'config' })
  }

  const maker = strictTop(context, (playerId) => tally(playerId).landed, STORY_THRESHOLDS.incidentMakerMin)
  if (maker) candidates.set('INCIDENT_MAKER', { playerId: maker.playerId, detail: `${maker.value} đòn trúng đích lên ${tally(maker.playerId).victims.size} vịt khác nhau.`, evidence: 'events' })

  const victim = strictTop(context, (playerId) => tally(playerId).setbacks, STORY_THRESHOLDS.physicsVictimMin, STORY_THRESHOLDS.physicsVictimLead)
  if (victim) candidates.set('PHYSICS_VICTIM', { playerId: victim.playerId, detail: `${victim.value} lần dính đòn, bẫy và thiên tai: nhiều nhất cuộc đua.`, evidence: 'events' })

  const beneficiary = strictTop(context, (playerId) => tally(playerId).gains, STORY_THRESHOLDS.beneficiaryMin)
  if (beneficiary) candidates.set('BENEFICIARY', { playerId: beneficiary.playerId, detail: `${beneficiary.value} lần được tăng tốc nhờ sự cố của vịt khác.`, evidence: 'events' })

  const collisionMedian = median([...context.officialIds].map((playerId) => tally(playerId).collisions))
  const collider = strictTop(context, (playerId) => tally(playerId).collisions, STORY_THRESHOLDS.collisionKingMin)
  if (collider && collider.value >= collisionMedian * STORY_THRESHOLDS.collisionKingMedianRatio) {
    candidates.set('COLLISION_KING', { playerId: collider.playerId, detail: `${collider.value} lần va chạm. Trung vị cả đoàn: ${tenths(collisionMedian)}.`, evidence: 'events' })
  }

  const firewall = strictTop(context, (playerId) => tally(playerId).blocked, STORY_THRESHOLDS.firewallMin)
  if (firewall) candidates.set('FIREWALL', { playerId: firewall.playerId, detail: `Chặn hoặc né ${firewall.value} đòn và bẫy.`, evidence: 'events' })

  const awards: StoryAward[] = []
  const perDuck = new Map<string, number>()
  for (const id of AWARD_PRIORITY) {
    const candidate = candidates.get(id)
    if (!candidate || awards.length >= STORY_THRESHOLDS.maxAwards) continue
    if (!context.officialIds.has(candidate.playerId)) continue
    const held = perDuck.get(candidate.playerId) ?? 0
    if (held >= STORY_THRESHOLDS.maxAwardsPerDuck) continue
    perDuck.set(candidate.playerId, held + 1)
    awards.push({
      id,
      title: candidate.title ?? AWARD_COPY[id].title,
      playerId: candidate.playerId,
      name: nameOf(candidate.playerId),
      detail: candidate.detail,
      quip: pick(AWARD_COPY[id].quips, raceId, `award:${id}`),
      evidence: candidate.evidence,
    })
  }
  return awards
}

// ─────────────────────────────────────────────────────────────────────────────
// Entry points

export function buildRaceStories(input: RaceStoriesInput): RaceStories {
  const raceId = String(input.raceId)
  const events = readEvents(input.events)
  const players = new Map<string, StoryPlayer>()
  for (const player of Array.isArray(input.players) ? input.players : []) {
    if (player && typeof player.playerId === 'string') players.set(player.playerId, player)
  }
  const nameOf = (playerId: string) => players.get(playerId)?.name || `Vịt #${playerId}`
  const isGhost = (playerId: string) => players.get(playerId)?.isGhost === true

  // Finish times and official standings.
  const finishMs = new Map<string, number>()
  for (const event of events) {
    if (event.type === 'DUCK_FINISHED' && event.src) finishMs.set(event.src, num(event.meta.finishTimeMs) ?? event.ms)
  }
  const given = (Array.isArray(input.standings) ? input.standings : []).filter((entry) => entry && typeof entry.playerId === 'string' && num(entry.rank) !== null && !isGhost(entry.playerId))
  const rankOf = new Map<string, number>()
  if (given.length > 0) {
    [...given].sort((left, right) => left.rank - right.rank || left.playerId.localeCompare(right.playerId)).forEach((entry, index) => {
      rankOf.set(entry.playerId, index + 1)
      const time = num(entry.finishTimeMs)
      if (time !== null) finishMs.set(entry.playerId, time)
    })
  } else {
    [...finishMs].filter(([playerId]) => !isGhost(playerId)).sort((left, right) => left[1] - right[1] || left[0].localeCompare(right[0])).forEach(([playerId], index) => rankOf.set(playerId, index + 1))
  }
  const officialIds = new Set<string>([...rankOf.keys(), ...[...players.keys()].filter((playerId) => !isGhost(playerId))])
  const fieldSize = Math.max(rankOf.size, officialIds.size)

  const finished = events.find((event) => event.type === 'RACE_FINISHED') ?? null
  const durationMs = Math.max(finished?.ms ?? 0, ...finishMs.values(), ...(events.length > 0 ? [events[events.length - 1]!.ms] : [0]))
  const lastTick = events.length > 0 ? events[events.length - 1]!.tick : 0
  const trackRate = num(input.track?.header?.tickRate)
  const tickRate = trackRate && trackRate > 0 ? trackRate : durationMs > 0 && lastTick > 0 ? Math.round(lastTick / (durationMs / 1000)) || 60 : 60

  // Who lost.
  const chaosType = str(input.chaos?.type) || 'NORMAL'
  const chaosLoserList = Array.isArray(input.chaos?.loserIds) ? strings(input.chaos!.loserIds) : null
  const chaosLoserIds = chaosLoserList && chaosLoserList.length > 0 ? new Set(chaosLoserList) : null
  const scarList = Array.isArray(input.loserIds) ? strings(input.loserIds) : null
  const losersKnown = scarList !== null || chaosLoserIds !== null
  const shieldedIds = new Set(strings(input.shieldedIds))
  const reportIds = (scarList ?? chaosLoserList ?? []).filter((playerId, index, list) => list.indexOf(playerId) === index && !isGhost(playerId))
  reportIds.sort((left, right) => (rankOf.get(left) ?? 999) - (rankOf.get(right) ?? 999) || left.localeCompare(right))
  const groups = (Array.isArray(input.chaos?.groups) ? input.chaos!.groups! : []).filter((group): group is readonly string[] => Array.isArray(group)).map((group) => strings(group))

  // The losing ranks: only for a card with a fixed rank boundary, and only from the card's own losers. Under
  // DUO, CONSTRUCTORS and BOUNTY_HUNT the losers depend on the whole standings at that moment, and Scar
  // recipients are the post-race penalty (Shields, Luật rừng), not a position: neither gives a rank zone.
  const fastLoses = chaosType === 'REVERSE'
  const zoneIds = FIXED_RANK_CARDS.has(chaosType) ? chaosLoserIds : null
  let inLosingZone: Context['inLosingZone'] = null
  let zoneSize = 0
  if (zoneIds && rankOf.size >= 2 && [...zoneIds].every((playerId) => rankOf.has(playerId)) && zoneIds.size < rankOf.size) {
    const ranks = [...zoneIds].map((playerId) => rankOf.get(playerId)!).sort((left, right) => left - right)
    const size = ranks.length
    const bottom = ranks.every((rank, index) => rank === rankOf.size - size + 1 + index)
    const topBlock = ranks.every((rank, index) => rank === index + 1)
    if (!fastLoses && bottom) {
      const cut = rankOf.size - size
      inLosingZone = (rank) => rank > cut
      zoneSize = size
    } else if (fastLoses && topBlock) {
      inLosingZone = (rank) => rank <= size
      zoneSize = size
    }
  }

  const collisions = new Map<string, number>()
  const collisionPairs = new Map<string, Map<string, number>>()
  for (const event of events) {
    if (event.type !== 'DUCK_COLLISION') continue
    for (const [own, other] of [[event.src, event.tgt], [event.tgt, event.src]] as const) {
      if (!own) continue
      collisions.set(own, (collisions.get(own) ?? 0) + 1)
      if (!other) continue
      const pairs = collisionPairs.get(own) ?? new Map<string, number>()
      pairs.set(other, (pairs.get(other) ?? 0) + 1)
      collisionPairs.set(own, pairs)
    }
  }

  const track = buildTrackView(input.track, officialIds)
  const context: Context = {
    raceId, events, durationMs, tickRate, complete: finished !== null, nameOf, isGhost, players, officialIds,
    rankOf, finishMs, fieldSize, chaosType, fastLoses, inLosingZone, zoneSize, track, collisions, collisionPairs,
  }

  const leads = reportIds
    .map((playerId) => ({ playerId, seconds: track?.lead(playerId)?.seconds ?? 0 }))
    .sort((left, right) => right.seconds - left.seconds || left.playerId.localeCompare(right.playerId))
  const ledOwnerId = leads[0] && leads[0].seconds > 0 ? leads[0].playerId : null
  const usedVariants = new Map<string, Set<number>>()
  const pickConclusion: ReportExtra['pickConclusion'] = (key, playerId, known) => {
    const variants = CONCLUSIONS[key]
    // A variant that names the exhibit or the suspect is out when the file has none.
    const usable = (index: number) => (known.item || !variants[index]!.includes('{item}')) && (known.suspect || !variants[index]!.includes('{suspect}'))
    const anyUsable = variants.some((_, index) => usable(index))
    const used = usedVariants.get(key) ?? new Set<number>()
    usedVariants.set(key, used)
    const start = storyHash(`${raceId}:conclusion:${playerId}:${key}`) % variants.length
    let index = start
    for (let tries = 0; tries < variants.length && (used.has(index) || (anyUsable && !usable(index))); tries += 1) index = (index + 1) % variants.length
    if (anyUsable && !usable(index)) {
      index = start
      for (let tries = 0; tries < variants.length && !usable(index); tries += 1) index = (index + 1) % variants.length
    }
    used.add(index)
    return variants[index]!
  }
  const built = reportIds.map((playerId) => buildReport(playerId, context, { chaosLoserIds, shieldedIds, groups, ledOwnerId, pickConclusion }))
  const loserIds = new Set(reportIds)
  const awards = events.length > 0 ? buildAwards(context, built, { chaosLoserIds, shieldedIds, loserIds }) : []
  const shieldSaved = chaosLoserIds && scarList
    ? [...chaosLoserIds].filter((playerId) => shieldedIds.has(playerId) && !loserIds.has(playerId)).sort((left, right) => (rankOf.get(left) ?? 999) - (rankOf.get(right) ?? 999) || left.localeCompare(right)).map((playerId) => ({ playerId, name: nameOf(playerId) }))
    : []

  return { raceId, losersKnown, hasTrack: track !== null, reports: built.map((entry) => entry.report), awards, shieldSaved }
}

/** The report as plain text, for pasting into a chat. */
export function raceStoriesAsText(stories: RaceStories): string {
  const lines: string[] = [`BIÊN BẢN ĐIỀU TRA SỰ CỐ #${stories.raceId} · ĐUA DZỊT`]
  for (const report of stories.reports) {
    lines.push('')
    lines.push(`Nạn nhân: ${report.name}${report.finalRank !== null ? ` (hạng ${report.finalRank}/${report.fieldSize})` : ''}`)
    const suspect = report.selfInflicted ? 'Chính chủ' : report.suspect ? `${report.suspect.name}${report.suspect.isGhost ? ' (vịt ma)' : ''}` : 'Không có'
    lines.push(`Nghi phạm: ${suspect}${!report.selfInflicted && report.accomplices.length > 0 ? ` (cùng ${report.accomplices.map((entry) => entry.name).join(', ')})` : ''}`)
    lines.push(`Tang vật: ${report.exhibit?.label ?? 'Không thu giữ được'}`)
    for (const note of report.notes) lines.push(`* ${note}`)
    if (report.timeline.length === 0) lines.push('- Không ghi nhận tác động nào từ vịt khác, vật phẩm hay dòng sông.')
    for (const line of report.timeline) lines.push(`- ${line.timeMs === null ? 'Cả cuộc đua:' : line.time} ${line.text}`)
    if (report.finishLine) lines.push(`- ${report.finishLine}`)
    lines.push(`KẾT LUẬN: ${report.conclusion}`)
  }
  if (stories.reports.length === 0) {
    lines.push('')
    lines.push(stories.losersKnown ? 'Không có vịt nào bị làm dzịt trong cuộc đua này.' : 'Chưa có danh sách vịt bị làm dzịt.')
  }
  if (stories.shieldSaved.length > 0) {
    lines.push('')
    lines.push(`Thoát án nhờ Khiên: ${stories.shieldSaved.map((entry) => entry.name).join(', ')}`)
  }
  if (stories.awards.length > 0) {
    lines.push('')
    lines.push('GIẢI THƯỞNG')
    for (const award of stories.awards) lines.push(`- ${award.title}: ${award.name}. ${award.detail} ${award.quip}`)
  }
  return lines.join('\n')
}
