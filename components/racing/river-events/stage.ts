import type PhaserType from 'phaser'
import type { RaceFxSheetKey } from '@/lib/race-fx/manifest'
import { callout, loopSprite, playFx, type CalloutTone } from '../race-fx'

/**
 * What the river event shows (one module per event kind in this folder) build on: the canvas' ducks, a
 * scope that owns everything a show creates, the avatar rig that lets a show lift, dunk or flip a duck,
 * and the banner. `components/racing/river-event-fx.ts` implements the stage and runs the shows.
 */

/** A duck of the race canvas. `avatarNode` is the inner container with the duck art; the canvas bobs and leans it. */
export interface DuckAnchor {
  root: PhaserType.GameObjects.Container
  avatarNode?: PhaserType.GameObjects.Container
}

export interface Point { x: number; y: number }

/**
 * Everything a show creates goes through a scope, so one `clear()` removes it all: sprites, timers,
 * tweens, emitters and per-frame callbacks. The stage clears every scope when the event is over, when a
 * new one is announced, when the replay seeks and when the scene shuts down.
 */
export interface Scope {
  add<T extends PhaserType.GameObjects.GameObject>(object: T): T
  /** Runs once after `delay` ms, then `repeat` more times at the same interval. */
  later(delay: number, callback: () => void, repeat?: number): PhaserType.Time.TimerEvent
  every(delay: number, callback: () => void): PhaserType.Time.TimerEvent
  tween(config: PhaserType.Types.Tweens.TweenBuilderConfig): PhaserType.Tweens.Tween
  emitter<T extends PhaserType.GameObjects.Particles.ParticleEmitter>(emitter: T): T
  /** Runs every frame, after the canvas has moved the ducks, until the scope is cleared. `delta` is in ms. */
  onUpdate(callback: (delta: number) => void): void
  /**
   * Removes everything the scope owns. Emitters stop and let their last particles fade, unless `hard`:
   * then they go at once (a seek or a restart: nothing of the old moment may stay on screen).
   */
  clear(hard?: boolean): void
}

/**
 * A duck's avatar moved into a wrapper the show owns. The canvas keeps tweening the avatar itself (bob,
 * lean, spin, squash), so a show never touches it: it moves, scales, turns and fades the wrapper instead,
 * and the two never fight over a property. `shadow` stays on the water under the duck.
 */
export interface Rig {
  view: DuckAnchor
  lift: PhaserType.GameObjects.Container
  shadow: PhaserType.GameObjects.Ellipse
}

export interface RiverBanner {
  /** Replaces the banner's title and line (an event that changes phase, such as the ticket's SLA running out). */
  text(title: string, subtitle: string, accent?: string): void
  /** Replaces only the line under the title, keeping the banner as it is (the warning naming its targets). */
  line(subtitle: string): void
  /** Restarts the timer bar for `seconds`. */
  time(seconds: number): void
  /** Screen y of the banner's lower edge: screen-space props go below it. */
  bottom: number
}

export interface RiverStage {
  scene: PhaserType.Scene
  reducedMotion: boolean
  mobile: boolean
  width: number
  height: number
  banner: RiverBanner
  /**
   * Screen-space layer (banner, glyphs, stamps). It is counter-scaled against the camera zoom, so a child
   * at (x, y) is drawn at exactly that canvas pixel at its natural size whatever the camera does.
   */
  screen: PhaserType.GameObjects.Container
  duckView(playerId: string | null | undefined): DuckAnchor | null
  /** A duck's display name, when the canvas gave a way to look it up. */
  name(playerId: string | null | undefined): string | null
  /** Every duck in the race: the canvas' list when it gives one, otherwise every duck seen in an event so far. */
  ducks(): DuckAnchor[]
  /** The part of the world the camera shows right now. */
  view(): { left: number; right: number; top: number; bottom: number; centerX: number; centerY: number }
  /** World position of a canvas pixel. */
  toWorld(screenX: number, screenY: number): Point
  scope(): Scope
  /** Takes over a duck's avatar (see `Rig`); null when the canvas gave no `avatarNode` or the duck is gone. */
  rig(view: DuckAnchor): Rig | null
  /** Hands the avatar back to the canvas exactly as it was. */
  release(view: DuckAnchor): void
  /** Screen tint: `alpha` 0 clears it. */
  tint(color: number, alpha: number, duration: number): void
  callout(x: number, y: number, label: string, tone: CalloutTone, size?: number): void
  /** One-shot effect at a world position; skipped with reduced motion. */
  burst(key: RaceFxSheetKey, x: number, y: number, size: number): void
  shake(duration: number, intensity: number): void
}

/** One event's show. A new one is made each time an event is announced. */
export interface RiverShow {
  /** RIVER_EVENT_WARNING: the telegraph. */
  warn?(seconds: number): void
  /** RIVER_EVENT_STARTED. Also called without a warning before it (a replay that seeks into an event). */
  start(seconds: number, effects: RiverEffect[]): void
  /**
   * RIVER_EVENT_BEAT. `MARK` beats come during the warning (they name who the event will hit); every
   * other beat comes after `start`.
   */
  beat?(beat: string, source: DuckAnchor | null, target: DuckAnchor | null, value: number, ids: { source: string | null; target: string | null }): void
  /**
   * RIVER_EVENT_ENDED, or the event's time is up without one (the race ended, the replay moved on).
   * Returns how many ms the goodbye takes; the stage clears everything after that.
   */
  end?(): number
}

