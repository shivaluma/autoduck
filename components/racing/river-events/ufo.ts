import type PhaserType from 'phaser'
import { approach, DEPTH, isAlive, loopSprite, nameList, targetMark, worldSprite, type DuckAnchor, type Rig, type RiverShowFactory } from './stage'

/**
 * UFO (Đĩa bay). Telegraph: a scout saucer sweeps a searchlight over the river, and each MARK beat rings
 * the two ducks of a pair in the pair's colour, joined by a dashed line. Event: each ABDUCT beat names
 * a pair; a saucer drops over each of the two ducks, and its beam lifts the duck off the water,
 * shrinking and confused. Both beams of a pair share a colour, and a dashed line joins the two saucers,
 * so everybody can see who trades with whom. On SWAP the engine exchanges the two ducks' positions: the
 * saucers carry them across, then let go. They splash down, one of them upside down for a moment.
 */

const SAUCER_SIZE = 120
const HOVER_Y = -142
const LIFT_Y = -60
const LIFT_SCALE = 0.62
/** After SWAP the ducks' containers glide to their new places; the saucers hold on while they do. */
const CARRY_MS = 190
const FALL_MS = 300
const PAIR_TINTS = [0x86efac, 0xf9a8d4, 0xfde047, 0x7dd3fc]

interface Captive {
  view: DuckAnchor
  rig: Rig | null
  saucer: PhaserType.GameObjects.Sprite
  beam: PhaserType.GameObjects.Sprite
  dropped: boolean
}
interface Pair { a: Captive; b: Captive; aId: string | null; bId: string | null; tint: number; link: PhaserType.GameObjects.Graphics; swapped: boolean }

