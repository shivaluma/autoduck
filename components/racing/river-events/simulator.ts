import type PhaserType from 'phaser'
import type { RaceEvent } from '@/src/engine/protocol'
import { createParticleTextures, createRaceFxAnims, decorKey, iconKey, preloadRaceFx } from '../race-fx'
import { RIVER_EVENT_COPY, riverEventFeedLine, type RiverEventKind } from '../river-event-copy'
import { createRiverEventFx, type RiverEventFx } from '../river-event-fx'

/**
 * River event simulator for `/dev/race-fx`: a small river with fake ducks and a fake engine that feeds
 * `createRiverEventFx` the event sequence of docs/2027/06-race-mechanics.md (WARNING → STARTED → BEATs →
 * ENDED, with the contract's timing) and moves the ducks the way the real engine would, so every show can
 * be looked at without a race. Dev only: nothing here is imported by the race canvas.
 */

export const SIMULATED_KINDS = Object.keys(RIVER_EVENT_COPY) as RiverEventKind[]

export interface RiverSimulatorOptions {
  ducks: number
  reducedMotion: boolean
  mobile: boolean
  /** Passes the simulator's duck list as `allDucks`; off shows what the shows do when the canvas gives none. */
  allDucks: boolean
}

export interface RiverSimulator {
  play(kind: RiverEventKind): void
  /** Sends RACE_FINISHED in the middle of whatever is running. */
  finishRace(): void
  /** Stops the fake engine's event stream without an ENDED event (a dropped connection, a seek away). */
  cutOff(): void
  /** What a replay seek does: `RiverEventFx.reset()`. */
  seek(): void
  /** Live object counts, to check that nothing leaks across events. */
  /** `strays`: ducks a show has not handed back as it found them (avatar re-parented, or extra children left on the duck). */
  stats(): { objects: number; tweens: number; timers: number; strays: number; phase: string; tick: number }
  destroy(): void
}

const TICK_RATE = 60
const WARNING_SECONDS = 2.5
const DURATION: Record<RiverEventKind, number> = {
  FLASH_FLOOD: 4, WHIRLPOOL: 2.2, GUST: 3, BREAD_RAIN: 3, CROCODILE: 3.5, MOTHER_DUCK: 3, TICKET_P0: 7.5, QUACKEN: 1.5, UFO: 1.8, ROLLBACK: 1,
}
// The numbers of `river_balance` (crates/race-core/src/sim/river.rs): keep them in step by hand.
const TICKET_FUSE = 6
const TICKET_PENALTY = 1.5
const TICKET_PENALTY_MULTIPLIER = 0.4
const QUACKEN_FLING = 1.5
const QUACKEN_SLAM = 0.55
const UFO_SWAP_AT = 1.4
const UFO_SECOND_PAIR_FROM = 10
const UFO_PAIR_DISTANCE_SHARE = 0.25
const MOTHER_GAP_SHARE = 0.5
const ROLLBACK_SECONDS = 3
const NAMES = ['An', 'Bình', 'Chi', 'Dũng', 'Giang', 'Hà', 'Khoa', 'Linh', 'Minh', 'Nga', 'Oanh', 'Phúc']
const BODIES = ['sunshine', 'aqua', 'cherry', 'lime', 'grape', 'tangerine', 'sky', 'rose', 'mint', 'lavender', 'coral', 'peach']
const LOADOUT = ['nitro', 'banana', 'feather', 'magnet', 'bubble-shield', 'quack-horn'] as const
const RIVER_HALF_WIDTH = 210
const BASE_SPEED = 150

interface SimDuck {
  id: string
  name: string
  /** Distance swum (world x) and lane offset from the centre line. */
  x: number
  lane: number
  homeLane: number
  speed: number
  multiplier: number
  root: PhaserType.GameObjects.Container
  avatarNode: PhaserType.GameObjects.Container
  rankLabel: PhaserType.GameObjects.Text
  lastX: number
  lastY: number
  history: Array<{ x: number; lane: number }>
  /** How many children the duck's container had when it was built. */
  children: number
}

