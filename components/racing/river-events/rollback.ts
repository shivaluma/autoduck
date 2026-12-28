import type PhaserType from 'phaser'
import { DEPTH, isAlive, loopSprite, type RiverShowFactory } from './stage'

/**
 * ROLLBACK (Rollback production). An incident inside the game's own fiction, drawn in the game's own
 * comic style so nobody takes it for a real browser or OS error: the banner is the incident alert, the
 * river gets tape scanlines and glitch bars, a "◀◀" rewind glyph counts back the seconds while the ducks
 * swim backwards with their wakes thrown ahead of them, and a rubber stamp closes it: "ĐÃ ROLLBACK."
 */

const STAMP_MS = 1500

export const rollbackShow: RiverShowFactory = (stage) => {
  const { scene, reducedMotion, mobile, width, height, screen } = stage
  const scope = stage.scope()
  const live = stage.scope()
  const osdY = height - (mobile ? 150 : 104)
  let rewound = 3
  let counter: PhaserType.GameObjects.Text | null = null
  let startedAt = 0
  let durationMs = 1000

  /** Brief horizontal tears across the picture. */
  const glitch = (bars: PhaserType.GameObjects.Graphics, strength: number) => {
    bars.clear()
    for (let i = 0; i < 3; i += 1) {
      const y = Math.random() * height
      const h = 4 + Math.random() * 16 * strength
      const shift = (Math.random() - 0.5) * 70
      bars.fillStyle(0xffffff, 0.10 * strength).fillRect(shift, y, width, h)
      bars.fillStyle(0x22d3ee, 0.22 * strength).fillRect(shift - 12, y + h, width, 2)
      bars.fillStyle(0xf472b6, 0.22 * strength).fillRect(shift + 12, y - 2, width, 2)
    }
  }

  const osdText = (x: number, y: number, label: string, size: number, color: string) => scene.add.text(x, y, label, {
    fontFamily: '"Arial Black", "Arial", sans-serif', fontSize: `${size}px`, fontStyle: 'bold italic', color, stroke: '#100b20', strokeThickness: 7,
  }).setOrigin(0, 0.5)

  return {
    warn() {
      if (reducedMotion) return
      // The picture starts to tear before the incident is declared.
      const bars = scope.add(scene.add.graphics())
      screen.add(bars)
      scope.every(380, () => {
        glitch(bars, 0.6)
        scope.later(70, () => { if (bars.active) bars.clear() })
      })
    },

    start(seconds) {
      scope.clear()
      durationMs = seconds * 1000
      startedAt = scene.time.now

      // Tape scanlines over the whole picture.
      const lines = live.add(scene.add.graphics())
      lines.fillStyle(0x0b1026, reducedMotion ? 0.07 : 0.13)
      for (let y = 0; y < height + 8; y += 4) lines.fillRect(0, y, width, 2)
      screen.add(lines)
      const bars = live.add(scene.add.graphics())
      screen.add(bars)

      // The rewind glyph and its counter, low on the screen so the pack stays in view.
      const glyph = loopSprite(scene, 'river-rewind', width / 2 - 118, osdY, mobile ? 78 : 92)
      const label = osdText(width / 2 - 56, osdY - 15, 'TUA NGƯỢC', mobile ? 17 : 20, '#fecaca')
      counter = osdText(width / 2 - 56, osdY + 15, '-0.0s', mobile ? 26 : 30, '#ffffff')
      for (const object of [glyph, label, counter]) { live.add(object); screen.add(object) }

      live.onUpdate(() => {
        const t = Math.min(1, (scene.time.now - startedAt) / durationMs)
        counter?.setText(`-${(rewound * t).toFixed(1)}s`)
        if (!reducedMotion) lines.setY((scene.time.now / 30) % 4)
      })
      if (reducedMotion) return

      live.every(70, () => glitch(bars, 1))
      stage.shake(200, 0.005)
      // Wakes thrown ahead of the ducks instead of behind them, and the river streaking the wrong way.
      for (const duck of stage.ducks()) {
        if (!isAlive(duck)) continue
        live.emitter(scene.add.particles(0, 0, 'p-foam', {
          follow: duck.root, followOffset: { x: 34, y: 20 }, lifespan: { min: 260, max: 480 }, speedX: { min: 90, max: 220 }, speedY: { min: -22, max: 22 },
          scale: { start: 0.4, end: 1.1 }, alpha: { start: 0.7, end: 0 }, frequency: mobile ? 70 : 36, quantity: 1,
        }).setDepth(95))
      }
      live.emitter(scene.add.particles(0, 0, 'p-streak', {
        x: -60, y: { min: 0, max: height }, speedX: { min: 1500, max: 2200 }, scaleX: { min: 1.4, max: 3 }, scaleY: { min: 0.5, max: 1 },
        alpha: { min: 0.2, max: 0.5 }, lifespan: 900, frequency: mobile ? 50 : 24, quantity: 1, tint: [0xe2e8f0, 0x67e8f9, 0xf9a8d4],
      }).setScrollFactor(0).setDepth(DEPTH.weather))
    },

    beat(beat, _source, _target, value) {
      if (beat === 'REWIND' && value > 0) rewound = value
    },

    end() {
      live.clear()
      counter = null
      // The stamp, where the rewind glyph was.
      const text = scene.add.text(0, -4, 'ĐÃ ROLLBACK.', {
        fontFamily: '"Arial Black", "Arial", sans-serif', fontSize: mobile ? '34px' : '42px', fontStyle: 'bold', color: '#ef4444', stroke: '#100b20', strokeThickness: 6,
      }).setOrigin(0.5)
      const note = scene.add.text(0, 30, `Đã tua lại ${rewound.toFixed(1)} giây. Item đã dùng không hoàn lại.`, {
        fontFamily: 'sans-serif', fontSize: '13px', fontStyle: 'bold', color: '#fee2e2', stroke: '#100b20', strokeThickness: 4,
      }).setOrigin(0.5)
      const w = Math.max(text.width, note.width) + 44
      const frame = scene.add.graphics()
      frame.fillStyle(0x100b20, 0.82).fillRoundedRect(-w / 2, -38, w, 88, 12)
      frame.lineStyle(5, 0xef4444, 1).strokeRoundedRect(-w / 2, -38, w, 88, 12)
      frame.lineStyle(2, 0xef4444, 0.8).strokeRoundedRect(-w / 2 + 7, -31, w - 14, 74, 8)
      const stamp = scope.add(scene.add.container(width / 2, osdY, [frame, text, note]).setAngle(-5))
      screen.add(stamp)
      if (reducedMotion) {
        scope.tween({ targets: stamp, alpha: 0, delay: STAMP_MS - 250, duration: 200 })
        return STAMP_MS
      }
      stamp.setScale(2.6).setAlpha(0)
      scope.tween({ targets: stamp, scale: 1, alpha: 1, duration: 170, ease: 'Cubic.In', onComplete: () => stage.shake(160, 0.006) })
      scope.tween({ targets: stamp, alpha: 0, y: osdY - 10, delay: STAMP_MS - 280, duration: 260 })
      return STAMP_MS
    },
  }
}