export const ufoShow: RiverShowFactory = (stage) => {
  const { scene, reducedMotion, width } = stage
  const scope = stage.scope()
  const telegraph = stage.scope()
  const pairs: Pair[] = []
  let lastSwapCalloutAt = -Infinity
  /** Pairs the warning has named, in the order the engine names them (ABDUCT comes in the same order). */
  const marked: Array<{ a: DuckAnchor; b: DuckAnchor; tint: number }> = []
  const markedNames: string[] = []
  let markLinks: PhaserType.GameObjects.Graphics | null = null

  const dashed = (graphics: PhaserType.GameObjects.Graphics, from: { x: number; y: number }, to: { x: number; y: number }, tint: number, sag: number) => {
    graphics.lineStyle(5, tint, 0.9)
    const steps = 14
    const point = (t: number) => ({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t + Math.sin(Math.PI * t) * sag })
    for (let i = 0; i < steps; i += 2) {
      const start = point(i / steps)
      const end = point((i + 1) / steps)
      graphics.lineBetween(start.x, start.y, end.x, end.y)
    }
  }

  const capture = (view: DuckAnchor, tint: number, index: number): Captive => {
    // The beam sits in the duck's container, under the duck art, so the duck stays readable in front of it.
    const beam = loopSprite(scene, 'river-beam', 0, HOVER_Y + 26, 10, index * 3).setOrigin(0.5, 0.02).setDisplaySize(140, 152).setTint(tint).setAlpha(0)
    const avatarIndex = view.avatarNode ? view.root.getIndex(view.avatarNode) : -1
    view.root.addAt(beam, Math.max(0, avatarIndex))
    scope.add(beam)
    const rig = reducedMotion ? null : stage.rig(view)
    const saucer = worldSprite(stage, scope, 'river-ufo', view.root.x, view.root.y + HOVER_Y, SAUCER_SIZE, DEPTH.air, index * 4)
    if (reducedMotion) {
      beam.setAlpha(0.6)
    } else {
      saucer.setY(view.root.y + HOVER_Y - 360).setAlpha(0)
      scope.tween({ targets: saucer, alpha: 1, duration: 160 })
      scope.tween({ targets: beam, alpha: 0.78, duration: 200, delay: 220 })
      if (rig) {
        rig.shadow.setVisible(true)
        scope.tween({ targets: rig.lift, y: LIFT_Y, scaleX: LIFT_SCALE, scaleY: LIFT_SCALE, duration: 520, delay: 260, ease: 'Sine.Out' })
        scope.tween({ targets: rig.lift, angle: { from: -14, to: 14 }, duration: 260, delay: 260, yoyo: true, repeat: -1, ease: 'Sine.InOut' })
        scope.tween({ targets: rig.shadow, scaleX: 0.6, scaleY: 0.6, alpha: 0.5, duration: 520, delay: 260 })
      }
    }
    stage.callout(view.root.x + 34, view.root.y - 70, '?!', 'ice', 24)
    return { view, rig, saucer, beam, dropped: false }
  }

  /** The beam cuts out: the duck falls back into the river, and the saucer leaves. */
  const drop = (captive: Captive, upsideDown: boolean, verdict: string | null, good: boolean) => {
    if (captive.dropped) return
    captive.dropped = true
    const { view, rig, saucer, beam } = captive
    if (beam.active) { scene.tweens.killTweensOf(beam); beam.destroy() }
    if (saucer.active) {
      if (reducedMotion) saucer.destroy()
      else scope.tween({ targets: saucer, y: saucer.y - 420, x: saucer.x + 160, scaleX: saucer.scaleX * 0.4, scaleY: saucer.scaleY * 0.4, alpha: 0, duration: 420, ease: 'Quad.In', onComplete: () => { if (saucer.active) saucer.destroy() } })
    }
    const splashDown = () => {
      if (!isAlive(view)) return
      stage.burst('splash', view.root.x, view.root.y + 12, 160)
      if (verdict) stage.callout(view.root.x, view.root.y - 80, verdict, good ? 'green' : 'fire', 18)
    }
    if (!rig?.lift.active || !isAlive(view)) { stage.release(view); splashDown(); return }
    scene.tweens.killTweensOf(rig.lift)
    scene.tweens.killTweensOf(rig.shadow)
    rig.lift.setAngle(upsideDown ? 180 : 0)
    scope.tween({ targets: rig.shadow, scaleX: 1, scaleY: 1, alpha: 1, duration: FALL_MS })
    scope.tween({
      targets: rig.lift, y: 0, scaleX: 1, scaleY: 1, duration: FALL_MS, ease: 'Quad.In',
      onComplete: () => {
        splashDown()
        if (!rig.lift.active) return
        if (!upsideDown) { stage.release(view); return }
        // Belly up for a beat, then it rights itself.
        scope.tween({ targets: rig.lift, angle: 360, duration: 380, delay: 260, ease: 'Back.Out', onComplete: () => stage.release(view) })
      },
    })
  }

  scope.onUpdate((delta) => {
    const k = reducedMotion ? 1 : approach(delta, 80)
    for (const pair of pairs) {
      for (const captive of [pair.a, pair.b]) {
        if (captive.dropped || !captive.saucer.active || !isAlive(captive.view)) continue
        captive.saucer.x += (captive.view.root.x - captive.saucer.x) * k
        captive.saucer.y += (captive.view.root.y + HOVER_Y - captive.saucer.y) * k
      }
      // The dashed line between the two saucers of a pair.
      pair.link.clear()
      const { a, b } = pair
      if (a.dropped || b.dropped || !a.saucer.active || !b.saucer.active) continue
      dashed(pair.link, a.saucer, b.saucer, pair.tint, -46)
    }
  })

  const captured = (view: DuckAnchor, id: string | null) => pairs.some((pair) => pair.a.view === view || pair.b.view === view || (id !== null && (pair.aId === id || pair.bId === id)))

  const dropPair = (pair: Pair, gain: number) => {
    // `gain` is A's progress gain: positive means A moved up and B moved back.
    const verdict = (up: boolean) => (gain === 0 ? null : up ? 'LÊN HẠNG!' : 'TỤT HẠNG!')
    drop(pair.a, false, verdict(gain > 0), gain > 0)
    drop(pair.b, true, verdict(gain < 0), gain < 0)
  }

  return {
    warn() {
      // A scout saucer hangs under the banner and sweeps the river: it has not chosen anyone yet.
      const at = { x: width / 2, y: stage.banner.bottom + 58 }
      const beam = loopSprite(scene, 'river-beam', 0, 14, 10).setOrigin(0.5, 0.02).setDisplaySize(150, 230).setTint(0xa7f3d0).setAlpha(0.5)
      const saucer = loopSprite(scene, 'river-ufo', 0, 0, 120)
      const scout = telegraph.add(scene.add.container(at.x, at.y, [beam, saucer]))
      stage.screen.add(scout)
      if (reducedMotion) return
      scout.setPosition(width + 120, at.y - 60)
      telegraph.tween({ targets: scout, x: at.x, y: at.y, duration: 520, ease: 'Back.Out' })
      telegraph.tween({ targets: scout, x: { from: at.x - 150, to: at.x + 150 }, duration: 900, delay: 520, yoyo: true, repeat: -1, ease: 'Sine.InOut' })
      telegraph.tween({ targets: beam, angle: { from: 16, to: -16 }, duration: 450, yoyo: true, repeat: -1, ease: 'Sine.InOut' })
    },

    start() {
      telegraph.clear()
      markLinks = null
    },

    beat(beat, source, target, value, ids) {
      if (beat === 'MARK') {
        // The warning names the pair: both ducks ringed in the pair's colour, a dashed line between them.
        if (!source || !target) return
        // A redelivered beat (a reconnect) names a pair that is already marked.
        if (marked.some((pair) => pair.a === source || pair.b === source || pair.a === target || pair.b === target)) return
        const tint = PAIR_TINTS[marked.length % PAIR_TINTS.length]!
        marked.push({ a: source, b: target, tint })
        // Each of the two wears the other's name in the pair's colour: who trades with whom, at a glance.
        const names = [stage.name(ids.source), stage.name(ids.target)]
        const colour = `#${tint.toString(16).padStart(6, '0')}`
        targetMark(stage, telegraph, source, names[1] ? `↔ ${nameList([names[1]], '', 12)}` : 'BỊ NHẮM', colour, marked.length * 4)
        targetMark(stage, telegraph, target, names[0] ? `↔ ${nameList([names[0]], '', 12)}` : 'BỊ NHẮM', colour, marked.length * 4 + 2)
        if (!markLinks) {
          const links = telegraph.add(scene.add.graphics().setDepth(DEPTH.air - 1))
          markLinks = links
          telegraph.onUpdate(() => {
            if (!links.active) return
            links.clear()
            for (const pair of marked) {
              if (isAlive(pair.a) && isAlive(pair.b)) dashed(links, { x: pair.a.root.x, y: pair.a.root.y - 58 }, { x: pair.b.root.x, y: pair.b.root.y - 58 }, pair.tint, -40)
            }
          })
        }
        if (names[0] && names[1]) markedNames.push(nameList([names[0], names[1]], ' ↔ ', 18))
        if (markedNames.length) stage.banner.line(`Đang nhắm: ${markedNames.join(', ')}.\nMỗi cặp sẽ bị bốc lên rồi thả xuống đổi chỗ cho nhau.`)
        return
      }
      if (beat === 'ABDUCT') {
        if (!source || !target) return
        // Idempotent: a duck is under one saucer at most, however often the beat is delivered.
        if (captured(source, ids.source) || captured(target, ids.target)) return
        const tint = PAIR_TINTS[pairs.length % PAIR_TINTS.length]!
        const index = pairs.length * 2
        const link = scope.add(scene.add.graphics().setDepth(DEPTH.air - 1))
        pairs.push({ a: capture(source, tint, index), b: capture(target, tint, index + 1), aId: ids.source, bId: ids.target, tint, link, swapped: false })
        return
      }
      if (beat === 'SWAP') {
        // Only the pair the beat names, in either order: a SWAP for a pair this show never captured (its
        // ABDUCT was missed) is ignored and never drops another pair.
        if (!ids.source || !ids.target) return
        const pair = pairs.find((candidate) => (candidate.aId === ids.source && candidate.bId === ids.target) || (candidate.aId === ids.target && candidate.bId === ids.source))
        if (!pair || pair.swapped) return
        pair.swapped = true
        // `value` is the source duck's gain.
        const gain = pair.aId === ids.source ? value : -value
        // One shout for the tick, however many pairs trade on it.
        if (scene.time.now - lastSwapCalloutAt > 400) {
          lastSwapCalloutAt = scene.time.now
          // Over the pack (the camera's view also holds the banks, more so on a phone).
          const flock = stage.ducks()
          const view = stage.view()
          const x = flock.length ? flock.reduce((sum, duck) => sum + duck.root.x, 0) / flock.length : view.centerX
          const y = flock.length ? Math.min(...flock.map((duck) => duck.root.y)) - 96 : view.centerY
          stage.callout(x, y, 'ĐỔI CHỖ!', 'gold', 30)
          stage.shake(180, 0.004)
        }
        if (reducedMotion) dropPair(pair, gain)
        else scope.later(CARRY_MS, () => dropPair(pair, gain))
      }
    },

    end() {
      telegraph.clear()
      // Normally every pair has let go by now (SWAP comes before the end); this covers a SWAP that never came.
      let pending = false
      for (const pair of pairs) {
        if (!pair.a.dropped || !pair.b.dropped) { pending = true; dropPair(pair, 0) }
      }
      if (reducedMotion) return 0
      return pending ? FALL_MS + 760 : 760
    },
  }
}
