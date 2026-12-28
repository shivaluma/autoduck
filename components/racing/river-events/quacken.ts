import type PhaserType from 'phaser'
import { approach, attach, DEPTH, isAlive, loopSprite, nameList, packEnds, speedPill, targetMark, worldSprite, type DuckAnchor, type Point, type Rig, type RiverShowFactory } from './stage'

/**
 * QUACKEN (Thủy quái Quắc-Ken). Telegraph: the water darkens, bubbles rise, a huge shadow with two eyes
 * slides under the pack, each MARK beat rings a duck it has picked and tentacle tips test the surface
 * next to them. Event: a tentacle bursts out next to every
 * grabbed duck. A flung duck leaves the water in an arc, tumbling, its shadow still on the river, and
 * lands with a splash when the event ends; a slammed duck is smacked flat, dunked and left dizzy under
 * the tentacle. The engine does both as speed multipliers, so the ducks really move: this only dresses it.
 */

const SHADOW_SIZE = { width: 660, height: 500 }
const FLIGHT_HEIGHT = 96
const TENTACLE_SIZE = 150
/** The tentacle art rises from its foam ring at about 87% of the frame's height. */
const TENTACLE_ORIGIN = { x: 0.5, y: 0.87 }

interface Flight { view: DuckAnchor; rig: Rig | null; arc: { t: number }; landed: boolean }
interface Slam { view: DuckAnchor; rig: Rig | null; tentacle: PhaserType.GameObjects.Sprite }