export interface RiverEffect { playerId: string; multiplier: number }

export type RiverShowFactory = (stage: RiverStage) => RiverShow

export const DEPTH = {
  /** Under the water traffic: shadows of things below the surface. */
  deep: 62,
  /** On the water, just under the ducks (which start at 100). */
  water: 98,
  /** Flying over the ducks. */
  air: 955,
  /** Screen weather, under the HUD. */
  weather: 986,
} as const

export const isAlive = (view: DuckAnchor | null | undefined): view is DuckAnchor => Boolean(view?.root.active && view.root.scene)

export const percentOf = (multiplier: number) => Math.round((multiplier - 1) * 100)

/** "▲ +14%" / "▼ -65%", or any short label, on a pill above a duck for as long as the scope lives. */
export function pill(stage: RiverStage, scope: Scope, view: DuckAnchor, label: string, good: boolean, y = -66) {
  const text = stage.scene.add.text(0, y, label, {
    fontFamily: '"Arial Black", "Arial", sans-serif', fontSize: '13px', fontStyle: 'bold',
    color: good ? '#052e16' : '#450a0a', backgroundColor: good ? '#86efac' : '#fca5a5', padding: { x: 7, y: 3 },
    stroke: good ? '#bbf7d0' : '#fecaca', strokeThickness: 1,
  }).setOrigin(0.5)
  view.root.add(text)
  scope.add(text)
  if (!stage.reducedMotion) scope.tween({ targets: text, y: y - 6, duration: 420, yoyo: true, repeat: -1, ease: 'Sine.InOut' })
  return text
}

export const speedPill = (stage: RiverStage, scope: Scope, view: DuckAnchor, multiplier: number) => {
  const percent = percentOf(multiplier)
  return pill(stage, scope, view, `${percent > 0 ? '▲ +' : '▼ '}${percent}%`, percent > 0)
}

/** A looping sheet parented to a duck: `under` puts it below the duck art, otherwise on top of everything. */
export function attach(stage: RiverStage, scope: Scope, view: DuckAnchor, key: RaceFxSheetKey, x: number, y: number, size: number, under = false, startFrame = 0) {
  const sprite = loopSprite(stage.scene, key, x, y, size, startFrame)
  if (under) view.root.addAt(sprite, 0)
  else view.root.add(sprite)
  scope.add(sprite)
  if (!stage.reducedMotion) {
    sprite.setScale(sprite.scaleX * 0.2, sprite.scaleY * 0.2)
    scope.tween({ targets: sprite, displayWidth: size, displayHeight: size, duration: 280, ease: 'Back.Out' })
  }
  return sprite
}

/**
 * "This duck is next": the target ring and a label on a duck the warning has named (`MARK` beat), for as
 * long as the scope lives. The show clears that scope when the event starts.
 */
export function targetMark(stage: RiverStage, scope: Scope, view: DuckAnchor, label: string, background?: string, startFrame = 0) {
  const ring = attach(stage, scope, view, 'target-lock', 0, -2, 104, false, startFrame)
  const tag = pill(stage, scope, view, label, false, -72)
  // The ring's art is red whatever happens; a pair's colour goes on the label.
  if (background) tag.setBackgroundColor(background).setColor('#0b1026').setStroke('#ffffff', 1)
  return ring
}

/** "An, Bình, Chi" for a banner line: long names are cut so the list stays on one line. */
export function nameList(names: string[], separator = ', ', budget = 34) {
  const joined = names.join(separator)
  if (joined.length <= budget || names.length === 0) return joined
  const each = Math.max(4, Math.floor((budget - separator.length * (names.length - 1)) / names.length))
  return names.map((name) => (name.length > each ? `${name.slice(0, each - 1).trimEnd()}…` : name)).join(separator)
}

/** A looping sheet in the world (not parented to a duck). */
export function worldSprite(stage: RiverStage, scope: Scope, key: RaceFxSheetKey, x: number, y: number, size: number, depth: number, startFrame = 0) {
  return scope.add(loopSprite(stage.scene, key, x, y, size, startFrame).setDepth(depth))
}

/** Frame-rate independent easing factor: the share of the remaining distance to cover this frame. */
export const approach = (delta: number, halfLifeMs: number) => 1 - Math.exp(-delta / halfLifeMs)

/** The duck furthest back (smallest x: the river runs left to right) and the one furthest ahead. */
export function packEnds(ducks: DuckAnchor[]) {
  let back: DuckAnchor | null = null
  let front: DuckAnchor | null = null
  let sumX = 0
  let sumY = 0
  let count = 0
  for (const duck of ducks) {
    if (!isAlive(duck)) continue
    if (!back || duck.root.x < back.root.x) back = duck
    if (!front || duck.root.x > front.root.x) front = duck
    sumX += duck.root.x
    sumY += duck.root.y
    count += 1
  }
  return { back, front, center: count ? { x: sumX / count, y: sumY / count } : null }
}

export { callout, playFx, loopSprite }
export type { CalloutTone }
