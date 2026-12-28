import type PhaserType from 'phaser'
import { approach, attach, DEPTH, isAlive, loopSprite, packEnds, worldSprite, type Point, type RiverShowFactory } from './stage'

/**
 * MOTHER_DUCK (Vịt Mẹ điểm danh). Telegraph: Mother Duck swims up through the pack from behind, hearts
 * in her wake. Event: she leads at the front, every duck gets a heart and answers the roll call in turn
 * ("CÓ!"), front to back. Absurdly peaceful. When it ends she swims off and the race is back on.
 */

const MOTHER_SIZE = 196
const LEAD = 168

export const motherDuckShow: RiverShowFactory = (stage) => {
  const { scene, reducedMotion, mobile } = stage
  const scope = stage.scope()
  const marks = stage.scope()
  let mother: PhaserType.GameObjects.Sprite | null = null
  let leaving = false
  /** `arrival` goes 0 → 1 while she swims up from behind during the warning; 1 once she leads. */
  const pace = { arrival: 1 }
  let entryX = 0

  /** At the head of the line: ahead of the front duck, on the pack's centre line. */
  const front = (): Point => {
    const { front: leader, center } = packEnds(stage.ducks())
    if (leader && center) return { x: leader.root.x + LEAD, y: center.y - 6 }
    const view = stage.view()
    return { x: view.centerX + (view.right - view.centerX) * 0.62, y: view.centerY }
  }

  const follow = () => scope.onUpdate((delta) => {
    if (!mother?.active || leaving) return
    const target = front()
    const x = entryX + (target.x - entryX) * pace.arrival
    const k = reducedMotion ? 1 : approach(delta, 200)
    mother.x += (x - mother.x) * k
    mother.y += (target.y - mother.y) * k
  })

  /** A heart that drifts up from a spot and fades. */
  const floatHeart = (x: number, y: number, size: number) => {
    const heart = scope.add(loopSprite(scene, 'river-heart', x, y, size, Math.floor(Math.random() * 12)).setDepth(DEPTH.air - 10).setAlpha(0.95))
    scope.tween({ targets: heart, y: y - 70 - Math.random() * 40, x: x + (Math.random() - 0.5) * 50, alpha: 0, duration: 1100 + Math.random() * 500, ease: 'Sine.Out', onComplete: () => heart.destroy() })
  }

  const enter = () => {
    if (mother) return
    const target = front()
    mother = worldSprite(stage, scope, 'river-mother', target.x, target.y, MOTHER_SIZE, DEPTH.water)
    follow()
    if (!reducedMotion) scope.every(mobile ? 520 : 300, () => { if (mother?.active && !leaving) floatHeart(mother.x - 40 + Math.random() * 60, mother.y - 70, 26 + Math.random() * 14) })
  }

  return {
    warn(seconds) {
      enter()
      if (reducedMotion || !mother) return
      // She comes up from behind the pack and takes the lead just as the event starts.
      entryX = stage.view().left - 160
      pace.arrival = 0
      mother.x = entryX
      scope.tween({ targets: pace, arrival: 1, duration: Math.max(300, seconds * 1000 - 150), ease: 'Sine.InOut' })
    },

    start(seconds) {
      enter()
      scene.tweens.killTweensOf(pace)
      pace.arrival = 1
      if (mother) stage.callout(mother.x - 10, mother.y - 118, 'ĐIỂM DANH!', 'pink', 24)
      // Front to back, like a register being read.
      const ducks = stage.ducks().sort((a, b) => b.root.x - a.root.x)
      ducks.forEach((duck, index) => {
        const heart = attach(stage, marks, duck, 'river-heart', 36, -44, 30, false, index * 2)
        if (!reducedMotion) marks.tween({ targets: heart, y: -50, duration: 520, delay: index * 60, yoyo: true, repeat: -1, ease: 'Sine.InOut' })
      })
      if (ducks.length === 0) return
      const step = Math.max(140, Math.min(360, (seconds * 1000 - 700) / ducks.length))
      ducks.forEach((duck, index) => scope.later(350 + index * step, () => {
        if (isAlive(duck)) stage.callout(duck.root.x + 8, duck.root.y - 78, 'CÓ!', 'pink', 16)
      }))
    },

    end() {
      const sprite = mother
      if (!sprite?.active) { marks.clear(); return 0 }
      const { center } = packEnds(stage.ducks())
      if (center) stage.callout(center.x, center.y - 110, 'GIẢI TÁN!', 'gold', 26)
      if (reducedMotion) { marks.clear(); return 0 }
      leaving = true
      // She swims off ahead; the hearts pop.
      scope.tween({ targets: sprite, x: sprite.x + 560, alpha: 0, duration: 620, ease: 'Quad.In' })
      marks.later(220, () => marks.clear())
      return 660
    },
  }
}
