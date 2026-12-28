import type PhaserType from 'phaser'
import type { RaceFxSheetKey } from '@/lib/race-fx/manifest'
import type { RaceEvent } from '@/src/engine/protocol'
import { callout, iconKey, loopSprite, playFx, type CalloutTone } from './race-fx'
import { isRiverBeat, isRiverEventKind, RIVER_EVENT_COPY, type RiverEventKind } from './river-event-copy'
import { crocodileShow } from './river-events/crocodile'
import { motherDuckShow } from './river-events/mother-duck'
import { quackenShow } from './river-events/quacken'
import { rollbackShow } from './river-events/rollback'
import { isAlive, type DuckAnchor, type Rig, type RiverEffect, type RiverShow, type RiverShowFactory, type RiverStage, type Scope } from './river-events/stage'
import { ticketShow } from './river-events/ticket-p0'
import { ufoShow } from './river-events/ufo'

/**
 * Screen effects of the river events (engine `crates/race-core/src/sim/river.rs`), in the Race FX style
 * (docs/race-fx.md):
 *
 * - a comic banner plate that drops in with the event's icon, a 3-2-1 countdown while the event is
 *   announced and a timer bar while it runs;
 * - a tint and screen-space weather (rain, wind streaks and leaves, falling loaves);
 * - for the four S3.17 events, a sprite on every duck the event speeds up or slows down (a surf wave
 *   pushing it, a vortex under it, wind curls, a loaf to chase), with its "+12%" / "-22%" on a pill;
 * - for the six events of the 2027 edition (S3.18), a show of its own in `./river-events`: the crocodile,
 *   Mother Duck, the P0 ticket, the Quacken, the UFO and the rollback.
 *
 * Everything follows the engine's RIVER_EVENT_* events; nothing here affects the race. Nothing depends
 * on RIVER_EVENT_ENDED arriving: an event whose time is up, a finished race and a replay that seeks all
 * clear the stage.
 */

interface RiverEventFxOptions {
  reducedMotion: boolean
  mobile: boolean
  duckView: (playerId: string) => DuckAnchor | null
  /**
   * Every duck in the race. Optional: without it the shows only know the ducks named in an event so far,
   * which is enough for most of them (Mother Duck's roll call and the reversed wakes of the rollback want
   * the whole field).
   */
  allDucks?: () => Iterable<DuckAnchor>
  /**
   * A duck's display name. Optional: with it the warning banner names the ducks an event has picked
   * (`MARK` beats); without it the ducks are only marked on the river.
   */
  duckName?: (playerId: string) => string | null | undefined
}

export interface RiverEventFx {
  /** Plays the effects of a RIVER_EVENT_* event; ignores every other event. */
  handle: (raceEvent: RaceEvent) => void
  /** Drops every effect at once and gives the ducks back untouched (a replay seek, a restart). */
  reset: () => void
  destroy: () => void
}

/** A Map, not an object: a lookup by a string from the stream must never reach an inherited key. */
const SHOWS = new Map<RiverEventKind, RiverShowFactory>([
  ['CROCODILE', crocodileShow],
  ['MOTHER_DUCK', motherDuckShow],
  ['TICKET_P0', ticketShow],
  ['QUACKEN', quackenShow],
  ['UFO', ufoShow],
  ['ROLLBACK', rollbackShow],
])

const INK = 0x100b20
const PLATE = 0x1b1440
const BANNER_DEPTH = 1400
const SCREEN_DEPTH = 1390
const WEATHER_DEPTH = 986
const HAZARD_YELLOW = 0xfacc15
/** How far past its announced end (race time) an event may run before the stage gives up on it. */
const OVERDUE_MS = 400

