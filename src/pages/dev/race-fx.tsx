import { useEffect, useId, useRef, useState } from 'react'
import type PhaserType from 'phaser'
import { RACE_FX_DECOR, RACE_FX_ICONS, RACE_FX_SHEETS, type RaceFxSheetKey } from '@/lib/race-fx/manifest'
import { callout, createParticleTextures, createRaceFxAnims, decorKey, iconKey, loopSprite, playFx, preloadRaceFx } from '@/components/racing/race-fx'
import { RIVER_EVENT_COPY, type RiverEventKind } from '@/components/racing/river-event-copy'
import type { RiverSimulator } from '@/components/racing/river-events/simulator'

declare global {
  interface Window { __riverSim?: RiverSimulator }
}

const KINDS = Object.keys(RIVER_EVENT_COPY) as RiverEventKind[]
const GALLERY = { width: 1400, cell: 150, columns: 9 }

/** Simulator settings, readable from the query string so a script can open a given setup directly. */
function initialSettings() {
  const query = new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search)
  const ducks = Number(query.get('ducks'))
  return {
    ducks: [6, 8, 10, 12].includes(ducks) ? ducks : 8,
    reducedMotion: query.get('reduced') === '1',
    mobile: query.get('mobile') === '1',
    allDucks: query.get('all') !== '0',
  }
}

/**
 * Visual QA for the race FX set: the river event simulator (every event's telegraph and payoff on fake
 * ducks, fed the engine's event sequence), then every loop playing, every one-shot re-fired on a timer,
 * icons and decor.
 */