export const quackenShow: RiverShowFactory = (stage) => {
  const { scene, reducedMotion, mobile, width, height } = stage
  const scope = stage.scope()
  const marks = stage.scope()
  const grabbed = new Set<DuckAnchor>()
  const flights: Flight[] = []
  const slams: Slam[] = []
  /** What the warning puts on the ducks it names; gone when the event starts. */
  const telegraph = stage.scope()
  const marked: DuckAnchor[] = []
  const markedNames: string[] = []
  let shadow: PhaserType.GameObjects.Sprite | null = null
  let durationMs = 1500

  const packCenter = (): Point => packEnds(stage.ducks()).center ?? { x: stage.view().centerX, y: stage.view().centerY }

  const summonShadow = (alpha: number, fadeMs: number) => {
    if (shadow) return
    const center = packCenter()
    shadow = worldSprite(stage, scope, 'river-quacken-shadow', center.x, center.y + 10, 256, DEPTH.deep).setDisplaySize(SHADOW_SIZE.width, SHADOW_SIZE.height)
    if (reducedMotion) { shadow.setAlpha(alpha); return }
    shadow.setAlpha(0)
    scope.tween({ targets: shadow, alpha, duration: fadeMs, ease: 'Sine.In' })
    scope.onUpdate((delta) => {
      if (!shadow?.active) return
      const target = packCenter()
      const k = approach(delta, 320)
      shadow.x += (target.x - shadow.x) * k
      shadow.y += (target.y + 10 - shadow.y) * k
    })
  }

  /** A tentacle growing out of the water at a world position. */
  const tentacleAt = (x: number, y: number, size: number, flip: boolean, startFrame: number) => {
    const sprite = worldSprite(stage, scope, 'river-tentacle', x, y, size, DEPTH.water, startFrame).setOrigin(TENTACLE_ORIGIN.x, TENTACLE_ORIGIN.y).setFlipX(flip)
    if (!reducedMotion) {
      const full = sprite.scaleY
      sprite.setScale(sprite.scaleX, 0)
      scope.tween({ targets: sprite, scaleY: full, duration: 200, ease: 'Back.Out' })
    }
    return sprite
  }

  const sink = (sprite: PhaserType.GameObjects.Sprite, delay: number) => {
    if (!sprite.active) return
    if (reducedMotion) { scope.later(delay, () => { if (sprite.active) sprite.destroy() }); return }
    scope.tween({ targets: sprite, scaleY: 0, alpha: 0.4, delay, duration: 280, ease: 'Quad.In', onComplete: () => { if (sprite.active) sprite.destroy() } })
  }

  const land = (flight: Flight) => {
    if (flight.landed) return
    flight.landed = true
    scene.tweens.killTweensOf(flight.arc)
    const { view, rig } = flight
    if (!rig || !isAlive(view)) { stage.release(view); return }
    rig.lift.setPosition(0, 0).setAngle(0)
    rig.shadow.setVisible(false)
    stage.burst('splash', view.root.x, view.root.y + 12, 170)
    stage.callout(view.root.x, view.root.y - 70, 'TÕM!', 'ice', 22)
    // The belly-flop, then the avatar goes back to the canvas.
    rig.lift.setScale(1.22, 0.74)
    scope.tween({ targets: rig.lift, scaleX: 1, scaleY: 1, duration: 260, ease: 'Back.Out', onComplete: () => stage.release(view) })
  }

  const fling = (view: DuckAnchor, multiplier: number, index: number) => {
    // The tentacle stays where it grabbed; the duck leaves.
    const tentacle = tentacleAt(view.root.x - 46, view.root.y + 30, TENTACLE_SIZE, false, index * 4)
    if (!reducedMotion) {
      tentacle.setAngle(-34)
      scope.tween({ targets: tentacle, angle: 30, duration: 190, delay: 120, ease: 'Quad.Out' })
    }
    sink(tentacle, 620)
    stage.callout(view.root.x, view.root.y - 96, 'QUĂNG!', 'green', 24)
    if (multiplier !== 1) speedPill(stage, marks, view, multiplier)
    const flight: Flight = { view, rig: reducedMotion ? null : stage.rig(view), arc: { t: 0 }, landed: false }
    flights.push(flight)
    const rig = flight.rig
    if (!rig) return
    rig.shadow.setVisible(true)
    scope.tween({
      targets: flight.arc, t: 1, duration: Math.max(500, durationMs - 200), delay: 140, ease: 'Sine.InOut',
      onUpdate: () => {
        if (!rig.lift.active) return
        const up = Math.sin(Math.PI * flight.arc.t)
        rig.lift.setY(-FLIGHT_HEIGHT * up).setAngle(720 * flight.arc.t)
        rig.shadow.setScale(1 - 0.45 * up).setAlpha(1 - 0.5 * up)
      },
      onComplete: () => land(flight),
    })
  }

  const slam = (view: DuckAnchor, multiplier: number, index: number) => {
    // The tentacle comes down on the duck and holds it there.
    const tentacle = loopSprite(scene, 'river-tentacle', 46, 34, TENTACLE_SIZE, index * 4).setOrigin(TENTACLE_ORIGIN.x, TENTACLE_ORIGIN.y).setFlipX(true)
    view.root.add(tentacle)
    scope.add(tentacle)
    const rig = reducedMotion ? null : stage.rig(view)
    slams.push({ view, rig, tentacle })
    if (multiplier !== 1) speedPill(stage, marks, view, multiplier)
    const impact = () => {
      if (!isAlive(view)) return
      stage.callout(view.root.x, view.root.y - 96, 'ĐẬP!', 'fire', 24)
      stage.burst('splash', view.root.x, view.root.y + 10, 150)
      attach(stage, marks, view, 'dizzy', 6, -52, 82, false, index * 3)
      if (!rig?.lift.active) return
      // Flattened, then held half under.
      rig.lift.setScale(1.3, 0.55).setY(16).setAlpha(0.8)
      scope.tween({ targets: rig.lift, scaleX: 1.12, scaleY: 0.8, duration: 240, ease: 'Back.Out' })
      scope.tween({ targets: rig.lift, y: 12, duration: 300, delay: 240, yoyo: true, repeat: -1, ease: 'Sine.InOut' })
    }
    if (reducedMotion) { impact(); return }
    tentacle.setAngle(38)
    scope.tween({ targets: tentacle, angle: -30, duration: 150, delay: 150, ease: 'Quad.In', onComplete: impact })
    scope.tween({ targets: tentacle, angle: -24, duration: 260, delay: 320, yoyo: true, repeat: -1, ease: 'Sine.InOut' })
  }

  const grab = (view: DuckAnchor, multiplier: number, flung: boolean) => {
    if (grabbed.has(view)) return
    grabbed.add(view)
    if (flung) fling(view, multiplier, grabbed.size)
    else slam(view, multiplier, grabbed.size)
  }

  return {
    warn(seconds) {
      summonShadow(0.9, seconds * 900)
      if (reducedMotion) return
      stage.tint(0x0b1026, 0.24, seconds * 1000)
      // Bubbles from the deep.
      scope.emitter(scene.add.particles(0, 0, 'p-foam', {
        x: { min: -width * 0.2, max: width * 1.2 }, y: { min: height * 0.35, max: height * 1.1 }, speedY: { min: -170, max: -70 }, speedX: { min: -20, max: 20 },
        scale: { start: 0.25, end: 0.9 }, alpha: { start: 0.65, end: 0 }, lifespan: 1300, frequency: mobile ? 120 : 55, quantity: 1, tint: [0xbae6fd, 0xc4b5fd, 0xe0f2fe],
      }).setScrollFactor(0).setDepth(DEPTH.weather))
      // Tentacle tips test the surface: next to the ducks the Quacken has picked, once it has.
      let probe = 0
      scope.later(500, () => {
        probe += 1
        const prey = marked.filter(isAlive)
        const near = prey.length ? prey[probe % prey.length]! : null
        const center = near ? { x: near.root.x - 30, y: near.root.y } : packCenter()
        const spread = near ? { x: 150, y: 60 } : { x: 520, y: 220 }
        const tip = tentacleAt(center.x + (Math.random() - 0.5) * spread.x, center.y + (Math.random() - 0.5) * spread.y + 40, 84, probe % 2 === 0, probe * 5)
        sink(tip, 520)
      }, Math.max(0, Math.floor((seconds * 1000 - 900) / 420)))
    },

    start(seconds, effects) {
      telegraph.clear()
      durationMs = seconds * 1000
      summonShadow(0.95, 200)
      stage.tint(0x0b1026, reducedMotion ? 0.1 : 0.26, 200)
      stage.shake(340, 0.008)
      for (const effect of effects) {
        const view = stage.duckView(effect.playerId)
        if (isAlive(view)) grab(view, effect.multiplier, effect.multiplier > 1)
      }
    },

    beat(beat, source, _target, value, ids) {
      if (beat === 'MARK') {
        // The warning names its prey: a ring on each, and their names on the banner.
        if (!source || marked.includes(source)) return
        marked.push(source)
        targetMark(stage, telegraph, source, 'BỊ NHẮM', undefined, marked.length * 3)
        const name = stage.name(ids.source)
        if (name) markedNames.push(name)
        if (markedNames.length) stage.banner.line(`Xúc tu đang nhắm: ${nameList(markedNames)}.\nBị tóm thì hên xui: quăng lên trước hoặc đập dúi xuống.`)
        return
      }
      // STARTED already listed the grabbed ducks; a beat only adds one it did not.
      if (!source || (beat !== 'FLING' && beat !== 'SLAM')) return
      grab(source, value > 0 ? value : 1, beat === 'FLING')
    },

    end() {
      telegraph.clear()
      marks.clear()
      for (const flight of flights) land(flight)
      for (const { view, rig, tentacle } of slams) {
        scene.tweens.killTweensOf(tentacle)
        sink(tentacle, 0)
        if (!rig?.lift.active || !isAlive(view)) { stage.release(view); continue }
        // Bobs back up.
        scene.tweens.killTweensOf(rig.lift)
        stage.burst('splash', view.root.x, view.root.y + 10, 120)
        scope.tween({ targets: rig.lift, y: 0, scaleX: 1, scaleY: 1, alpha: 1, duration: 280, ease: 'Back.Out', onComplete: () => stage.release(view) })
      }
      if (shadow?.active && !reducedMotion) scope.tween({ targets: shadow, alpha: 0, scaleX: shadow.scaleX * 0.7, scaleY: shadow.scaleY * 0.7, duration: 480, ease: 'Quad.In' })
      return reducedMotion ? 0 : 520
    },
  }
}