export function createRiverEventFx(scene: PhaserType.Scene, options: RiverEventFxOptions): RiverEventFx {
  const { reducedMotion, mobile, duckView } = options
  const width = scene.scale.width
  const height = scene.scale.height
  const plateWidth = Math.min(540, width - 32)
  const plateHeight = 92
  // Below the canvas title row (the race label and the music credit stay readable).
  const restY = mobile ? 84 : 112
  const hiddenY = -plateHeight - 30

  // --- Banner plate -------------------------------------------------------------------------------
  const titleSize = mobile ? 22 : 25
  const titleRoom = plateWidth - 92 - 76
  const plate = scene.add.graphics()
  const stripes = scene.add.graphics()
  const badge = scene.add.graphics()
  const icon = scene.add.image(-plateWidth / 2 + 46, 0, iconKey('river-flood')).setDisplaySize(58, 58)
  const title = scene.add.text(-plateWidth / 2 + 92, -37, '', {
    fontFamily: '"Arial Black", "Arial", sans-serif', fontSize: `${titleSize}px`, fontStyle: 'bold italic',
    color: '#ffffff', stroke: '#100b20', strokeThickness: 6,
  })
  const subtitle = scene.add.text(-plateWidth / 2 + 94, -4, '', {
    fontFamily: 'sans-serif', fontSize: '13px', fontStyle: 'bold', color: '#e2e8f0', lineSpacing: 1,
    wordWrap: { width: plateWidth - 176 },
  })
  const count = scene.add.text(plateWidth / 2 - 40, -4, '', {
    fontFamily: '"Arial Black", "Arial", sans-serif', fontSize: '40px', fontStyle: 'bold italic',
    color: '#fde047', stroke: '#100b20', strokeThickness: 8,
  }).setOrigin(0.5)
  const barWidth = plateWidth - 120
  const barBack = scene.add.rectangle(-plateWidth / 2 + 94, plateHeight / 2 - 12, barWidth, 7, INK, 0.9).setOrigin(0, 0.5)
  const bar = scene.add.rectangle(-plateWidth / 2 + 94, plateHeight / 2 - 12, barWidth, 7, 0xffffff, 1).setOrigin(0, 0.5)
  const banner = scene.add.container(width / 2, hiddenY, [plate, stripes, badge, icon, title, subtitle, barBack, bar, count])
    .setScrollFactor(0).setDepth(BANNER_DEPTH).setVisible(false)
  /** The banner's screen position; `layout` turns it into a container position that cancels the camera zoom. */
  const bannerAt = { y: hiddenY }

  /** Screen-space props of the shows (see `RiverStage.screen`). */
  const screen = scene.add.container(0, 0).setScrollFactor(0).setDepth(SCREEN_DEPTH)

  const drawPlate = (accent: number, warning: boolean) => {
    const x = -plateWidth / 2
    const y = -plateHeight / 2
    plate.clear()
    plate.fillStyle(INK, 0.35).fillRoundedRect(x + 4, y + 7, plateWidth, plateHeight, 20)
    plate.fillStyle(INK, 1).fillRoundedRect(x - 4, y - 4, plateWidth + 8, plateHeight + 8, 22)
    plate.fillStyle(accent, 1).fillRoundedRect(x, y, plateWidth, plateHeight, 18)
    plate.fillStyle(PLATE, 1).fillRoundedRect(x + 4, y + 4, plateWidth - 8, plateHeight - 8, 15)
    plate.fillStyle(0xffffff, 0.07).fillRoundedRect(x + 4, y + 4, plateWidth - 8, (plateHeight - 8) / 2, { tl: 15, tr: 15, bl: 0, br: 0 })
    // Hazard tape along the top edge while the event is only announced.
    stripes.clear()
    if (warning) {
      const tapeY = y - 13
      stripes.fillStyle(INK, 1).fillRoundedRect(x + 22, tapeY - 3, plateWidth - 44, 16, 6)
      for (let sx = x + 26; sx < x + plateWidth - 40; sx += 22) {
        stripes.fillStyle(HAZARD_YELLOW, 1).fillPoints([
          { x: sx + 6, y: tapeY }, { x: sx + 17, y: tapeY }, { x: sx + 11, y: tapeY + 10 }, { x: sx, y: tapeY + 10 },
        ] as PhaserType.Math.Vector2[], true)
      }
    }
    badge.clear()
    badge.fillStyle(INK, 1).fillCircle(icon.x, 0, 39)
    badge.fillStyle(accent, 1).fillCircle(icon.x, 0, 34)
    badge.fillStyle(0xffffff, 0.28).fillEllipse(icon.x - 8, -14, 34, 16)
  }

  /** Sets the title, shrinking long names so they stay on one line next to the countdown. */
  const setTitle = (label: string, color: string) => {
    title.setFontSize(titleSize).setText(label).setColor(color)
    if (title.width > titleRoom) title.setFontSize(Math.max(14, Math.floor(titleSize * (titleRoom / title.width))))
    title.setY(-37 + (titleSize - Number.parseInt(String(title.style.fontSize), 10)) * 0.6)
  }

  // --- Screen tint --------------------------------------------------------------------------------
  const overlay = scene.add.rectangle(width / 2, height / 2, width * 3, height * 3, 0xffffff, 0).setScrollFactor(0).setDepth(WEATHER_DEPTH - 2)

  // --- State --------------------------------------------------------------------------------------
  let destroyed = false
  let phase: 'idle' | 'warning' | 'running' | 'outro' = 'idle'
  let currentKind: RiverEventKind | null = null
  let show: RiverShow | null = null
  /** Race time by which the current phase must be over (see OVERDUE_MS). */
  let deadlineMs = Infinity
  let lastTick = -1
  let outroTimer: PhaserType.Time.TimerEvent | null = null
  const scopes = new Set<Scope>()
  const updates = new Set<(delta: number) => void>()
  const rigs = new Map<DuckAnchor, Rig>()
  /** Ducks named by any event so far: the fallback for `allDucks`. */
  const seenDuckIds = new Set<string>()

  /** Emitters of an event that ended normally, fading out: emitter → the timer that destroys it. */
  const draining = new Map<PhaserType.GameObjects.Particles.ParticleEmitter, PhaserType.Time.TimerEvent>()
  /** Callouts, one-shot bursts and falling loaves in flight: they end by themselves, unless a hard reset comes first. */
  const transients = new Set<PhaserType.GameObjects.GameObject>()

  const track = <T extends PhaserType.GameObjects.GameObject>(object: T): T => {
    transients.add(object)
    object.once('destroy', () => transients.delete(object))
    return object
  }

  /** A callout the stage owns. `callout` returns nothing, so the text is caught as it joins the scene. */
  const say = (x: number, y: number, label: string, tone: CalloutTone, size: number, still = reducedMotion) => {
    const note = (object: PhaserType.GameObjects.GameObject) => { track(object) }
    scene.events.on('addedtoscene', note)
    try { callout(scene, x, y, label, tone, still, size) } finally { scene.events.off('addedtoscene', note) }
  }

  /** A one-shot effect the stage owns. */
  const burst = (key: RaceFxSheetKey, x: number, y: number, options: { size: number; alpha?: number }) => {
    const sprite = playFx(scene, key, x, y, options)
    if (sprite) track(sprite)
  }

  const dropDraining = () => {
    for (const [emitter, timer] of draining) {
      timer.remove()
      if (emitter.active) emitter.destroy()
    }
    draining.clear()
  }

  const dropTransients = () => {
    for (const object of [...transients]) {
      scene.tweens.killTweensOf(object)
      if (object.active) object.destroy()
    }
    transients.clear()
  }

  const makeScope = (): Scope => {
    let timers: PhaserType.Time.TimerEvent[] = []
    let tweens: PhaserType.Tweens.Tween[] = []
    let emitters: PhaserType.GameObjects.Particles.ParticleEmitter[] = []
    let objects: PhaserType.GameObjects.GameObject[] = []
    let callbacks: Array<(delta: number) => void> = []
    const scope: Scope = {
      add(object) { objects.push(object); return object },
      later(delay, callback, repeat = 0) {
        const timer = scene.time.addEvent({ delay, repeat, callback: () => { if (!destroyed) callback() } })
        timers.push(timer)
        return timer
      },
      every(delay, callback) {
        const timer = scene.time.addEvent({ delay, loop: true, callback: () => { if (!destroyed) callback() } })
        timers.push(timer)
        return timer
      },
      tween(config) {
        const tween = scene.tweens.add(config)
        tweens.push(tween)
        return tween
      },
      emitter(emitter) { emitters.push(emitter); return emitter },
      onUpdate(callback) { callbacks.push(callback); updates.add(callback) },
      clear(hard = false) {
        for (const timer of timers) timer.remove()
        timers = []
        for (const tween of tweens) tween.stop()
        tweens = []
        for (const emitter of emitters) {
          if (!emitter.active) continue
          if (hard || destroyed) { emitter.destroy(); continue }
          // The event ended normally: no new particles, and the ones in the air fade out.
          emitter.stop()
          draining.set(emitter, scene.time.delayedCall(1600, () => {
            draining.delete(emitter)
            if (emitter.active) emitter.destroy()
          }))
        }
        emitters = []
        for (const callback of callbacks) updates.delete(callback)
        callbacks = []
        for (const object of objects) if (object.active) object.destroy()
        objects = []
      },
    }
    scopes.add(scope)
    return scope
  }

  /** The stage's own scope: banner timers and the effects of the four S3.17 events. */
  const own = makeScope()

  const releaseRig = (view: DuckAnchor) => {
    const rig = rigs.get(view)
    if (!rig) return
    rigs.delete(view)
    const avatar = view.avatarNode
    if (rig.lift.active) scene.tweens.killTweensOf(rig.lift)
    if (rig.shadow.active) scene.tweens.killTweensOf(rig.shadow)
    // Back where the canvas put it. When the duck itself is gone there is nothing to give back.
    if (avatar?.active && view.root.active && rig.lift.active && avatar.parentContainer === rig.lift) {
      view.root.addAt(avatar, Math.max(0, view.root.getIndex(rig.lift)))
    }
    if (rig.lift.active) rig.lift.destroy()
    if (rig.shadow.active) rig.shadow.destroy()
  }

  const layout = () => {
    const camera = scene.cameras.main
    const inverse = 1 / (camera.zoom || 1)
    const centerX = width / 2
    const centerY = height / 2
    banner.setScale(inverse).setPosition(centerX, centerY + (bannerAt.y - centerY) * inverse)
    screen.setScale(inverse).setPosition(centerX - centerX * inverse, centerY - centerY * inverse)
  }

  // After the scene's own update, so followers read where the canvas put the ducks this frame.
  const onUpdate = (_time: number, delta: number) => {
    if (destroyed) return
    layout()
    for (const callback of [...updates]) callback(delta)
  }
  scene.events.on('postupdate', onUpdate)

  const moveBanner = (y: number, animate: boolean, done?: () => void) => {
    scene.tweens.killTweensOf(bannerAt)
    if (!animate) { bannerAt.y = y; done?.(); return }
    scene.tweens.add({ targets: bannerAt, y, duration: y < 0 ? 240 : 320, ease: y < 0 ? 'Back.In' : 'Back.Out', onComplete: () => { if (!destroyed) done?.() } })
  }

  const tint = (color: number, alpha: number, duration: number) => {
    scene.tweens.killTweensOf(overlay)
    if (alpha > 0) overlay.setFillStyle(color, overlay.fillAlpha)
    scene.tweens.add({ targets: overlay, fillAlpha: alpha, duration })
  }

  const hideBanner = (animate = true) => {
    banner.setAngle(0)
    title.setScale(1)
    count.setScale(1)
    if (animate) {
      moveBanner(hiddenY, banner.visible, () => banner.setVisible(false))
      tint(0, 0, 360)
      return
    }
    moveBanner(hiddenY, false, () => banner.setVisible(false))
    scene.tweens.killTweensOf(overlay)
    overlay.fillAlpha = 0
  }

  /**
   * Clears every effect and hands every duck back. `hide` also puts the banner and the tint away.
   * `hard` (a seek, a restart, another event taking over) leaves nothing of the old moment on screen:
   * emitters go at once, and so do the callouts and bursts still in flight. Only an event that ended
   * normally lets its last particles and callouts play out. `instant` (a seek: the picture now belongs
   * to another moment of the race) also skips the banner's and the tint's way out and stops the event's
   * camera flash and shake.
   */
  const resetAll = (hide: boolean, hard = true, instant = false) => {
    outroTimer?.remove()
    outroTimer = null
    for (const scope of scopes) scope.clear(hard)
    scopes.clear()
    scopes.add(own)
    if (hard) { dropDraining(); dropTransients() }
    for (const view of [...rigs.keys()]) releaseRig(view)
    banner.setAngle(0)
    title.setScale(1)
    count.setScale(1)
    phase = 'idle'
    currentKind = null
    show = null
    deadlineMs = Infinity
    if (hide) hideBanner(!instant)
    if (instant) {
      scene.cameras.main.flashEffect.reset()
      scene.cameras.main.shakeEffect.reset()
    }
  }

  const timeBar = (seconds: number) => {
    scene.tweens.killTweensOf(bar)
    bar.setScale(1, 1)
    own.tween({ targets: bar, scaleX: 0, duration: seconds * 1000, ease: 'Linear' })
  }

  const showBanner = (kind: RiverEventKind, warning: boolean, seconds: number) => {
    const copy = RIVER_EVENT_COPY[kind]
    const accent = Number.parseInt(copy.accent.slice(1), 16)
    drawPlate(warning ? HAZARD_YELLOW : accent, warning)
    icon.setTexture(iconKey(copy.iconKey))
    if (warning) setTitle(copy.warningTitle ?? `${copy.name} SẮP ĐẾN!`, '#fde047')
    else setTitle(copy.activeTitle ?? `${copy.name}!`, copy.accent)
    // The countdown number needs its corner only while the event is announced.
    subtitle.setWordWrapWidth(plateWidth - (warning ? 176 : 116)).setText(warning ? copy.warning : copy.active)
    count.setText(warning ? String(Math.ceil(seconds)) : '')
    bar.setFillStyle(warning ? HAZARD_YELLOW : accent, 1)
    const wasVisible = banner.visible && bannerAt.y > 0
    banner.setVisible(true)
    moveBanner(restY, !(wasVisible || reducedMotion))
    timeBar(seconds)
  }

  const stage: RiverStage = {
    scene, reducedMotion, mobile, width, height, screen,
    banner: {
      bottom: restY + plateHeight / 2 + 8,
      text(label, line, accentHex) {
        const copy = currentKind ? RIVER_EVENT_COPY[currentKind] : null
        const color = accentHex ?? copy?.accent ?? '#ffffff'
        drawPlate(Number.parseInt(color.slice(1), 16), false)
        setTitle(label, color)
        subtitle.setWordWrapWidth(plateWidth - 116).setText(line)
        bar.setFillStyle(Number.parseInt(color.slice(1), 16), 1)
        if (!reducedMotion) { title.setScale(1.3); own.tween({ targets: title, scale: 1, duration: 280, ease: 'Back.Out' }) }
      },
      line(text) { subtitle.setText(text) },
      time: timeBar,
    },
    duckView: (playerId) => (playerId ? duckView(playerId) : null),
    name: (playerId) => (playerId ? options.duckName?.(playerId) || null : null),
    ducks() {
      const ducks: DuckAnchor[] = []
      if (options.allDucks) {
        for (const duck of options.allDucks()) if (isAlive(duck)) ducks.push(duck)
        return ducks
      }
      for (const playerId of seenDuckIds) {
        const duck = duckView(playerId)
        if (isAlive(duck)) ducks.push(duck)
      }
      return ducks
    },
    view() {
      const camera = scene.cameras.main
      const zoom = camera.zoom || 1
      const center = camera.midPoint
      const halfWidth = width / (2 * zoom)
      const halfHeight = height / (2 * zoom)
      return { left: center.x - halfWidth, right: center.x + halfWidth, top: center.y - halfHeight, bottom: center.y + halfHeight, centerX: center.x, centerY: center.y }
    },
    toWorld(screenX, screenY) {
      const camera = scene.cameras.main
      const zoom = camera.zoom || 1
      return { x: camera.midPoint.x + (screenX - width / 2) / zoom, y: camera.midPoint.y + (screenY - height / 2) / zoom }
    },
    scope: makeScope,
    rig(view) {
      const existing = rigs.get(view)
      if (existing) return existing
      const avatar = view.avatarNode
      if (!isAlive(view) || !avatar?.active || avatar.parentContainer !== view.root) return null
      const index = view.root.getIndex(avatar)
      const shadow = scene.add.ellipse(0, 26, 66, 20, 0x0b2a3c, 0.36).setVisible(false)
      const lift = scene.add.container(0, 0)
      view.root.addAt(shadow, index)
      view.root.addAt(lift, index + 1)
      lift.add(avatar)
      const rig: Rig = { view, lift, shadow }
      rigs.set(view, rig)
      return rig
    },
    release: releaseRig,
    tint,
    callout: (x, y, label, tone, size = 22) => say(x, y, label, tone, size),
    burst(key, x, y, size) { if (!reducedMotion) burst(key, x, y, { size }) },
    shake(duration, intensity) { if (!reducedMotion) scene.cameras.main.shake(duration, intensity) },
  }

  /** A pill with the duck's speed change, above its head for the length of the event. */
  const pill = (view: DuckAnchor, percent: number) => {
    const faster = percent > 0
    const label = scene.add.text(0, -66, `${faster ? '▲ +' : '▼ '}${percent}%`, {
      fontFamily: '"Arial Black", "Arial", sans-serif', fontSize: '13px', fontStyle: 'bold',
      color: faster ? '#052e16' : '#450a0a', backgroundColor: faster ? '#86efac' : '#fca5a5', padding: { x: 7, y: 3 },
      stroke: faster ? '#bbf7d0' : '#fecaca', strokeThickness: 1,
    }).setOrigin(0.5)
    view.root.add(label)
    own.add(label)
    if (!reducedMotion) own.tween({ targets: label, y: -72, duration: 420, yoyo: true, repeat: -1, ease: 'Sine.InOut' })
  }

  /** A looping sprite under (or over) a duck, parented to its container. */
  const attach = (view: DuckAnchor, key: Parameters<typeof loopSprite>[1], x: number, y: number, size: number, under: boolean, index: number) => {
    const sprite = loopSprite(scene, key, x, y, size, index * 3)
    if (under) view.root.addAt(sprite, 0)
    else view.root.add(sprite)
    own.add(sprite)
    if (!reducedMotion) {
      sprite.setScale(sprite.scaleX * 0.2, sprite.scaleY * 0.2)
      scene.tweens.add({ targets: sprite, displayWidth: size, displayHeight: size, duration: 320, ease: 'Back.Out' })
    }
    return sprite
  }

  const weather = (kind: RiverEventKind) => {
    if (reducedMotion) return
    const area = { x: { min: -width * 0.3, max: width * 1.3 } }
    const slow = mobile ? 2 : 1
    if (kind === 'FLASH_FLOOD') {
      // Driving rain.
      own.emitter(scene.add.particles(0, 0, 'p-streak', {
        ...area, y: -40, speedX: { min: 260, max: 380 }, speedY: { min: 900, max: 1200 }, rotate: 72,
        scale: { min: 0.5, max: 1.1 }, alpha: { min: 0.35, max: 0.7 }, lifespan: 900, frequency: 12 * slow, quantity: 2, tint: [0xbae6fd, 0xe0f2fe, 0x7dd3fc],
      }).setScrollFactor(0).setDepth(WEATHER_DEPTH))
    } else if (kind === 'GUST') {
      own.emitter(scene.add.particles(0, 0, 'p-streak', {
        x: -60, y: { min: 0, max: height }, speedX: { min: 1300, max: 1900 }, speedY: { min: -40, max: 40 },
        scaleX: { min: 1.6, max: 3.4 }, scaleY: { min: 0.5, max: 1 }, alpha: { min: 0.25, max: 0.6 }, lifespan: 1100, frequency: 26 * slow, quantity: 1,
      }).setScrollFactor(0).setDepth(WEATHER_DEPTH))
      own.emitter(scene.add.particles(0, 0, 'p-petal', {
        x: -40, y: { min: 0, max: height }, speedX: { min: 700, max: 1100 }, speedY: { min: -120, max: 160 },
        scale: { min: 0.6, max: 1.2 }, rotate: { start: 0, end: 720 }, alpha: { min: 0.7, max: 1 }, lifespan: 1900, frequency: 70 * slow, quantity: 1,
        tint: [0x86efac, 0xbbf7d0, 0xfde68a],
      }).setScrollFactor(0).setDepth(WEATHER_DEPTH))
    } else if (kind === 'WHIRLPOOL') {
      // Spray pulled in from the edges.
      own.emitter(scene.add.particles(0, 0, 'p-dot', {
        x: { min: 0, max: width }, y: { min: 0, max: height }, moveToX: width / 2, moveToY: height / 2,
        scale: { start: 1.1, end: 0 }, alpha: { start: 0.75, end: 0 }, lifespan: 850, frequency: 22 * slow, quantity: 1,
        tint: [0xc4b5fd, 0xddd6fe, 0xa78bfa],
      }).setScrollFactor(0).setDepth(WEATHER_DEPTH))
    }
  }

  /** The time is up (ENDED, the race is over, or the event is overdue): the show says goodbye, then everything goes. */
  const finish = () => {
    if (phase !== 'running') { resetAll(true); return }
    phase = 'outro'
    deadlineMs = Infinity
    own.clear()
    hideBanner()
    const goodbye = show?.end?.() ?? 0
    outroTimer = scene.time.delayedCall(goodbye + 60, () => { if (!destroyed) resetAll(false, false) })
  }

  const warn = (kind: RiverEventKind, seconds: number, raceEvent: RaceEvent) => {
    resetAll(false)
    phase = 'warning'
    currentKind = kind
    deadlineMs = raceEvent.timestampWithinRaceMs + seconds * 1000 + OVERDUE_MS
    showBanner(kind, true, seconds)
    // If the start never comes (the race ended, the replay moved on), the banner still goes away.
    own.later(seconds * 1000 + 2500, () => resetAll(true))
    let left = Math.ceil(seconds)
    own.later(1000, () => {
      left -= 1
      if (left <= 0 || !count.active) return
      count.setText(String(left))
      if (!reducedMotion) { count.setScale(1.6); own.tween({ targets: count, scale: 1, duration: 240, ease: 'Back.Out' }) }
    }, Math.max(0, left - 2))
    const copy = RIVER_EVENT_COPY[kind]
    if (!reducedMotion) {
      own.tween({ targets: banner, angle: { from: -1.4, to: 1.4 }, duration: 110, yoyo: true, repeat: -1, ease: 'Sine.InOut' })
      // The tint creeps in during the warning.
      overlay.setFillStyle(copy.tint, 0)
      tint(copy.tint, 0.06, seconds * 1000)
    } else {
      tint(0, 0, 200)
    }
    show = SHOWS.get(kind)?.(stage) ?? null
    show?.warn?.(seconds)
  }

  const classicStart = (kind: RiverEventKind, effects: RiverEffect[]) => {
    weather(kind)
    const affected: DuckAnchor[] = []
    effects.forEach((effect, index) => {
      const view = duckView(effect.playerId)
      if (!view) return
      const percent = Math.round((effect.multiplier - 1) * 100)
      if (percent === 0) return
      const faster = percent > 0
      affected.push(view)
      const tone: CalloutTone = faster ? 'green' : 'fire'
      say(view.root.x, view.root.y - 84, `${faster ? '+' : ''}${percent}%`, tone, 22)
      if (kind === 'FLASH_FLOOD') {
        // The push changes with the gap, so no fixed pill: the wave grows with the size of the push.
        if (percent >= 2) attach(view, 'river-surf', -60, 8, 84 + Math.min(18, percent) * 3, true, index)
        if (!reducedMotion) burst('splash', view.root.x - 30, view.root.y + 10, { size: 110 })
        return
      }
      pill(view, percent)
      if (kind === 'WHIRLPOOL') {
        attach(view, 'river-vortex', 0, 20, 164, true, index)
      } else if (kind === 'GUST') {
        const curl = attach(view, 'river-gust', faster ? -62 : 62, -4, 132, true, index).setTint(faster ? 0xbbf7d0 : 0xfecaca)
        if (!faster) curl.setFlipX(true)
      } else if (kind === 'BREAD_RAIN') {
        const loaf = attach(view, 'river-bread', 58, -30, 56, false, index)
        if (!reducedMotion) own.tween({ targets: loaf, x: 70, duration: 300, yoyo: true, repeat: -1, ease: 'Sine.InOut' })
      }
    })

    if (reducedMotion) return
    if (kind === 'BREAD_RAIN') {
      // Loaves rain down across the screen and splash onto the hungry ducks.
      own.every(mobile ? 150 : 85, () => {
        const size = 34 + Math.random() * 30
        const loaf = track(loopSprite(scene, 'river-bread', Math.random() * width, -40, size, Math.floor(Math.random() * 16)).setScrollFactor(0).setDepth(WEATHER_DEPTH))
        scene.tweens.add({ targets: loaf, y: height + 50, x: loaf.x + 40 + Math.random() * 60, angle: 200 + Math.random() * 200, duration: 950 + Math.random() * 600, ease: 'Quad.In', onComplete: () => loaf.destroy() })
      })
      own.every(520, () => {
        const view = affected[Math.floor(Math.random() * affected.length)]
        if (!isAlive(view)) return
        burst('splash', view.root.x + 34, view.root.y + 6, { size: 96 })
        say(view.root.x + 20, view.root.y - 70, 'NOM!', 'gold', 16, false)
      })
    } else if (kind === 'FLASH_FLOOD') {
      own.every(420, () => {
        const view = affected[Math.floor(Math.random() * affected.length)]
        if (isAlive(view)) burst('splash', view.root.x - 46, view.root.y + 14, { size: 90, alpha: 0.9 })
      })
    } else if (kind === 'WHIRLPOOL') {
      own.every(600, () => {
        for (const view of affected) {
          if (!isAlive(view)) continue
          scene.tweens.add({ targets: view.root, angle: { from: -7, to: 7 }, duration: 140, yoyo: true, repeat: 1, onComplete: () => { if (view.root.active) view.root.setAngle(0) } })
        }
      })
    }
  }

  const start = (kind: RiverEventKind, seconds: number, effects: RiverEffect[], raceEvent: RaceEvent) => {
    const copy = RIVER_EVENT_COPY[kind]
    if (phase === 'warning' && currentKind === kind) {
      // The show keeps what it built for the telegraph; only the stage's countdown goes.
      own.clear()
      banner.setAngle(0)
      count.setScale(1)
    } else {
      // No warning seen (a replay that seeks into the event): start from scratch.
      resetAll(false)
      show = SHOWS.get(kind)?.(stage) ?? null
    }
    phase = 'running'
    currentKind = kind
    deadlineMs = raceEvent.timestampWithinRaceMs + seconds * 1000 + OVERDUE_MS
    showBanner(kind, false, seconds)
    tint(copy.tint, reducedMotion ? 0.07 : 0.15, 240)
    if (!reducedMotion) {
      // The S3.17 events flash their tint; the 2027 tints are darker, so those flash their accent instead.
      const flash = show ? Number.parseInt(copy.accent.slice(1), 16) : copy.tint
      scene.cameras.main.flash(200, (flash >> 16) & 0xff, (flash >> 8) & 0xff, flash & 0xff)
      scene.cameras.main.shake(kind === 'WHIRLPOOL' ? 380 : 240, kind === 'WHIRLPOOL' ? 0.006 : 0.004)
      title.setScale(1.45)
      own.tween({ targets: title, scale: 1, duration: 320, ease: 'Back.Out' })
    }
    // If the race ends before the engine's own "ended" event, the event still goes away.
    own.later(seconds * 1000 + 2500, finish)
    if (show) show.start(seconds, effects)
    else classicStart(kind, effects)
  }

  const noteDucks = (raceEvent: RaceEvent) => {
    if (options.allDucks) return
    if (raceEvent.sourcePlayerId) seenDuckIds.add(raceEvent.sourcePlayerId)
    if (raceEvent.targetPlayerId) seenDuckIds.add(raceEvent.targetPlayerId)
  }

  /** One event of the stream; anything that is not a known river event is ignored. */
  const play = (raceEvent: RaceEvent) => {
    noteDucks(raceEvent)
    // A replay that seeks back, or a restarted race: what is on screen belongs to another moment.
    if (raceEvent.tick < lastTick && phase !== 'idle') resetAll(true, true, true)
    lastTick = raceEvent.tick
    if (raceEvent.type === 'RACE_FINISHED') {
      if (phase !== 'idle') finish()
      return
    }
    const kind = raceEvent.metadata?.kind
    const river = isRiverEventKind(kind)
    // The current event is overdue (its "ended" was skipped by a seek): let it go before anything else.
    if (phase !== 'idle' && phase !== 'outro' && raceEvent.timestampWithinRaceMs > deadlineMs && !(river && raceEvent.type === 'RIVER_EVENT_STARTED')) finish()
    if (!river) return
    if (raceEvent.type === 'RIVER_EVENT_WARNING') {
      warn(kind, Number(raceEvent.metadata.warningSeconds) || 2.5, raceEvent)
    } else if (raceEvent.type === 'RIVER_EVENT_STARTED') {
      const effects = Array.isArray(raceEvent.metadata.effects) ? raceEvent.metadata.effects as RiverEffect[] : []
      start(kind, Number(raceEvent.metadata.durationSeconds) || 3, effects, raceEvent)
    } else if (raceEvent.type === 'RIVER_EVENT_ENDED') {
      if (kind === currentKind && phase !== 'outro') finish()
    } else if (isRiverBeat(raceEvent)) {
      if (kind !== currentKind || !show?.beat) return
      const beat = typeof raceEvent.metadata.beat === 'string' ? raceEvent.metadata.beat : ''
      // The warning's beats name the ducks the event will hit; everything else belongs to the running event.
      if (beat === 'MARK' ? phase !== 'warning' : phase !== 'running') return
      const value = Number(raceEvent.metadata.value)
      const source = raceEvent.sourcePlayerId ?? null
      const target = raceEvent.targetPlayerId ?? null
      const sourceView = stage.duckView(source)
      const targetView = stage.duckView(target)
      show.beat(beat, isAlive(sourceView) ? sourceView : null, isAlive(targetView) ? targetView : null, Number.isFinite(value) ? value : 0, { source, target })
    }
  }

  return {
    handle(raceEvent) {
      if (destroyed) return
      try {
        play(raceEvent)
      } catch (error) {
        // The effects are decoration: a broken one must never stop the playback loop that feeds them.
        console.error('[river-fx]', error)
        try { resetAll(true, true, true) } catch { /* nothing left to clean up */ }
      }
    },
    reset() {
      if (destroyed) return
      resetAll(true, true, true)
      lastTick = -1
    },
    destroy() {
      if (destroyed) return
      // Scene shutdown: the scene destroys the objects itself; stop everything that would still run.
      // No timer, tween or emitter of the stage outlives this call.
      outroTimer?.remove()
      outroTimer = null
      for (const scope of scopes) scope.clear(true)
      scopes.clear()
      dropDraining()
      dropTransients()
      for (const view of [...rigs.keys()]) releaseRig(view)
      scene.tweens.killTweensOf([bannerAt, overlay, bar])
      scene.events.off('postupdate', onUpdate)
      updates.clear()
      destroyed = true
    },
  }
}
