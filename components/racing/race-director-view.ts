import type PhaserType from 'phaser'
import { RACE_TICK_RATE, type DuckSnapshot, type RaceEvent, type WildItemId } from '@/src/engine/protocol'
import { halfUp, readChaosSetup, type ChaosSetup } from '@/src/race/danger-zone'
import { callout } from './race-fx'
import {
  DANGER_HOLD_MS, DANGER_TURBULENT_HOLD_MS, DANGER_ZONE_NOTE, DANGER_ZONE_QUIET, DangerTracker, DecidingMoment, PAIR_COLORS, PHOTO_FINISH_MS, ROLE_BUBBLE,
  ROLE_LOSER, RaceDirector, TEAM_COLORS, TEAM_NAMES, VERDICT_TITLE, cardRuleLine, dangerLine, edgePlacement, etaSeconds, pairLetter, shortName, showdownTitle,
  verdictNames, type DecidingInput, type EdgePlacement,
} from './race-director'

/**
 * Phaser side of the broadcast director (docs/2027/06-race-mechanics.md §2): the danger-zone markers on the
 * ducks, the HUD leaderboard with its cut line, the director camera, the off-screen arrows, the showdown
 * plate, and the photo finish and verdict at the deciding crossing. The decisions are made in
 * `race-director.ts` and `src/race/danger-zone.ts`; nothing here affects the race, and nothing here knows
 * more than the frame being shown: a replay and a live race get the same pictures at the same moments.
 */

export interface DirectorDuckView {
  root: PhaserType.GameObjects.Container
  rankBg: PhaserType.GameObjects.Arc
  rankLabel: PhaserType.GameObjects.Text
  name: PhaserType.GameObjects.Text
}

export interface DirectorPlayer { playerId: string; name: string; isGhost?: boolean }

export interface DirectorViewOptions {
  players: readonly DirectorPlayer[]
  /** `RaceConfig.chaosConfig`, or just the card's type; anything else shows no danger zone. */
  chaos: unknown
  reducedMotion: boolean
  mobile: boolean
  duckView: (playerId: string) => DirectorDuckView | null
  /** Sibling HUD that the verdict plate covers (the event feed). */
  dimWhileVerdict?: PhaserType.GameObjects.Text | null
  /** The middle of the finish line in world pixels: the last seconds are framed with it. */
  finish?: { x: number; y: number } | null
}

export interface DirectorView {
  /** A chaos config that arrives after the scene was built (a live race's hello frame). */
  setChaos(chaos: unknown): void
  /** Ticks per second of the source, when it is not the engine's default. */
  setTickRate(tickRate: number): void
  /** `tick`: the world's tick, when the source knows it. */
  applyDucks(ducks: readonly DuckSnapshot[], snap?: boolean, tick?: number): void
  /** Every scene event, silent ones (a seek's fast-forward) included: the river-event state follows them. */
  handleEvent(event: RaceEvent): void
  /** Asks the camera for a shot of a duck (a hit, a pickup). */
  requestEventShot(playerId: string, durationMs: number, priority?: number): void
  /** Keeps a screen-pinned object of the canvas (title, event feed) at its size whatever the camera's zoom. */
  pin(object: PhaserType.GameObjects.GameObject): void
  /** Once per frame: camera and off-screen arrows. */
  update(time: number, delta: number, snapCamera: boolean): void
  /**
   * Playback speed multiplier for a timeline the viewer owns (a replay): under 1 for the moment before a
   * crossing that would settle the result, as judged from the ducks' positions and pace on this frame.
   * A live race never applies it.
   */
  timeScale(): number
  /**
   * Ends this director: pending callbacks (the photo-finish still, the verdict timer) do nothing from here
   * on, and what it owns outside the scene (the still's texture, the dev hook) is removed. Runs by itself
   * when the scene shuts down or is destroyed; a restarted scene builds a new director.
   */
  dispose(): void
}

const INK = 0x100b20
const PLATE = 0x1b1440
const RED = 0xdc2626
const AMBER = 0xfbbf24
const HAZARD_YELLOW = 0xfacc15
const GOLD = 0xfde047
const FONT = '"Arial Black", "Arial", sans-serif'

/** Rank badge colours: gold, silver, bronze, then a neutral pill. */
const RANK_COLORS = [
  { fill: 0xfacc15, text: '#100b20' },
  { fill: 0xe2e8f0, text: '#100b20' },
  { fill: 0xf59e0b, text: '#100b20' },
  { fill: 0x312e81, text: '#ffffff' },
] as const
const DANGER_RANK = { fill: RED, text: '#ffffff' } as const

const EFFECT_ICONS: Record<string, string> = {
  BUBBLE_SHIELD: '🫧', FEATHER: '🪶', SHOCK_ABSORBER: '🦺', NITRO: '⚡', DRAFT_FIN: '🦈', PADDLE_BURST: '🛶', SLOWED: '💫',
}
const WILD_ICONS: Record<WildItemId, string> = {
  MINI_NITRO: '⚡', TAILWIND: '🌊', MINI_BUBBLE: '🫧', MINI_ROCKET: '🚀', BANANA: '🍌', QUACK_HORN: '🔊', FEATHER: '🪽', SLIPSTREAM_MAGNET: '🧲',
}

const DEPTH = { vignette: 983, indicator: 996, hud: 1000, plate: 1100, verdict: 1200, inset: 1210 } as const
const RING_KEY = 'dz-ring'
const BUBBLE_RING_KEY = 'dz-ring-bubble'
const VIGNETTE_KEY = 'dz-vignette'
const INSET_KEY = 'dz-photo-finish'
const INDICATORS = 4
/** River events that throw ducks around: the losing set is held longer while they run. */
const TURBULENT_KINDS = new Set(['UFO', 'ROLLBACK', 'QUACKEN'])
const VERDICT_MS = 4200
const HUD_TAIL_REFRESH_MS = 150

const hex = (color: number) => `#${color.toString(16).padStart(6, '0')}`

function makeTextures(scene: PhaserType.Scene) {
  const ring = (key: string, color: number, fill: number) => {
    if (scene.textures.exists(key)) return
    const g = scene.make.graphics({ x: 0, y: 0 }, false)
    g.fillStyle(color, fill).fillEllipse(72, 36, 112, 44)
    g.lineStyle(12, INK, 1).strokeEllipse(72, 36, 116, 48)
    g.lineStyle(7, color, 1).strokeEllipse(72, 36, 116, 48)
    // Hazard notches round the ring.
    for (let notch = 0; notch < 10; notch += 1) {
      const angle = (notch / 10) * Math.PI * 2
      g.fillStyle(HAZARD_YELLOW, 1).fillCircle(72 + Math.cos(angle) * 58, 36 + Math.sin(angle) * 24, 3.5)
    }
    g.generateTexture(key, 144, 72)
    g.destroy()
  }
  ring(RING_KEY, 0xef4444, 0.3)
  ring(BUBBLE_RING_KEY, AMBER, 0.12)
  if (!scene.textures.exists(VIGNETTE_KEY)) {
    const texture = scene.textures.createCanvas(VIGNETTE_KEY, 256, 128)
    if (texture) {
      const context = texture.getContext()
      const gradient = context.createRadialGradient(128, 64, 30, 128, 64, 150)
      gradient.addColorStop(0, 'rgba(16,11,32,0)')
      gradient.addColorStop(0.55, 'rgba(16,11,32,0.12)')
      gradient.addColorStop(1, 'rgba(16,11,32,0.78)')
      context.fillStyle = gradient
      context.fillRect(0, 0, 256, 128)
      texture.refresh()
    }
  }
}