export default function RaceFxGalleryPage() {
  const id = useId().replace(/:/g, '')
  const galleryId = `race-fx-${id}`
  const simulatorId = `river-sim-${id}`
  const [settings, setSettings] = useState(initialSettings)
  const simulator = useRef<RiverSimulator | null>(null)

  useEffect(() => {
    let active = true
    let created: RiverSimulator | null = null
    void Promise.all([import('phaser'), import('@/components/racing/river-events/simulator')]).then(([module, { createRiverSimulator }]) => {
      if (!active) return
      created = createRiverSimulator(module.default ?? module, simulatorId, settings)
      simulator.current = created
      window.__riverSim = created
    })
    return () => {
      active = false
      created?.destroy()
      if (simulator.current === created) simulator.current = null
      if (window.__riverSim === created) delete window.__riverSim
    }
  }, [simulatorId, settings])

  useEffect(() => {
    let game: PhaserType.Game | null = null
    let active = true
    const { width, cell, columns } = GALLERY
    const sheetRows = Math.ceil(RACE_FX_SHEETS.length / columns)
    const iconsPerRow = Math.floor((width - 80) / 72)
    const iconY = 90 + sheetRows * (cell + 10) + 10
    const iconRows = Math.ceil(RACE_FX_ICONS.length / iconsPerRow)
    const calloutY = iconY + iconRows * 76 + 20
    const decorY = calloutY + 100
    const height = decorY + Math.ceil(RACE_FX_DECOR.length / 10) * 120 + 20
    void import('phaser').then((module) => {
      if (!active) return
      const Phaser = module.default ?? module
      class Gallery extends Phaser.Scene {
        constructor() { super('race-fx-gallery') }
        preload() { preloadRaceFx(this) }
        create() {
          createParticleTextures(this)
          createRaceFxAnims(this)
          const label = (x: number, y: number, text: string) => this.add.text(x, y, text, { fontFamily: 'monospace', fontSize: '11px', color: '#dbeafe' }).setOrigin(0.5, 0)
          RACE_FX_SHEETS.forEach((sheet, index) => {
            const x = 80 + (index % columns) * cell
            const y = 90 + Math.floor(index / columns) * (cell + 10)
            this.add.rectangle(x, y, cell - 10, cell - 10, 0x1a78ab).setStrokeStyle(2, 0x34a8da)
            label(x, y + cell / 2 - 18, `${sheet.key}${sheet.loop ? '' : ' ↻'}`)
            if (sheet.loop) {
              loopSprite(this, sheet.key, x, y - 6, cell - 30)
            } else {
              const fire = () => playFx(this, sheet.key as RaceFxSheetKey, x, y - 6, { size: cell - 20, depth: 10 })
              fire()
              this.time.addEvent({ delay: 1600, loop: true, callback: fire })
            }
          })
          RACE_FX_ICONS.forEach((icon, index) => {
            const x = 70 + (index % iconsPerRow) * 72
            const y = iconY + Math.floor(index / iconsPerRow) * 76
            this.add.circle(x, y, 22, 0x100b20, 0.85).setStrokeStyle(2, 0xffffff, 0.7)
            this.add.image(x, y, iconKey(icon)).setDisplaySize(34, 34)
            label(x, y + 28, icon.replace('river-', 'r-'))
          })
          RACE_FX_DECOR.forEach((decor, index) => {
            const x = 70 + (index % 10) * 130
            const y = decorY + Math.floor(index / 10) * 120
            this.add.image(x, y, decorKey(decor)).setDisplaySize(80, 80)
            label(x, y + 46, decor)
          })
          const tones = ['fire', 'nitro', 'gold', 'ice', 'green', 'pink', 'gray'] as const
          const words = ['BOOM!', 'NITRO!', '+1 QP', 'BLOCKED!', 'DODGE!', 'SLIP!', 'MUTED']
          this.time.addEvent({ delay: 1400, loop: true, callback: () => tones.forEach((tone, index) => callout(this, 120 + index * 170, calloutY, words[index]!, tone, false)) })
        }
      }
      game = new Phaser.Game({
        type: Phaser.AUTO, parent: galleryId, backgroundColor: '#0f2233', width, height, scene: Gallery,
        scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
      })
      const parent = document.getElementById(galleryId)
      if (parent) parent.style.aspectRatio = `${width} / ${height}`
    })
    return () => { active = false; game?.destroy(true) }
  }, [galleryId])

  const toggle = (key: 'reducedMotion' | 'mobile' | 'allDucks') => setSettings((current) => ({ ...current, [key]: !current[key] }))
  const button = 'rounded-lg border border-white/15 bg-white/10 px-3 py-1.5 text-sm font-bold hover:bg-white/20'

  return (
    <main className="min-h-screen bg-[#0b1a28] p-6 text-white">
      <h1 className="font-display text-3xl">Race FX gallery</h1>

      <h2 className="mt-4 font-display text-xl">River event simulator</h2>
      <p className="mb-3 text-sm text-white/60">
        A fake engine sends the event sequence of <code>docs/2027/06-race-mechanics.md</code> (warning 2.5s → started → beats → ended) and moves the ducks
        the way the real one would. Purely a preview: no race, no API.
      </p>
      <div className="mb-2 flex flex-wrap gap-2">
        {KINDS.map((kind) => (
          <button key={kind} type="button" data-kind={kind} className={button} onClick={() => simulator.current?.play(kind)}>
            {RIVER_EVENT_COPY[kind].icon} {RIVER_EVENT_COPY[kind].name}
          </button>
        ))}
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
        <label className="flex items-center gap-1.5">
          Ducks
          <select
            className="rounded border border-white/20 bg-[#0f2233] px-2 py-1" value={settings.ducks}
            onChange={(event) => setSettings((current) => ({ ...current, ducks: Number(event.target.value) }))}
          >
            {[6, 8, 10, 12].map((count) => <option key={count} value={count}>{count}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={settings.reducedMotion} onChange={() => toggle('reducedMotion')} /> reduced motion</label>
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={settings.mobile} onChange={() => toggle('mobile')} /> mobile (720×720)</label>
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={settings.allDucks} onChange={() => toggle('allDucks')} /> canvas passes <code>allDucks</code></label>
        <span className="mx-1 text-white/30">|</span>
        <button type="button" data-action="finish" className={button} onClick={() => simulator.current?.finishRace()}>RACE_FINISHED now</button>
        <button type="button" data-action="cut" className={button} onClick={() => simulator.current?.cutOff()}>Cut the stream (no ENDED)</button>
        <button type="button" data-action="seek" className={button} onClick={() => simulator.current?.seek()}>Seek (reset)</button>
      </div>
      <div id={simulatorId} className={`mb-8 w-full overflow-hidden rounded-2xl border-2 border-white/10 ${settings.mobile ? 'aspect-square max-w-[720px]' : 'aspect-[1280/640] max-w-[1280px]'}`} />

      <h2 className="font-display text-xl">Sheets, icons, decor, callouts</h2>
      <p className="mb-4 text-sm text-white/60">Loops play continuously; ↻ one-shots re-fire every 1.6s. Regenerate assets with <code>pnpm race:fx</code>.</p>
      <div id={galleryId} className="w-full overflow-hidden rounded-2xl border-2 border-white/10" />
    </main>
  )
}
