import type PhaserType from 'phaser'
import { approach, attach, DEPTH, isAlive, packEnds, speedPill, worldSprite, type DuckAnchor, type Point, type RiverShowFactory, type Scope } from './stage'

/**
 * CROCODILE (Cá sấu săn mồi). Telegraph: two eyes surface behind the pack and close in. Event: the
 * crocodile rises and snaps at the tail of whoever is last; that duck sweats and carries its "+14%" pill.
 * Each CHASE beat moves the crocodile, the sweat and the pill to the new last duck.
 */

const CROC_SIZE = 178
/** Where the crocodile sits relative to its prey: snout at the duck's tail. */
const BEHIND = { x: -122, y: 8 }
const SWITCH_CALLOUT_GAP_MS = 700

export const crocodileShow: RiverShowFactory = (stage) => {
  const { scene, reducedMotion } = stage
  const scope = stage.scope()
  let marks: Scope = stage.scope()
  let croc: PhaserType.GameObjects.Sprite | null = null
  let prey: DuckAnchor | null = null
  let preyId: string | null = null
  let hunting = false
  let leaving = false
  let lastSwitchCalloutAt = -Infinity
  let risenAt = 0

  /** Where the crocodile wants to be: on its prey's tail, or trailing the back of the pack while it lurks. */
  const home = (): Point => {
    if (hunting && isAlive(prey)) return { x: prey.root.x + BEHIND.x, y: prey.root.y + BEHIND.y }
    const { back } = packEnds(stage.ducks())
    if (back) return { x: back.root.x - 210, y: back.root.y + 6 }
    const view = stage.view()
    return { x: view.left + 110, y: view.centerY }
  }

  const follow = () => scope.onUpdate((delta) => {
    if (!croc?.active || leaving) return
    const target = home()
    const k = reducedMotion ? 1 : approach(delta, hunting ? 110 : 260)
    croc.x += (target.x - croc.x) * k
    croc.y += (target.y - croc.y) * k
  })

  const chase = (view: DuckAnchor, playerId: string | null, multiplier: number) => {
    if (prey === view) return
    const switched = prey !== null
    prey = view
    preyId = playerId
    marks.clear()
    marks = stage.scope()
    attach(stage, marks, view, 'river-panic', 42, -40, 58)
    if (multiplier > 0 && multiplier !== 1) speedPill(stage, marks, view, multiplier)
    const now = scene.time.now
    if (!switched) {
      stage.callout(view.root.x, view.root.y - 96, 'CHẠY ĐI!', 'fire', 22)
    } else if (now - lastSwitchCalloutAt > SWITCH_CALLOUT_GAP_MS) {
      lastSwitchCalloutAt = now
      stage.callout(view.root.x, view.root.y - 96, 'ĐỔI MỒI!', 'green', 20)
      if (croc?.active && !reducedMotion && now - risenAt > 320) {
        // The lunge at the new prey (once the crocodile has finished rising: both tween its size).
        scope.tween({ targets: croc, displayWidth: CROC_SIZE * 1.16, displayHeight: CROC_SIZE * 1.16, duration: 110, yoyo: true, ease: 'Quad.Out' })
      }
    }
  }

  return {
    warn(seconds) {
      const view = stage.view()
      const target = home()
      croc = worldSprite(stage, scope, 'river-croc-lurk', reducedMotion ? target.x : view.left - 140, target.y, 128, DEPTH.water)
      if (!reducedMotion) {
        croc.setAlpha(0)
        scope.tween({ targets: croc, alpha: 1, duration: Math.min(600, seconds * 400) })
      }
      follow()
    },

    start(_seconds, effects) {
      const from = croc?.active ? { x: croc.x, y: croc.y } : home()
      const hadTelegraph = Boolean(croc)
      croc?.destroy()
      hunting = true
      risenAt = scene.time.now
      croc = worldSprite(stage, scope, 'river-croc', from.x, from.y, CROC_SIZE, DEPTH.water)
      if (!hadTelegraph) follow()
      if (!reducedMotion) {
        croc.setScale(croc.scaleX * 0.5, croc.scaleY * 0.5)
        scope.tween({ targets: croc, displayWidth: CROC_SIZE, displayHeight: CROC_SIZE, duration: 260, ease: 'Back.Out' })
        stage.burst('splash', from.x, from.y + 8, 150)
      }
      // The two at the back: the duck with the bigger push is last, and the prey until a CHASE beat says otherwise.
      const ranked = [...effects].sort((a, b) => b.multiplier - a.multiplier)
      const first = ranked[0]
      const firstView = first ? stage.duckView(first.playerId) : null
      if (first && isAlive(firstView)) chase(firstView, first.playerId, first.multiplier)
      for (const effect of ranked.slice(1)) {
        const view = stage.duckView(effect.playerId)
        const percent = Math.round((effect.multiplier - 1) * 100)
        if (isAlive(view) && percent !== 0) stage.callout(view.root.x, view.root.y - 84, `${percent > 0 ? '+' : ''}${percent}%`, 'green', 18)
      }
    },

    beat(beat, source, _target, value, ids) {
      if (beat !== 'CHASE' || !source || ids.source === preyId) return
      chase(source, ids.source, value)
    },

    end() {
      marks.clear()
      leaving = true
      const sprite = croc
      if (!sprite?.active) return 0
      if (reducedMotion) return 0
      stage.burst('splash', sprite.x + 30, sprite.y + 6, 140)
      scope.tween({ targets: sprite, alpha: 0, scaleY: sprite.scaleY * 0.45, y: sprite.y + 26, duration: 420, ease: 'Quad.In' })
      return 460
    },
  }
}