export function createDirectorView(scene: PhaserType.Scene, options: DirectorViewOptions): DirectorView {
  const { reducedMotion, mobile } = options
  const width = scene.scale.width
  const height = scene.scale.height
  makeTextures(scene)

  // Official ducks first, so a tracker index is also a director index; ghosts only count for the pack shot.
  const official = options.players.filter((player) => !player.isGhost)
  const everyone = [...official, ...options.players.filter((player) => player.isGhost)]
  const names = everyone.map((player) => player.name)
  const allIndex = new Map(everyone.map((player, index) => [player.playerId, index] as const))
  const views = everyone.map((player) => options.duckView(player.playerId))
  const snapshots: Array<DuckSnapshot | null> = everyone.map(() => null)
  const rate = new Float32Array(everyone.length)
  const lastProgress = new Float32Array(everyone.length)
  let lastTick = -1

  // Screen-space layers. The camera's zoom scales everything it draws, pinned objects included, so each
  // layer is scaled back every frame (as river-event-fx.ts does for its banner): HUD pixels stay HUD pixels.
  const layers: PhaserType.GameObjects.Container[] = []
  const layer = (depth: number) => {
    const container = scene.add.container(0, 0).setScrollFactor(0).setDepth(depth)
    layers.push(container)
    return container
  }
  const vignetteLayer = layer(DEPTH.vignette)
  const indicatorLayer = layer(DEPTH.indicator)
  const hudLayer = layer(DEPTH.hud)
  const plateLayer = layer(DEPTH.plate)
  const verdictLayer = layer(DEPTH.verdict)

  // --- HUD panel ------------------------------------------------------------------------------------
  const panelWidth = mobile ? 210 : 272
  const panelX = width - 14 - panelWidth
  // On the small canvas the top strip belongs to the title and the music credit.
  const panelY = mobile ? 46 : 14
  const safeRight = width - panelX + 8
  const safeCentreX = (width - safeRight) / 2
  const panel = scene.add.graphics()
  const tape = scene.add.graphics()
  const header = scene.add.text(panelX + 10, panelY + 8, '', {
    fontFamily: 'sans-serif', fontSize: mobile ? '13px' : '15px', fontStyle: 'bold', color: hex(GOLD), wordWrap: { width: panelWidth - 20 },
  })
  const sub = scene.add.text(panelX + 10, panelY + 30, '', {
    fontFamily: 'sans-serif', fontSize: mobile ? '12px' : '13.5px', fontStyle: 'bold', color: '#e2e8f0', wordWrap: { width: panelWidth - 20 },
  })
  const footer = scene.add.text(panelX + panelWidth / 2, 0, '', {
    fontFamily: FONT, fontSize: mobile ? '13px' : '16px', fontStyle: 'bold', color: '#ffffff', align: 'center', wordWrap: { width: panelWidth - 22 },
    backgroundColor: '#991b1b', padding: { x: 8, y: 6 },
  }).setOrigin(0.5, 0).setVisible(false)

  /** Under the footer, small: the zone is race position, not who ends up with the Scar. */
  const footNote = scene.add.text(panelX + panelWidth / 2, 0, '', {
    fontFamily: 'sans-serif', fontSize: mobile ? '10.5px' : '11.5px', fontStyle: 'bold', color: '#cbd5e1', align: 'center', wordWrap: { width: panelWidth - 16 },
  }).setOrigin(0.5, 0).setVisible(false)

  const headerBlock = mobile ? 52 : 58
  const footerBlock = mobile ? 76 : 80
  const rowHeight = Math.max(14, Math.min(34, Math.floor((height - panelY - 14 - headerBlock - footerBlock) / Math.max(1, official.length))))
  const rowFont = Math.max(11, Math.round(rowHeight * 0.62))
  const nameChars = mobile ? 9 : 12
  const rows = official.map(() => {
    const bg = scene.add.rectangle(panelX + 4, 0, panelWidth - 8, rowHeight - 2, RED, 0).setOrigin(0, 0)
    const rank = scene.add.text(panelX + 32, 0, '', { fontFamily: FONT, fontSize: `${rowFont}px`, color: '#ffffff' }).setOrigin(1, 0.5)
    const chip = scene.add.rectangle(panelX + 40, 0, 16, rowHeight - 8, 0xffffff, 1).setStrokeStyle(2, INK, 1).setOrigin(0, 0.5).setVisible(false)
    const chipLabel = scene.add.text(panelX + 48, 0, '', { fontFamily: FONT, fontSize: `${Math.max(9, rowFont - 6)}px`, color: '#100b20' }).setOrigin(0.5).setVisible(false)
    const name = scene.add.text(panelX + 40, 0, '', { fontFamily: 'sans-serif', fontSize: `${rowFont}px`, fontStyle: 'bold', color: '#ffffff' }).setOrigin(0, 0.5)
    const tail = scene.add.text(panelX + panelWidth - 8, 0, '', { fontFamily: 'sans-serif', fontSize: `${Math.max(10, rowFont - 4)}px`, color: '#ffffff' }).setOrigin(1, 0.5)
    return { bg, rank, chip, chipLabel, name, tail, shown: -1, state: -1, tailText: '' }
  })
  hudLayer.add(panel)
  for (const row of rows) hudLayer.add(row.bg)
  hudLayer.add([header, sub])
  for (const row of rows) hudLayer.add([row.rank, row.chip, row.chipLabel, row.name, row.tail])
  hudLayer.add([tape, footer, footNote])
  let rowsTop = panelY + headerBlock
  let lastTailRefresh = 0
  let hudDirty = true
  let headerText = ''
  let subText = ''
  let footerText = ''
  let lineKey = ''

  // --- On the ducks ---------------------------------------------------------------------------------
  const marks = official.map((player, index) => {
    const view = views[index]
    if (!view) return null
    const ring = scene.add.image(0, 26, RING_KEY).setVisible(false)
    view.root.addAt(ring, 0)
    const pulse = reducedMotion ? null : scene.tweens.add({ targets: ring, scale: 1.14, alpha: 0.72, duration: 420, yoyo: true, repeat: -1, ease: 'Sine.InOut', paused: true })
    const tagBg = scene.add.rectangle(0, 0, 20, 18, 0xffffff, 1).setStrokeStyle(3, INK, 1)
    const tagLabel = scene.add.text(0, 0, '', { fontFamily: FONT, fontSize: '13px', color: '#100b20' }).setOrigin(0.5)
    const tag = scene.add.container(-view.name.width / 2 - 15, view.name.y + view.name.height / 2, [tagBg, tagLabel]).setVisible(false)
    view.root.add(tag)
    return { ring, pulse, tag, tagBg, tagLabel, state: 0 }
  })

  // --- Off-screen arrows ----------------------------------------------------------------------------
  const indicators = Array.from({ length: INDICATORS }, () => {
    const arrow = scene.add.graphics()
    arrow.fillStyle(INK, 1).fillTriangle(30, 0, 12, -13, 12, 13)
    arrow.fillStyle(0xef4444, 1).fillTriangle(25, 0, 14, -8, 14, 8)
    const disc = scene.add.circle(0, 0, 16, RED, 1).setStrokeStyle(3, INK, 1)
    const face = scene.add.image(0, 0, RING_KEY).setDisplaySize(30, 30).setVisible(false)
    const initial = scene.add.text(0, 0, '', { fontFamily: FONT, fontSize: '15px', color: '#ffffff' }).setOrigin(0.5)
    const label = scene.add.text(0, 22, '', { fontFamily: 'sans-serif', fontSize: '14px', fontStyle: 'bold', color: '#ffffff', stroke: '#100b20', strokeThickness: 5 }).setOrigin(0.5, 0)
    const root = scene.add.container(0, 0, [arrow, disc, face, initial, label]).setVisible(false)
    indicatorLayer.add(root)
    return { root, arrow, face, initial, label, duck: -1 }
  })
  const placement: EdgePlacement = { x: 0, y: 0, angle: 0, offscreen: false }

  // --- Showdown: vignette and lower-third plate -----------------------------------------------------
  const vignette = scene.add.image(width / 2, height / 2, VIGNETTE_KEY).setDisplaySize(width, height).setAlpha(0)
  vignetteLayer.add(vignette)
  const plateBox = scene.add.graphics()
  const plateTitle = scene.add.text(0, 0, '', { fontFamily: FONT, fontSize: mobile ? '19px' : '24px', fontStyle: 'bold italic', color: hex(GOLD), stroke: '#100b20', strokeThickness: 6 }).setOrigin(0, 0.5)
  const plateNames = scene.add.text(0, 0, '', { fontFamily: FONT, fontSize: mobile ? '16px' : '21px', fontStyle: 'bold', color: '#ffffff', stroke: '#100b20', strokeThickness: 5 }).setOrigin(0, 0.5)
  const plateRight = mobile ? width - 14 : panelX - 18
  const plateY = mobile ? height - 150 : height - 54
  const plateMaxWidth = mobile ? width - 28 : Math.min(640, plateRight - 250)
  const plate = scene.add.container(plateRight, plateY, [plateBox, plateTitle, plateNames]).setVisible(false).setAlpha(0)
  plateLayer.add(plate)
  let plateShown = false
  let plateKey = ''

  // --- Verdict and photo finish ---------------------------------------------------------------------
  const verdictBox = scene.add.graphics()
  const verdictTitle = scene.add.text(0, -34, VERDICT_TITLE, { fontFamily: FONT, fontSize: mobile ? '36px' : '46px', fontStyle: 'bold italic', color: hex(GOLD), stroke: '#100b20', strokeThickness: 10 }).setOrigin(0.5)
  const verdictWho = scene.add.text(0, 16, '', { fontFamily: FONT, fontSize: mobile ? '22px' : '30px', fontStyle: 'bold', color: '#ffffff', stroke: '#100b20', strokeThickness: 7, align: 'center', wordWrap: { width: mobile ? 420 : 620 } }).setOrigin(0.5, 0)
  const verdictNote = scene.add.text(0, 0, '', { fontFamily: 'sans-serif', fontSize: '13px', fontStyle: 'bold', color: '#fecaca' }).setOrigin(0.5, 0)
  const verdict = scene.add.container(safeCentreX, height - (mobile ? 250 : 128), [verdictBox, verdictTitle, verdictWho, verdictNote]).setVisible(false)
  const photoTag = scene.add.text(0, 0, 'PHOTO FINISH', { fontFamily: FONT, fontSize: mobile ? '18px' : '22px', fontStyle: 'bold italic', color: '#100b20', backgroundColor: hex(HAZARD_YELLOW), padding: { x: 12, y: 5 } })
    .setOrigin(0.5).setVisible(false).setAngle(-3)
  const insetFrame = scene.add.graphics().setVisible(false)
  verdictLayer.add([verdict, insetFrame, photoTag])
  let insetImage: PhaserType.GameObjects.Image | null = null
  let verdictTimer: PhaserType.Time.TimerEvent | null = null
  let overlayGeneration = 0
  /** Set by `dispose`: every callback that can outlive the scene's run checks it first. */
  let disposed = false
  /** This director put the photo-finish still in the texture manager (which is the game's, not the scene's). */
  let ownsInset = false

  // --- State ----------------------------------------------------------------------------------------
  let setup: ChaosSetup | null = readChaosSetup(options.chaos)
  let tracker = new DangerTracker(setup, official.map((player) => player.playerId), { burstLimit: setup?.type === 'CONSTRUCTORS' ? 2 : 4 })
  const director = new RaceDirector({ count: everyone.length, viewWidth: width, viewHeight: height, safeRight, reducedMotion })
  if (options.finish) {
    director.finishX = options.finish.x
    director.finishY = options.finish.y
  }
  let tickRate = RACE_TICK_RATE
  const moment = new DecidingMoment()
  /** Reused every frame. */
  const momentInput: DecidingInput = { open: false, settles: false, rivalAlsoSettles: false, eta: null, rivalEta: null }
  let timeScale = 1
  /** The two front racers were within a photo finish of each other just before the last crossing. */
  let photoPending = false
  let currentTick = -1
  let riverEndTick = -1
  let turbulentUntilTick = -1
  let groupOf = groupIndex(setup, tracker)
  /** Reused every frame. */
  const trackerUpdate = { snap: false, holdMs: DANGER_HOLD_MS }

  /**
   * Before the final stretch the zone is a quiet line on the board: the order half-way round says next to
   * nothing about the result, so no duck is ringed, named or called out yet.
   */
  const loud = () => tracker.armed && (tracker.emphasis || tracker.settled)

  const wantedIndex = () => (setup?.type === 'BOUNTY_HUNT' && setup.targetPlayerId ? tracker.indexOf.get(setup.targetPlayerId) ?? -1 : -1)

  /** Group tags on the ducks: a pair letter, a team colour, or Wanted's target. */
  const dressDucks = () => {
    const wanted = wantedIndex()
    marks.forEach((mark, index) => {
      if (!mark) return
      const group = groupOf[index]!
      const view = views[index]!
      if (group >= 0 && setup) {
        const team = setup.type === 'CONSTRUCTORS'
        mark.tagBg.setFillStyle(team ? TEAM_COLORS[group % 2]! : PAIR_COLORS[group % PAIR_COLORS.length]!, 1).setVisible(true)
        mark.tagLabel.setText(team ? '' : pairLetter(group)).setFontSize(13)
        mark.tag.setVisible(true)
      } else if (index === wanted) {
        mark.tagBg.setVisible(false)
        mark.tagLabel.setText('🎯').setFontSize(17)
        mark.tag.setVisible(true)
      } else {
        mark.tag.setVisible(false)
      }
      mark.tag.setX(-view.name.width / 2 - 15)
    })
  }
  dressDucks()
  // Ghosts are outside the standings: no rank on their badge.
  for (let index = official.length; index < everyone.length; index += 1) {
    views[index]?.rankBg.setFillStyle(RANK_COLORS[3].fill)
    views[index]?.rankLabel.setText('–').setColor(RANK_COLORS[3].text)
  }

  // --- HUD ------------------------------------------------------------------------------------------
  const layoutPanel = () => {
    sub.setY(header.y + header.height + 2)
    rowsTop = Math.max(panelY + (subText ? headerBlock : headerBlock - 18), sub.y + (subText ? sub.height : 0) + 6)
    if (!headerText) rowsTop = panelY + 8
    const rowsBottom = rowsTop + rows.length * rowHeight
    footer.setY(rowsBottom + 6)
    footNote.setY(footer.visible ? footer.y + footer.height + 4 : rowsBottom + 6)
    const bottom = footNote.visible ? footNote.y + footNote.height + 6 : footer.visible ? footer.y + footer.height + 6 : rowsBottom + 6
    panel.clear()
    panel.fillStyle(INK, 0.3).fillRoundedRect(panelX + 3, panelY + 5, panelWidth, bottom - panelY, 14)
    panel.fillStyle(INK, 0.9).fillRoundedRect(panelX, panelY, panelWidth, bottom - panelY, 14)
    panel.lineStyle(2, 0xffffff, 0.16).strokeRoundedRect(panelX, panelY, panelWidth, bottom - panelY, 14)
    rows.forEach((row, at) => {
      const y = rowsTop + at * rowHeight
      row.bg.setY(y + 1)
      for (const part of [row.rank, row.chip, row.chipLabel, row.name, row.tail]) part.setY(y + rowHeight / 2)
    })
    lineKey = ''
  }

  const setHudTexts = () => {
    let nextHeader = ''
    let nextSub = ''
    let nextFooter = ''
    let nextNote = ''
    if (setup && tracker.zone) {
      const wanted = wantedIndex()
      nextHeader = `🎴 ${cardRuleLine(setup, tracker.count, wanted >= 0 ? names[wanted] : undefined)}`
      if (setup.type === 'CONSTRUCTORS' && tracker.groups.length === 2 && tracker.armed) {
        nextSub = `Hạng TB · ${TEAM_NAMES[0]} ${tracker.groups[0]!.average.toFixed(1)} · ${TEAM_NAMES[1]} ${tracker.groups[1]!.average.toFixed(1)}`
      } else if (wanted >= 0 && tracker.armed) {
        const rank = tracker.rank[wanted]!
        nextSub = rank <= halfUp(tracker.count) ? `Hạng ${rank}: đang thoát → 2 vịt cuối dính` : `Hạng ${rank}: rớt top → kéo cả đám phía sau`
      }
      if (loud()) {
        const loserNames: string[] = []
        for (let at = 0; at < tracker.count; at += 1) if (tracker.isLoser(tracker.order[at]!)) loserNames.push(names[tracker.order[at]!]!)
        // Label on its own line; names never break in the middle (no-break spaces inside a name).
        const line = dangerLine({ setup, loserNames, settled: tracker.settled, losingGroups: losingGroups() })
        const cut = line.indexOf(': ')
        nextFooter = `${line.slice(0, cut)}\n${line.slice(cut + 2).split(', ').map((name) => name.replaceAll(' ', '\u00a0')).join(', ')}`
        nextNote = DANGER_ZONE_NOTE
      } else if (tracker.armed) {
        nextNote = DANGER_ZONE_QUIET
      }
    }
    let changed = false
    if (nextHeader !== headerText) { headerText = nextHeader; header.setText(nextHeader); changed = true }
    if (nextSub !== subText) { subText = nextSub; sub.setText(nextSub); changed = true }
    if (nextFooter !== footerText) {
      footerText = nextFooter
      footer.setText(nextFooter).setVisible(nextFooter !== '')
      footer.setBackgroundColor(tracker.settled ? '#dc2626' : '#991b1b')
      changed = true
    }
    if (nextNote !== noteText) {
      noteText = nextNote
      footNote.setText(nextNote).setVisible(nextNote !== '')
      changed = true
    }
    if (changed) layoutPanel()
  }

  let noteText = ''

  const losingGroups = () => {
    const losing: number[] = []
    if (!setup || setup.groups.length === 0) return losing
    for (const group of tracker.groups) {
      if (group.members.length > 0 && group.members.every((playerId) => tracker.isLoser(tracker.indexOf.get(playerId)!))) losing.push(group.index)
    }
    return losing
  }

  const drawLine = () => {
    const line = tracker.armed ? tracker.line : null
    const wanted = wantedIndex()
    const half = wanted >= 0 && tracker.armed && !tracker.settled ? halfUp(tracker.count) : -1
    const key = `${line?.after ?? -1}:${line?.side ?? ''}:${half}`
    if (key === lineKey) return
    lineKey = key
    tape.clear()
    const x = panelX + 6
    const w = panelWidth - 12
    if (half > 0 && half < tracker.count && half !== line?.after) {
      // Bounty: the Top 50% line Wanted has to stay above.
      const y = rowsTop + half * rowHeight
      for (let dash = 0; dash < w; dash += 12) tape.fillStyle(GOLD, 0.9).fillRect(x + dash, y - 1, 7, 2)
    }
    if (!line) return
    const y = rowsTop + line.after * rowHeight
    tape.fillStyle(INK, 1).fillRect(x, y - 3, w, 6)
    for (let stripe = 0; stripe < w - 8; stripe += 14) {
      tape.fillStyle(HAZARD_YELLOW, 1).fillPoints([
        { x: x + stripe + 4, y: y - 2 }, { x: x + stripe + 11, y: y - 2 }, { x: x + stripe + 7, y: y + 2 }, { x: x + stripe, y: y + 2 },
      ] as PhaserType.Math.Vector2[], true)
    }
  }

  const tailOf = (index: number) => {
    const duck = snapshots[index]
    if (!duck) return ''
    if (duck.progress >= 1) return '🏁'
    let text = ''
    for (const effect of duck.activeEffects) text += EFFECT_ICONS[effect] ?? ''
    if (duck.wildItem) text += `🎒${WILD_ICONS[duck.wildItem.itemId] ?? ''}`
    return text
  }

  const refreshRows = (tailsOnly: boolean) => {
    const wanted = wantedIndex()
    const emphasised = loud()
    for (let at = 0; at < rows.length; at += 1) {
      const row = rows[at]!
      const index = at < tracker.count ? tracker.order[at]! : -1
      if (index < 0) {
        if (row.shown !== -1) {
          row.shown = -1
          for (const part of [row.bg, row.rank, row.chip, row.chipLabel, row.name, row.tail]) part.setVisible(false)
        }
        continue
      }
      const tail = tailOf(index)
      if (tail !== row.tailText) {
        row.tailText = tail
        row.tail.setText(tail)
      }
      if (tailsOnly) continue
      const role = emphasised ? tracker.role[index]! : 0
      const state = role & ROLE_LOSER ? 2 : role & ROLE_BUBBLE ? 1 : 0
      if (row.shown !== index) {
        if (row.shown === -1) for (const part of [row.bg, row.rank, row.name, row.tail]) part.setVisible(true)
        row.shown = index
        row.rank.setText(String(at + 1))
        const group = groupOf[index]!
        const tagged = group >= 0 && setup !== null
        row.chip.setVisible(tagged)
        row.chipLabel.setVisible(tagged && setup?.type === 'DUO')
        if (tagged) {
          row.chip.setFillStyle(setup!.type === 'CONSTRUCTORS' ? TEAM_COLORS[group % 2]! : PAIR_COLORS[group % PAIR_COLORS.length]!, 1)
          row.chipLabel.setText(setup!.type === 'DUO' ? pairLetter(group) : '')
        }
        row.name.setX(panelX + (tagged ? 62 : 40)).setText(`${index === wanted ? '🎯 ' : ''}${shortName(names[index]!, tagged ? nameChars - 1 : nameChars)}`)
        row.state = -1
      }
      if (row.state !== state) {
        row.state = state
        row.bg.setFillStyle(state === 2 ? RED : AMBER, state === 2 ? 0.92 : state === 1 ? 0.2 : 0)
        row.name.setColor(state === 1 ? '#fde68a' : '#ffffff')
        row.rank.setColor(state === 1 ? '#fde68a' : '#ffffff')
      }
    }
  }

  // --- Ducks ----------------------------------------------------------------------------------------
  const refreshMarks = () => {
    const emphasised = loud()
    for (let index = 0; index < marks.length; index += 1) {
      const mark = marks[index]
      const view = views[index]
      if (!mark || !view) continue
      const role = emphasised ? tracker.role[index]! : 0
      const state = role & ROLE_LOSER ? 2 : role & ROLE_BUBBLE ? 1 : 0
      const rank = tracker.rank[index]!
      const medal = state === 2 ? DANGER_RANK : RANK_COLORS[Math.min(rank, RANK_COLORS.length) - 1] ?? RANK_COLORS[RANK_COLORS.length - 1]!
      view.rankBg.setFillStyle(medal.fill)
      view.rankLabel.setText(String(rank)).setColor(medal.text)
      // Ducks in danger are drawn over the pack so their ring and badge are never buried.
      view.root.setDepth(100 + everyone.length - rank + (state === 2 ? everyone.length : 0))
      if (mark.state === state) continue
      mark.state = state
      mark.ring.setVisible(state > 0).setTexture(state === 2 ? RING_KEY : BUBBLE_RING_KEY).setScale(1).setAlpha(state === 2 ? 1 : 0.85)
      if (state === 2) mark.pulse?.resume()
      else mark.pulse?.pause()
      view.name.setStroke(state === 2 ? '#b91c1c' : '#100b20', state === 2 ? 6 : 5).setScale(state === 2 ? 1.18 : 1)
    }
  }

  const pops = () => {
    if (!loud()) return
    const { changed, popped, changedCount } = tracker.stabilizer
    // A pair or a team changes sides together: one pop each way says it, on the first duck of each.
    const grouped = setup !== null && setup.groups.length > 0
    let droppedShown = false
    let escapedShown = false
    let shown = 0
    for (let at = 0; at < changedCount; at += 1) {
      if (!popped[at]) continue
      const view = views[changed[at]!]
      if (!view) continue
      const dropped = tracker.isLoser(changed[at]!)
      if (grouped && (dropped ? droppedShown : escapedShown)) continue
      if (dropped) droppedShown = true
      else escapedShown = true
      // The pack is tight: pops of one batch are stacked, not printed over each other.
      callout(scene, view.root.x, view.root.y - 84 - shown * 34, dropped ? 'DÍNH!' : 'THOÁT!', dropped ? 'fire' : 'green', reducedMotion, 26)
      shown += 1
    }
    if (!reducedMotion && footer.visible) {
      scene.tweens.killTweensOf(footer)
      footer.setScale(1)
      scene.tweens.add({ targets: footer, scale: 1.07, duration: 110, yoyo: true, ease: 'Quad.Out' })
    }
  }

  // --- Showdown plate -------------------------------------------------------------------------------
  const showdownNames = () => {
    if (!setup) return ''
    if (setup.type === 'CONSTRUCTORS' && tracker.groups.length === 2) {
      return `${TEAM_NAMES[0]} ${tracker.groups[0]!.average.toFixed(1)}  –  ${tracker.groups[1]!.average.toFixed(1)} ${TEAM_NAMES[1]}`
    }
    if (setup.type === 'DUO') {
      // The pair that is losing, then the pair the closest duel would drop in.
      const pairs: number[] = []
      const add = (playerId: string | undefined) => {
        const pair = playerId === undefined ? -1 : groupOf[tracker.indexOf.get(playerId) ?? -1] ?? -1
        if (pair >= 0 && !pairs.includes(pair)) pairs.push(pair)
      }
      for (let at = 0; at < tracker.count; at += 1) if (tracker.isLoser(tracker.order[at]!)) add(official[tracker.order[at]!]!.playerId)
      for (const playerId of tracker.closestDuel?.enter ?? []) add(playerId)
      return pairs.slice(0, 3).map((pair) => `${pairLetter(pair)}: ${setup!.groups[pair]!.map((playerId) => shortName(names[tracker.indexOf.get(playerId) ?? -1] ?? '?', 8)).join('+')}`).join('  ·  ')
    }
    return tracker.contenders.map((index) => shortName(names[index]!, 10)).join('  ·  ')
  }

  const drawPlate = () => {
    if (!setup) return
    const wanted = wantedIndex()
    const title = showdownTitle(setup, wanted >= 0 && tracker.contenders.includes(wanted))
    const who = showdownNames()
    const key = `${title}|${who}`
    if (key === plateKey) return
    plateKey = key
    plateTitle.setText(title)
    plateNames.setText(who).setScale(1)
    const titleWidth = plateTitle.width + 34
    const room = plateMaxWidth - titleWidth - 30
    if (plateNames.width > room) plateNames.setScale(Math.max(0.6, room / plateNames.width))
    const namesWidth = plateNames.displayWidth + 34
    const total = titleWidth + namesWidth
    const h = mobile ? 46 : 54
    plateBox.clear()
    plateBox.fillStyle(INK, 0.35).fillRoundedRect(-total + 4, -h / 2 + 6, total, h, 14)
    plateBox.fillStyle(INK, 1).fillRoundedRect(-total - 4, -h / 2 - 4, total + 8, h + 8, 16)
    plateBox.fillStyle(PLATE, 1).fillRoundedRect(-total, -h / 2, total, h, 13)
    plateBox.fillStyle(RED, 1).fillRoundedRect(-total, -h / 2, titleWidth, h, { tl: 13, bl: 13, tr: 0, br: 0 })
    plateBox.fillStyle(RED, 1).fillTriangle(-total + titleWidth, -h / 2, -total + titleWidth + 16, -h / 2, -total + titleWidth, h / 2)
    plateBox.fillStyle(0xffffff, 0.08).fillRoundedRect(-total, -h / 2, total, h / 2, { tl: 13, tr: 13, bl: 0, br: 0 })
    plateTitle.setPosition(-total + 16, 0)
    plateNames.setPosition(-total + titleWidth + 22, 0)
  }

  const setPlate = (show: boolean) => {
    if (show) drawPlate()
    if (show === plateShown) return
    plateShown = show
    scene.tweens.killTweensOf([plate, vignette])
    if (show) {
      plate.setVisible(true)
      if (reducedMotion) plate.setY(plateY)
      else plate.setY(plateY + 40)
      scene.tweens.add({ targets: plate, alpha: 1, y: plateY, duration: reducedMotion ? 150 : 260, ease: 'Back.Out' })
      scene.tweens.add({ targets: vignette, alpha: 1, duration: 500 })
    } else {
      scene.tweens.add({ targets: plate, alpha: 0, duration: 200, onComplete: () => { if (!disposed) plate.setVisible(false) } })
      scene.tweens.add({ targets: vignette, alpha: 0, duration: 600 })
    }
  }

  // --- The deciding moment --------------------------------------------------------------------------
  const clearOverlays = () => {
    overlayGeneration += 1
    verdictTimer?.remove()
    verdictTimer = null
    scene.tweens.killTweensOf([verdict, photoTag, insetFrame])
    verdict.setVisible(false)
    photoTag.setVisible(false)
    insetFrame.setVisible(false)
    if (insetImage) {
      scene.tweens.killTweensOf(insetImage)
      insetImage.destroy()
      insetImage = null
    }
    options.dimWhileVerdict?.setAlpha(1)
  }

  /** A still of the crossing, pinned to the corner: the emphasis that needs no change of pace. */
  const photoFinish = (deciderIndex: number) => {
    const generation = overlayGeneration
    const view = views[deciderIndex]
    const camera = scene.cameras.main
    const insetWidth = mobile ? 250 : 340
    const insetHeight = Math.round(insetWidth * 0.56)
    const insetX = 22
    const insetY = mobile ? 96 : 64
    photoTag.setPosition(insetX + insetWidth / 2, insetY + 4).setVisible(true).setAlpha(1).setScale(reducedMotion ? 1 : 0.4)
    if (!reducedMotion) scene.tweens.add({ targets: photoTag, scale: 1, duration: 220, ease: 'Back.Out' })
    scene.tweens.add({ targets: photoTag, alpha: 0, delay: VERDICT_MS, duration: 300, onComplete: () => { if (!disposed) photoTag.setVisible(false) } })
    if (!view) return
    // The crossing in screen pixels, as the camera shows it this frame.
    const sx = (view.root.x - camera.worldView.centerX) * camera.zoom + width / 2
    const sy = (view.root.y - camera.worldView.centerY) * camera.zoom + height / 2
    const grabWidth = Math.round(insetWidth * 1.15)
    const grabHeight = Math.round(insetHeight * 1.15)
    // Left of the HUD panel: the still shows the river, not the leaderboard.
    const grabX = Math.round(Math.max(0, Math.min(width - safeRight - grabWidth, sx - grabWidth * 0.62)))
    const grabY = Math.round(Math.max(0, Math.min(height - grabHeight, sy - grabHeight / 2)))
    try {
      scene.game.renderer.snapshotArea(grabX, grabY, grabWidth, grabHeight, (snapshot) => {
        // The renderer answers a frame or more later: by then this director may be gone (a backward seek
        // restarts the scene, which is active again with a new director that uses the same texture key).
        if (disposed || generation !== overlayGeneration || !scene.sys.isActive() || !(snapshot instanceof HTMLImageElement)) return
        if (scene.textures.exists(INSET_KEY)) scene.textures.remove(INSET_KEY)
        scene.textures.addImage(INSET_KEY, snapshot)
        ownsInset = true
        insetFrame.clear()
        insetFrame.fillStyle(INK, 0.4).fillRect(insetX + 5, insetY + 22, insetWidth + 12, insetHeight + 12)
        insetFrame.fillStyle(0xffffff, 1).fillRect(insetX - 6, insetY + 10, insetWidth + 12, insetHeight + 12)
        insetFrame.lineStyle(4, INK, 1).strokeRect(insetX - 6, insetY + 10, insetWidth + 12, insetHeight + 12)
        insetFrame.setVisible(true).setAlpha(1)
        insetImage = scene.add.image(insetX, insetY + 16, INSET_KEY).setOrigin(0, 0).setDisplaySize(insetWidth, insetHeight)
        verdictLayer.addAt(insetImage, verdictLayer.getIndex(photoTag))
        scene.tweens.add({ targets: [insetFrame, insetImage], alpha: 0, delay: VERDICT_MS, duration: 300, onComplete: () => { if (disposed) return; insetFrame.setVisible(false); insetImage?.destroy(); insetImage = null } })
      })
    } catch {
      // No still on this renderer: the tag and the verdict carry the moment.
    }
  }

  const showVerdict = (delayMs: number) => {
    if (!setup) return
    const generation = overlayGeneration
    const reveal = () => {
      if (disposed || generation !== overlayGeneration || !tracker.settled) return
      const loserNames: string[] = []
      for (let at = 0; at < tracker.count; at += 1) if (tracker.isLoser(tracker.order[at]!)) loserNames.push(names[tracker.order[at]!]!)
      verdictWho.setText(verdictNames({ setup: setup!, loserNames, settled: true, losingGroups: losingGroups() }))
      verdictNote.setText(`Lá ${setup!.type.replaceAll('_', ' ')} · ${DANGER_ZONE_NOTE}`).setY(verdictWho.y + verdictWho.height + 4)
      const w = Math.max(verdictTitle.width, verdictWho.width, verdictNote.width) + 64
      const top = -72
      const bottom = verdictNote.y + verdictNote.height + 14
      verdictBox.clear()
      verdictBox.fillStyle(INK, 0.35).fillRoundedRect(-w / 2 + 5, top + 8, w, bottom - top, 20)
      verdictBox.fillStyle(INK, 1).fillRoundedRect(-w / 2 - 5, top - 5, w + 10, bottom - top + 10, 24)
      verdictBox.fillStyle(RED, 1).fillRoundedRect(-w / 2, top, w, bottom - top, 19)
      verdictBox.fillStyle(PLATE, 1).fillRoundedRect(-w / 2 + 5, top + 5, w - 10, bottom - top - 10, 15)
      // Hazard tape along the top edge.
      verdictBox.fillStyle(INK, 1).fillRoundedRect(-w / 2 + 24, top - 13, w - 48, 16, 6)
      for (let stripe = -w / 2 + 28; stripe < w / 2 - 40; stripe += 22) {
        verdictBox.fillStyle(HAZARD_YELLOW, 1).fillPoints([
          { x: stripe + 6, y: top - 10 }, { x: stripe + 17, y: top - 10 }, { x: stripe + 11, y: top }, { x: stripe, y: top },
        ] as PhaserType.Math.Vector2[], true)
      }
      // The plate never reaches under the leaderboard or off the canvas (the small canvas, long names).
      const fit = Math.min(1, (width - safeRight - 20) / (w + 10))
      verdict.setVisible(true).setAlpha(1).setScale(reducedMotion ? fit : fit * 0.55)
      if (reducedMotion) verdict.setAlpha(0)
      scene.tweens.add({ targets: verdict, scale: fit, alpha: 1, duration: reducedMotion ? 160 : 260, ease: 'Back.Out' })
      options.dimWhileVerdict?.setAlpha(0.12)
      verdictTimer = scene.time.delayedCall(VERDICT_MS, () => {
        if (disposed) return
        scene.tweens.add({ targets: verdict, alpha: 0, scale: reducedMotion ? fit : fit * 0.85, duration: 260, onComplete: () => { if (!disposed) verdict.setVisible(false) } })
        options.dimWhileVerdict?.setAlpha(1)
      })
    }
    if (delayMs > 0) verdictTimer = scene.time.delayedCall(delayMs, reveal)
    else reveal()
  }

  const decide = () => {
    clearOverlays()
    setPlate(false)
    // The duck that just came home, and the one behind it.
    const decider = tracker.finished > 0 ? tracker.order[tracker.finished - 1]! : -1
    const rival = tracker.nextToFinish()
    // A photo finish: the two were that close coming in, or the next duck is that close to the line now.
    const behind = rival >= 0 ? etaSeconds(1 - tracker.progress[rival]!, rate[rival]! * tickRate) : null
    const photo = photoPending || (behind !== null && behind * 1000 < PHOTO_FINISH_MS)
    if (decider >= 0) director.spotlight(scene.time.now + 1100, decider, rival)
    if (photo && decider >= 0) photoFinish(decider)
    showVerdict(photo ? 650 : 120)
  }

  // --- Interface ------------------------------------------------------------------------------------
  const applyState = (snap: boolean) => {
    director.role.set(tracker.role)
    director.hasZone = tracker.zone !== null && tracker.armed
    director.settled = tracker.settled
    director.showdown = tracker.showdown
    if (tracker.orderChanged || tracker.shownChanged || tracker.emphasisChanged || snap || hudDirty) {
      hudDirty = false
      setHudTexts()
      refreshRows(false)
      drawLine()
      refreshMarks()
      lastTailRefresh = scene.time.now
    } else if (scene.time.now - lastTailRefresh >= HUD_TAIL_REFRESH_MS) {
      lastTailRefresh = scene.time.now
      refreshRows(true)
    }
    if (snap) {
      clearOverlays()
      setPlate(tracker.showdown)
      return
    }
    if (tracker.shownChanged) pops()
    if (tracker.showdownChanged || (tracker.showdown && (tracker.shownChanged || tracker.orderChanged))) setPlate(tracker.showdown)
    if (tracker.justSettled) decide()
  }

  // Dev builds only: lets a browser test wait for a showdown or the deciding crossing instead of guessing the time.
  const devGlobal = globalThis as { __raceDirector?: unknown }
  let devHook: { state: () => unknown } | null = null
  if (import.meta.env.DEV) {
    devHook = {
      state: () => ({
        tick: currentTick, armed: tracker.armed, showdown: tracker.showdown, settled: tracker.settled, river: director.riverActive, shot: director.shot,
        zoom: director.camZoom, emphasis: tracker.emphasis, leader: tracker.leader, timeScale, spot: moment.spot, photo: moment.photo,
        finishAmount: director.finishAmount, focusAmount: director.focusAmount, verdict: verdict.visible,
        losers: official.filter((_, index) => tracker.isLoser(index)).map((player) => player.name),
        indicators: indicators.filter((indicator) => indicator.root.visible).length,
      }),
    }
    devGlobal.__raceDirector = devHook
  }

  /** Marks of a river event's warning, as the tick each one runs out: a seek rebuilds the camera's marks from them. */
  const markedUntilTick = new Int32Array(everyone.length).fill(-1)

  /**
   * A seek (or a live catch-up) lands at `tick`, somewhere else in the race: nothing picked for the old
   * position may act there. The camera's shots, cooldowns and marks, the deciding moment and its slow
   * motion all go. What belongs to the destination is then written again: the marks of a warning that is
   * still running there (here), the tracker and the HUD (`applyState`), and the river state (the seek's
   * own events, which follow the snap).
   */
  const resetTransient = (tick: number) => {
    director.resetTransient()
    moment.reset()
    timeScale = 1
    photoPending = false
    for (let index = 0; index < markedUntilTick.length; index += 1) {
      const untilTick = markedUntilTick[index]!
      if (untilTick < 0) continue
      if (tick >= 0 && director.riverActive && untilTick > tick) director.mark(scene.time.now + ((untilTick - tick) / tickRate) * 1000, index)
      else markedUntilTick[index] = -1
    }
  }

  const dispose = () => {
    if (disposed) return
    disposed = true
    scene.events.off('shutdown', dispose)
    scene.events.off('destroy', dispose)
    overlayGeneration += 1
    verdictTimer?.remove()
    verdictTimer = null
    // A scene that is shutting down has stopped its own tweens and destroyed its objects already; a
    // director disposed while the scene still runs has to stop its own.
    if (scene.sys.isActive()) {
      scene.tweens.killTweensOf([verdict, photoTag, insetFrame, plate, vignette, footer])
      if (insetImage) scene.tweens.killTweensOf(insetImage)
      for (const mark of marks) mark?.pulse?.pause()
      options.dimWhileVerdict?.setAlpha(1)
    }
    insetImage?.destroy()
    insetImage = null
    if (ownsInset && scene.textures.exists(INSET_KEY)) scene.textures.remove(INSET_KEY)
    ownsInset = false
    if (devHook && devGlobal.__raceDirector === devHook) delete devGlobal.__raceDirector
  }
  scene.events.once('shutdown', dispose)
  scene.events.once('destroy', dispose)

  return {
    setChaos(chaos) {
      const next = readChaosSetup(chaos)
      if (JSON.stringify(next) === JSON.stringify(setup)) return
      setup = next
      tracker = new DangerTracker(setup, official.map((player) => player.playerId), { burstLimit: setup?.type === 'CONSTRUCTORS' ? 2 : 4 })
      groupOf = groupIndex(setup, tracker)
      for (const row of rows) row.shown = -2
      plateKey = ''
      hudDirty = true
      dressDucks()
      moment.reset()
    },

    setTickRate(rate) {
      tickRate = rate > 0 ? rate : RACE_TICK_RATE
    },

    applyDucks(ducks, snap = false, tick = -1) {
      if (disposed) return
      if (snap) resetTransient(tick)
      const elapsed = tick >= 0 && lastTick >= 0 ? tick - lastTick : 0
      for (let at = 0; at < ducks.length; at += 1) {
        const duck = ducks[at]!
        const index = allIndex.get(duck.playerId)
        if (index === undefined) continue
        snapshots[index] = duck
        // Progress per tick, smoothed: the live estimate of how far apart two ducks finish.
        if (elapsed > 0 && !snap) rate[index] = rate[index]! * 0.8 + ((duck.progress - lastProgress[index]!) / elapsed) * 0.2
        else if (snap) rate[index] = 0
        lastProgress[index] = duck.progress
        director.progress[index] = duck.progress
      }
      if (tick >= 0) {
        lastTick = tick
        currentTick = tick
        if (director.riverActive && riverEndTick >= 0 && tick > riverEndTick + tickRate) director.riverActive = false
      }
      const turbulent = tick >= 0 && tick <= turbulentUntilTick
      trackerUpdate.snap = snap
      trackerUpdate.holdMs = turbulent ? DANGER_TURBULENT_HOLD_MS : DANGER_HOLD_MS
      tracker.update(scene.time.now, ducks, trackerUpdate)
      // The moment before a crossing that would settle the result, judged from this frame alone: the order
      // as it stands, where the deciding duck and the one behind it are, and how fast they are going. No
      // source is asked what happens next.
      const first = tracker.decider
      const second = tracker.rival
      // Not while a river event is throwing ducks about (a swap, a rewind): the order there means nothing yet.
      momentInput.open = !snap && tracker.armed && !tracker.settled && !turbulent
      momentInput.settles = first >= 0
      momentInput.rivalAlsoSettles = tracker.rivalAlsoSettles
      momentInput.eta = first >= 0 ? etaSeconds(1 - tracker.progress[first]!, rate[first]! * tickRate) : null
      momentInput.rivalEta = second >= 0 ? etaSeconds(1 - tracker.progress[second]!, rate[second]! * tickRate) : null
      moment.update(scene.time.now, momentInput)
      if (moment.spot) {
        photoPending = moment.photo
        director.spotlight(scene.time.now + 300, first, second)
      }
      applyState(snap)
      if (!moment.spot) photoPending = false
    },

    handleEvent(event) {
      const type = event.type as string
      if (disposed || !type.startsWith('RIVER_EVENT_')) return
      const kind = String(event.metadata.kind ?? '')
      if (type === 'RIVER_EVENT_WARNING') {
        director.riverActive = true
        const startTick = Number(event.metadata.startTick)
        const seconds = Number(event.metadata.durationSeconds) || 4
        riverEndTick = (Number.isFinite(startTick) ? startTick : event.tick + 2.5 * tickRate) + seconds * tickRate
      } else if (type === 'RIVER_EVENT_STARTED') {
        director.riverActive = true
        const endTick = Number(event.metadata.endTick)
        riverEndTick = Number.isFinite(endTick) ? endTick : event.tick + (Number(event.metadata.durationSeconds) || 4) * tickRate
        if (TURBULENT_KINDS.has(kind)) turbulentUntilTick = riverEndTick + tickRate * 0.5
      } else if (type === 'RIVER_EVENT_ENDED') {
        director.riverActive = false
        director.clearMarks()
        markedUntilTick.fill(-1)
        riverEndTick = -1
      } else if (type === 'RIVER_EVENT_BEAT') {
        if (event.metadata.beat === 'MARK') {
          // The warning names its ducks (the Quacken's, a UFO pair, the first ticket holder): the wide shot leans their way.
          // Counted from where the race is now, not from when the beat is handled: a seek replays the
          // beats it passed after it has landed, and a warning that is over by then marks nobody.
          const seconds = Number(event.metadata.value)
          const untilTick = event.tick + (seconds > 0 && seconds < 10 ? seconds : 2.5) * tickRate
          const leftMs = ((untilTick - Math.max(currentTick, event.tick)) / tickRate) * 1000
          if (leftMs > 0) {
            for (const playerId of [event.sourcePlayerId, event.targetPlayerId]) {
              const index = playerId ? allIndex.get(playerId) : undefined
              if (index === undefined) continue
              markedUntilTick[index] = untilTick
              director.mark(scene.time.now + leftMs, index)
            }
          }
        } else {
          // A swap or a rewind moves ducks in one tick: hold the losing set a little longer after it.
          turbulentUntilTick = Math.max(turbulentUntilTick, event.tick + tickRate * 1.2)
        }
      }
    },

    pin(object) {
      hudLayer.add(object)
    },

    requestEventShot(playerId, durationMs, priority = 1) {
      const index = allIndex.get(playerId)
      if (index !== undefined) director.requestEvent(scene.time.now, index, durationMs, priority)
    },

    update(time, delta, snapCamera) {
      if (disposed) return
      for (let index = 0; index < views.length; index += 1) {
        const view = views[index]
        if (!view) continue
        director.x[index] = view.root.x
        director.y[index] = view.root.y
      }
      director.update(time, delta, snapCamera)
      // Into the slow motion at once (the estimate eases it), out of it over a few frames.
      const wantedScale = reducedMotion ? 1 : moment.scale
      timeScale = wantedScale < timeScale ? wantedScale : timeScale + (wantedScale - timeScale) * (1 - Math.exp(-delta / 120))
      if (timeScale > 0.995) timeScale = 1
      const camera = scene.cameras.main
      camera.setZoom(director.camZoom)
      // `cam` is the world point at the centre of the area left of the HUD.
      camera.setScroll(director.camX - width / 2 + safeRight / (2 * director.camZoom), director.camY - height / 2)
      const inverse = 1 / director.camZoom
      for (const container of layers) container.setScale(inverse).setPosition(width / 2 - (width / 2) * inverse, height / 2 - (height / 2) * inverse)

      // Arrows for ducks in danger that the shot leaves out.
      let used = 0
      if (loud()) {
        const left = 54
        const right = width - safeRight - 54
        const top = 70
        const bottom = height - 96
        for (let at = 0; at < tracker.count && used < INDICATORS; at += 1) {
          const index = tracker.order[at]!
          const view = views[index]
          if (!view || !tracker.isLoser(index) || tracker.progress[index]! >= 1) continue
          const sx = (view.root.x - camera.worldView.centerX) * camera.zoom + width / 2
          const sy = (view.root.y - camera.worldView.centerY) * camera.zoom + height / 2
          edgePlacement(sx, sy, left - 40, top - 40, right + 40, bottom + 40, placement)
          if (!placement.offscreen) continue
          edgePlacement(sx, sy, left, top, right, bottom, placement)
          const indicator = indicators[used]!
          used += 1
          if (indicator.duck !== index) {
            indicator.duck = index
            const faceKey = `crowd-face-${official[index]!.playerId}`
            const hasFace = scene.textures.exists(faceKey)
            indicator.face.setVisible(hasFace)
            if (hasFace) indicator.face.setTexture(faceKey).setDisplaySize(30, 30)
            indicator.initial.setVisible(!hasFace).setText([...names[index]!.trim()][0]?.toUpperCase() ?? '?')
            indicator.label.setText(shortName(names[index]!, 10))
          }
          indicator.root.setPosition(placement.x, placement.y).setVisible(true)
          indicator.arrow.setRotation(placement.angle)
          indicator.label.setY(placement.y > bottom - 30 ? -40 : 22)
        }
      }
      for (let at = used; at < INDICATORS; at += 1) {
        if (indicators[at]!.root.visible) indicators[at]!.root.setVisible(false)
      }
    },

    timeScale() {
      return timeScale
    },

    dispose,
  }
}

/** Group index per official duck (-1 without one). */
function groupIndex(setup: ChaosSetup | null, tracker: DangerTracker) {
  const groupOf = new Int16Array(tracker.ids.length).fill(-1)
  setup?.groups.forEach((group, index) => {
    for (const playerId of group) {
      const duck = tracker.indexOf.get(playerId)
      if (duck !== undefined) groupOf[duck] = index
    }
  })
  return groupOf
}