interface Running {
  kind: RiverEventKind
  /** Tick of the WARNING. */
  warnedAt: number
  startAt: number
  endAt: number
  started: boolean
  // Per-kind state of the fake engine
  lastId?: string
  holders?: Array<{ id: string; from: string | null; cooldownUntil: number; blown: boolean }>
  /** Ducks the warning named (`MARK`): the Quacken's prey, the first ticket holders. */
  marked?: string[]
  pairs?: Array<[string, string]>
  swapped?: boolean
  pace?: number
  /** Mother Duck's line: where its centre is, and each duck's place relative to it. */
  line?: { center: number; places: Map<string, number> }
  rewindFrom?: Map<string, Array<{ x: number; lane: number }>>
}

export function createRiverSimulator(Phaser: typeof PhaserType, parent: string, options: RiverSimulatorOptions): RiverSimulator {
  const width = options.mobile ? 720 : 1280
  const height = options.mobile ? 720 : 640
  let api: RiverSimulator | null = null
  const pending: Array<() => void> = []

  class Simulator extends Phaser.Scene {
    private ducks: SimDuck[] = []
    private fx: RiverEventFx | null = null
    private tick = 0
    private carry = 0
    private running: Running | null = null
    private feed!: PhaserType.GameObjects.Text
    private board!: PhaserType.GameObjects.Text
    private recent: string[] = []
    private lanes!: PhaserType.GameObjects.Graphics
    private decor: PhaserType.GameObjects.Image[] = []
    private random = Phaser.Math.RND

    constructor() { super('river-simulator') }

    preload() {
      preloadRaceFx(this)
      BODIES.forEach((body) => this.load.svg(`sim-body-${body}`, `/cosmetics/v2/bodyColor/body-${body}.svg`, { width: 280, height: 280 }))
      this.load.svg('sim-face', '/cosmetics/v2/face/face-happy.svg', { width: 280, height: 280 })
    }

    create() {
      createParticleTextures(this)
      createRaceFxAnims(this)
      this.cameras.main.setBackgroundColor('#2aa0d4')
      // Banks, lane marks and drifting lily pads: enough to see the ducks move.
      this.add.rectangle(0, -RIVER_HALF_WIDTH - 400, 4_000_000, 800, 0x6fbf5e).setDepth(1)
      this.add.rectangle(0, RIVER_HALF_WIDTH + 400, 4_000_000, 800, 0x6fbf5e).setDepth(1)
      this.add.rectangle(0, -RIVER_HALF_WIDTH - 8, 4_000_000, 22, 0xf3dfa2).setDepth(2)
      this.add.rectangle(0, RIVER_HALF_WIDTH + 8, 4_000_000, 22, 0xf3dfa2).setDepth(2)
      this.lanes = this.add.graphics().setDepth(5)
      for (let i = 0; i < 10; i += 1) {
        this.decor.push(this.add.image(i * 260, (i % 2 ? -1 : 1) * (RIVER_HALF_WIDTH - 26 - (i % 3) * 20), decorKey(i % 3 === 0 ? 'lotus' : 'lilypad')).setDisplaySize(54, 54).setDepth(7))
      }

      for (let index = 0; index < options.ducks; index += 1) this.addDuck(index)

      this.add.text(18, 16, '● RIVER EVENT SIMULATOR', { color: '#3dff8f', fontFamily: 'sans-serif', fontSize: '18px', fontStyle: 'bold', backgroundColor: '#100b20cc', padding: { x: 12, y: 8 } }).setScrollFactor(0).setDepth(1000)
      this.board = this.add.text(width - 22, 18, '', {
        color: '#ffffff', fontFamily: 'monospace', fontSize: '16px', fontStyle: 'bold', lineSpacing: 6, backgroundColor: '#100b20d9', padding: { x: 14, y: 12 },
      }).setOrigin(1, 0).setScrollFactor(0).setDepth(1000)
      this.feed = this.add.text(18, height - 18, '', {
        color: '#ffffff', fontFamily: 'sans-serif', fontSize: '17px', fontStyle: 'bold', lineSpacing: 7, backgroundColor: '#100b20d9', padding: { x: 14, y: 11 }, stroke: '#100b20', strokeThickness: 3,
      }).setOrigin(0, 1).setScrollFactor(0).setDepth(1000)

      this.fx = createRiverEventFx(this, {
        reducedMotion: options.reducedMotion, mobile: options.mobile,
        duckView: (playerId) => this.ducks.find((duck) => duck.id === playerId) ?? null,
        duckName: (playerId) => this.duck(playerId)?.name,
        ...(options.allDucks ? { allDucks: () => this.ducks } : {}),
      })
      this.events.once('shutdown', () => this.fx?.destroy())

      const camera = this.cameras.main
      const center = this.center()
      camera.zoom = 0.9
      camera.scrollX = center.x - width / (2 * camera.zoom)
      camera.scrollY = center.y - height / (2 * camera.zoom)

      api = {
        play: (kind) => this.play(kind),
        finishRace: () => { this.emit('RACE_FINISHED', {}); this.running = null; for (const duck of this.ducks) duck.multiplier = 1 },
        cutOff: () => { this.running = null; for (const duck of this.ducks) duck.multiplier = 1 },
        seek: () => { this.fx?.reset(); this.running = null; for (const duck of this.ducks) duck.multiplier = 1 },
        stats: () => ({
          objects: this.children.length, tweens: this.tweens.getTweens().length,
          timers: (this.time as unknown as { _active: unknown[] })._active.length,
          strays: this.ducks.filter((duck) => duck.avatarNode.parentContainer !== duck.root || duck.root.length !== duck.children || duck.root.getIndex(duck.avatarNode) !== 0).length,
          phase: this.running ? (this.running.started ? 'running' : 'warning') : 'idle', tick: this.tick,
        }),
        destroy: () => undefined,
      }
      for (const call of pending.splice(0)) call()
    }

    private addDuck(index: number) {
      const layer = 94 * (560 / 512)
      const layerY = (224 - 256) * (layer / 560)
      const avatarNode = this.add.container(0, 0, [
        this.add.image(0, layerY, `sim-body-${BODIES[index % BODIES.length]}`).setDisplaySize(layer, layer),
        this.add.image(0, layerY, 'sim-face').setDisplaySize(layer, layer),
      ])
      // The same bob the race canvas gives its ducks: a show must not fight it.
      if (!options.reducedMotion) this.tweens.add({ targets: avatarNode, y: -3, duration: 620 + (index % 4) * 70, delay: index * 90, yoyo: true, repeat: -1, ease: 'Sine.InOut' })
      const name = this.add.text(0, 42, NAMES[index % NAMES.length]!, { color: '#ffffff', fontFamily: 'sans-serif', fontSize: '15px', fontStyle: 'bold', stroke: '#100b20', strokeThickness: 5 }).setOrigin(0.5, 0)
      const rankLabel = this.add.text(0, 0, '', { color: '#100b20', fontFamily: '"Arial Black", Arial, sans-serif', fontSize: '14px' }).setOrigin(0.5)
      const rank = this.add.container(-38, -30, [this.add.circle(0, 0, 13, 0xfde047).setStrokeStyle(3, 0x100b20, 1), rankLabel])
      const loadout = [0, 1].map((slot) => this.add.container(-11 + slot * 22, -62, [
        this.add.circle(0, 0, 10, 0x100b20, 0.8).setStrokeStyle(2, 0xffffff, 0.7),
        this.add.image(0, 0, iconKey(LOADOUT[(index + slot * 2) % LOADOUT.length]!)).setDisplaySize(16, 16),
      ]))
      const lane = -RIVER_HALF_WIDTH * 0.72 + (index / Math.max(1, options.ducks - 1)) * RIVER_HALF_WIDTH * 1.44
      const x = 400 - ((index * 5) % options.ducks) * 62
      const root = this.add.container(x, lane, [avatarNode, name, rank, ...loadout]).setDepth(100 + index)
      this.ducks.push({
        id: `duck-${index + 1}`, name: NAMES[index % NAMES.length]!, x, lane, homeLane: lane, speed: BASE_SPEED + ((index * 7) % 5) * 3, multiplier: 1,
        root, avatarNode, rankLabel, lastX: x, lastY: lane, history: [], children: root.length,
      })
    }

    private center() {
      const x = this.ducks.reduce((sum, duck) => sum + duck.root.x, 0) / Math.max(1, this.ducks.length)
      const y = this.ducks.reduce((sum, duck) => sum + duck.root.y, 0) / Math.max(1, this.ducks.length)
      return { x, y }
    }

    private duck(id: string | undefined) { return this.ducks.find((duck) => duck.id === id) }
    /** Front first. */
    private ranked() { return [...this.ducks].sort((a, b) => b.x - a.x) }

    private emit(type: string, metadata: Record<string, unknown>, sourcePlayerId?: string, targetPlayerId?: string) {
      const raceEvent: RaceEvent = {
        raceId: 'river-simulator', type: type as RaceEvent['type'], tick: this.tick, timestampWithinRaceMs: Math.round((this.tick / TICK_RATE) * 1000),
        ...(sourcePlayerId ? { sourcePlayerId } : {}), ...(targetPlayerId ? { targetPlayerId } : {}), metadata,
      }
      this.fx?.handle(raceEvent)
      const line = riverEventFeedLine(raceEvent, { source: this.duck(sourcePlayerId)?.name, target: this.duck(targetPlayerId)?.name })
      if (line) {
        this.recent = [line, ...this.recent].slice(0, 3)
        this.feed.setText(this.recent.join('\n'))
      }
    }

    private beat(kind: RiverEventKind, beat: string, value: number, source?: string, target?: string) {
      this.emit('RIVER_EVENT_BEAT', { kind, slot: 'mid', beat, value }, source, target)
    }

    private play(kind: RiverEventKind) {
      if (this.running) {
        // One event at a time, as in the engine: end the old one first.
        if (this.running.started) this.emit('RIVER_EVENT_ENDED', { kind: this.running.kind, slot: 'mid' })
        for (const duck of this.ducks) duck.multiplier = 1
      }
      const startAt = this.tick + Math.round(WARNING_SECONDS * TICK_RATE)
      this.running = { kind, warnedAt: this.tick, startAt, endAt: startAt + Math.round(DURATION[kind] * TICK_RATE), started: false }
      this.emit('RIVER_EVENT_WARNING', { kind, slot: 'mid', startTick: startAt, warningSeconds: WARNING_SECONDS, durationSeconds: DURATION[kind] })
      // The targets are picked now, and named by MARK beats on the warning's own tick.
      const run = this.running
      const ranked = this.ranked()
      const count = ranked.length
      const pick = (amount: number) => this.random.shuffle([...this.ducks]).slice(0, amount)
      if (kind === 'QUACKEN') run.marked = pick(Math.max(2, Math.round(count / 3))).map((duck) => duck.id)
      else if (kind === 'TICKET_P0') run.marked = pick(count >= 10 ? 2 : 1).map((duck) => duck.id)
      else if (kind === 'UFO') {
        // The two ducks of a pair are a quarter of the field apart in the running order.
        const distance = Math.max(1, Math.round(count * UFO_PAIR_DISTANCE_SHARE))
        const taken = new Set<string>()
        run.pairs = []
        for (const first of this.random.shuffle([...ranked])) {
          if (run.pairs.length >= (count >= UFO_SECOND_PAIR_FROM ? 2 : 1)) break
          if (taken.has(first.id)) continue
          const place = ranked.indexOf(first)
          const options = this.random.frac() < 0.5 ? [place - distance, place + distance] : [place + distance, place - distance]
          const second = options.map((other) => ranked[other]).find((other) => other && !taken.has(other.id))
          if (!second) continue
          taken.add(first.id).add(second.id)
          run.pairs.push([first.id, second.id])
        }
      }
      for (const id of run.marked ?? []) this.beat(kind, 'MARK', WARNING_SECONDS, id)
      for (const [first, second] of run.pairs ?? []) this.beat(kind, 'MARK', WARNING_SECONDS, first, second)
    }

    /** RIVER_EVENT_STARTED and this tick's beats, in the engine's order: STARTED first. */
    private begin(run: Running) {
      const { kind } = run
      const ranked = this.ranked()
      const count = ranked.length
      const effects: Array<{ playerId: string; multiplier: number }> = []
      const beats: Array<() => void> = []
      if (kind === 'FLASH_FLOOD') {
        const lead = ranked[0]!.x
        const span = Math.max(1, lead - ranked[count - 1]!.x)
        for (const duck of ranked) duck.multiplier = 1 + 0.18 * ((lead - duck.x) / span)
      } else if (kind === 'WHIRLPOOL') {
        [0.78, 0.84, 0.9].forEach((multiplier, index) => { if (ranked[index]) ranked[index].multiplier = multiplier })
      } else if (kind === 'GUST') {
        for (const duck of ranked) duck.multiplier = 1 + this.random.realInRange(-0.14, 0.13)
      } else if (kind === 'BREAD_RAIN') {
        const half = Math.floor(count / 2)
        ranked.slice(count - half).forEach((duck, index) => { duck.multiplier = 1 + 0.13 * ((index + 1) / half) })
      } else if (kind === 'CROCODILE') {
        const last = ranked[count - 1]!
        last.multiplier = 1.14
        if (ranked[count - 2]) ranked[count - 2]!.multiplier = 1.07
        run.lastId = last.id
        beats.push(() => this.beat(kind, 'CHASE', 1.14, last.id))
      } else if (kind === 'MOTHER_DUCK') {
        run.pace = this.ducks.reduce((sum, duck) => sum + duck.speed, 0) / count
        const center = this.ducks.reduce((sum, duck) => sum + duck.x, 0) / count
        // The order is kept and the gaps shrink: every duck's place is its old one, at a share of the distance.
        run.line = { center, places: new Map(this.ducks.map((duck) => [duck.id, (duck.x - center) * MOTHER_GAP_SHARE])) }
      } else if (kind === 'TICKET_P0') {
        run.holders = (run.marked ?? []).map((id) => ({ id, from: null, cooldownUntil: 0, blown: false }))
        for (const holder of run.holders) {
          this.duck(holder.id)!.multiplier = 1.1
          beats.push(() => this.beat(kind, 'ASSIGN', TICKET_FUSE, holder.id))
        }
      } else if (kind === 'QUACKEN') {
        for (const duck of (run.marked ?? []).map((id) => this.duck(id)!)) {
          const flung = this.random.frac() < 0.5
          duck.multiplier = flung ? QUACKEN_FLING : QUACKEN_SLAM
          beats.push(() => this.beat(kind, flung ? 'FLING' : 'SLAM', duck.multiplier, duck.id))
        }
      } else if (kind === 'UFO') {
        for (const [first, second] of run.pairs ?? []) beats.push(() => this.beat(kind, 'ABDUCT', 0, first, second))
      } else if (kind === 'ROLLBACK') {
        const back = Math.round(ROLLBACK_SECONDS * TICK_RATE)
        run.rewindFrom = new Map(this.ducks.map((duck) => [duck.id, duck.history.slice(-back - 1)]))
        beats.push(() => this.beat(kind, 'REWIND', ROLLBACK_SECONDS))
      }
      for (const duck of this.ducks) if (Math.abs(duck.multiplier - 1) > 0.004) effects.push({ playerId: duck.id, multiplier: Number(duck.multiplier.toFixed(3)) })
      run.started = true
      this.emit('RIVER_EVENT_STARTED', { kind, slot: 'mid', endTick: run.endAt, durationSeconds: DURATION[kind], effects })
      for (const send of beats) send()
    }

    /** One engine tick of the running event. */
    private during(run: Running) {
      const { kind } = run
      const since = (this.tick - run.startAt) / TICK_RATE
      if (kind === 'CROCODILE') {
        const ranked = this.ranked()
        for (const duck of ranked) duck.multiplier = 1
        const last = ranked[ranked.length - 1]!
        last.multiplier = 1.14
        if (ranked[ranked.length - 2]) ranked[ranked.length - 2]!.multiplier = 1.07
        // The fake pack is spread wider than a real one: an extra shove so last place changes hands on cue.
        last.x += 1.1
        if (last.id !== run.lastId) {
          run.lastId = last.id
          this.beat(kind, 'CHASE', 1.14, last.id)
        }
      } else if (kind === 'TICKET_P0' && run.holders) {
        for (const holder of run.holders) {
          const duck = this.duck(holder.id)
          if (!duck || holder.blown) continue
          if (since >= TICKET_FUSE) {
            holder.blown = true
            duck.multiplier = TICKET_PENALTY_MULTIPLIER
            this.beat(kind, 'BLOW', TICKET_PENALTY, duck.id)
            continue
          }
          // The holder steers at the nearest duck; touching it hands the ticket over.
          // (Not straight back to whoever passed it: the preview is nicer when the ticket travels.)
          const others = this.ducks.filter((other) => other !== duck && other.id !== holder.from && !run.holders!.some((entry) => entry.id === other.id))
          const nearest = others.sort((a, b) => Math.hypot(a.x - duck.x, a.lane - duck.lane) - Math.hypot(b.x - duck.x, b.lane - duck.lane))[0]
          if (!nearest) continue
          duck.lane += Math.sign(nearest.lane - duck.lane) * Math.min(Math.abs(nearest.lane - duck.lane), 1.6)
          duck.x += Math.sign(nearest.x - duck.x) * 0.9
          if (this.tick >= holder.cooldownUntil && Math.hypot(nearest.x - duck.x, nearest.lane - duck.lane) < 62) {
            duck.multiplier = 1
            nearest.multiplier = 1.1
            holder.from = duck.id
            holder.id = nearest.id
            holder.cooldownUntil = this.tick + Math.round(0.6 * TICK_RATE)
            this.beat(kind, 'PASS', Number((TICKET_FUSE - since).toFixed(2)), duck.id, nearest.id)
          }
        }
      } else if (kind === 'UFO' && run.pairs && !run.swapped && since >= UFO_SWAP_AT) {
        run.swapped = true
        for (const [aId, bId] of run.pairs) {
          const a = this.duck(aId)!
          const b = this.duck(bId)!
          const gain = (b.x - a.x) / 6000
          ;[a.x, b.x] = [b.x, a.x]
          ;[a.lane, b.lane] = [b.lane, a.lane]
          ;[a.homeLane, b.homeLane] = [b.homeLane, a.homeLane]
          this.beat(kind, 'SWAP', Number(gain.toFixed(4)), aId, bId)
        }
      }
    }

    private finishEvent(run: Running) {
      for (const duck of this.ducks) duck.multiplier = 1
      this.running = null
      this.emit('RIVER_EVENT_ENDED', { kind: run.kind, slot: 'mid' })
    }

    private step() {
      this.tick += 1
      const run = this.running
      if (run && !run.started && this.tick >= run.startAt) this.begin(run)
      if (run?.started) this.during(run)
      const dt = 1 / TICK_RATE
      const rewinding = run?.started && run.kind === 'ROLLBACK' ? run : null
      const herding = run?.started && run.kind === 'MOTHER_DUCK' ? run : null
      const ranks = herding ? this.ranked() : []
      if (herding?.line) herding.line.center += (herding.pace ?? BASE_SPEED) * dt
      for (const duck of this.ducks) {
        if (rewinding?.rewindFrom) {
          // Back along its own path: three seconds of history in one.
          const path = rewinding.rewindFrom.get(duck.id) ?? []
          const t = Math.min(1, (this.tick - rewinding.startAt) / Math.max(1, rewinding.endAt - rewinding.startAt))
          const at = path[Math.round((path.length - 1) * (1 - t))]
          if (at) { duck.x = at.x; duck.lane = at.lane }
          continue
        }
        if (herding) {
          // Two abreast behind Mother Duck: odd ranks left of the centre line, even ranks right.
          const rank = ranks.indexOf(duck) + 1
          const target = rank % 2 ? -46 : 46
          duck.lane += (target - duck.lane) * 0.05
          // Ducks ahead of their place slow down, ducks behind it catch up; the line itself swims at the pace.
          const pace = herding.pace ?? BASE_SPEED
          const place = herding.line ? herding.line.center + (herding.line.places.get(duck.id) ?? 0) : duck.x
          duck.x += Math.min(pace * 1.7, Math.max(pace * 0.45, pace + (place - duck.x) * 2.4)) * dt
        } else {
          const wander = Math.sin((this.tick + duck.homeLane * 7) / 90) * 5
          duck.x += (duck.speed + wander) * duck.multiplier * dt
          if (!(run?.started && run.kind === 'TICKET_P0' && run.holders?.some((holder) => holder.id === duck.id && !holder.blown))) duck.lane += (duck.homeLane - duck.lane) * 0.01
        }
        duck.history.push({ x: duck.x, lane: duck.lane })
        if (duck.history.length > TICK_RATE * 5) duck.history.shift()
      }
      if (run?.started && this.tick >= run.endAt) this.finishEvent(run)
    }

    update(_time: number, delta: number) {
      this.carry += Math.min(delta, 1000)
      while (this.carry >= 1000 / TICK_RATE) { this.carry -= 1000 / TICK_RATE; this.step() }

      // The race canvas' own smoothing, lean and camera, so the shows meet the same motion here.
      const smoothing = 1 - Math.exp(-delta / 85)
      for (const duck of this.ducks) {
        duck.root.x += (duck.x - duck.root.x) * smoothing
        duck.root.y += (duck.lane - duck.root.y) * smoothing
        if (!options.reducedMotion) {
          const vx = duck.root.x - duck.lastX
          const vy = duck.root.y - duck.lastY
          const lean = Math.abs(vx) + Math.abs(vy) > 0.05 ? Phaser.Math.Clamp(Math.atan2(vy, Math.max(0.5, vx)) * 0.55, -0.22, 0.22) : 0
          duck.avatarNode.rotation += (lean - duck.avatarNode.rotation) * 0.12
        }
        duck.lastX = duck.root.x
        duck.lastY = duck.root.y
      }
      const ranked = this.ranked()
      ranked.forEach((duck, index) => { duck.rankLabel.setText(String(index + 1)); duck.root.setDepth(100 + ranked.length - index) })
      this.board.setText(ranked.map((duck, index) => `${String(index + 1).padStart(2)}. ${duck.name}`).join('\n'))

      const center = this.center()
      const xs = this.ducks.map((duck) => duck.root.x)
      const spread = Math.max(...xs) - Math.min(...xs)
      const camera = this.cameras.main
      const zoom = options.reducedMotion ? 0.82 : Phaser.Math.Clamp(width / Math.max(900, spread + 520), 0.62, 1.08)
      camera.zoom += (zoom - camera.zoom) * 0.035
      camera.scrollX += (center.x - width / (2 * camera.zoom) - camera.scrollX) * 0.045
      camera.scrollY += (center.y - height / (2 * camera.zoom) - camera.scrollY) * 0.045

      // Lane dashes and lily pads recycled around the camera.
      const left = camera.midPoint.x - width / camera.zoom
      const right = camera.midPoint.x + width / camera.zoom
      this.lanes.clear().fillStyle(0xffffff, 0.16)
      for (let x = Math.floor(left / 160) * 160; x < right; x += 160) {
        for (const y of [-RIVER_HALF_WIDTH * 0.5, 0, RIVER_HALF_WIDTH * 0.5]) this.lanes.fillRoundedRect(x, y - 2, 70, 4, 2)
      }
      for (const pad of this.decor) {
        if (pad.x < left - 80) pad.x += Math.ceil((right - left + 160) / 260) * 260
        else if (pad.x > right + 80) pad.x -= Math.ceil((right - left + 160) / 260) * 260
      }
    }
  }

  const game = new Phaser.Game({
    type: Phaser.AUTO, parent, backgroundColor: '#2aa0d4', width, height, scene: Simulator,
    render: { antialias: true, roundPixels: false },
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  })

  const whenReady = (call: () => void) => { if (api) call(); else pending.push(call) }
  return {
    play: (kind) => whenReady(() => api!.play(kind)),
    finishRace: () => whenReady(() => api!.finishRace()),
    cutOff: () => whenReady(() => api!.cutOff()),
    seek: () => whenReady(() => api!.seek()),
    stats: () => api?.stats() ?? { objects: 0, tweens: 0, timers: 0, strays: 0, phase: 'loading', tick: 0 },
    destroy: () => game.destroy(true),
  }
}
