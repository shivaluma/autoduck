import type { RaceFxIconKey } from '@/lib/race-fx/manifest'
import type { RaceEvent } from '@/src/engine/protocol'

/**
 * Names and copy of the river events, shared by the race canvas and the timeline: the four of engine
 * S3.17 and the six of the 2027 edition (S3.18, docs/2027/06-race-mechanics.md).
 */
export type RiverEventKind =
  | 'FLASH_FLOOD' | 'WHIRLPOOL' | 'GUST' | 'BREAD_RAIN'
  | 'CROCODILE' | 'MOTHER_DUCK' | 'TICKET_P0' | 'QUACKEN' | 'UFO' | 'ROLLBACK'

export interface RiverEventCopy {
  /** Emoji for the feed and the timeline (the canvas banner uses `iconKey`). */
  icon: string
  iconKey: RaceFxIconKey
  name: string
  /** Banner line while the event is announced: it states the rule, so a first-time viewer knows who is affected. */
  warning: string
  /** Banner line while the event runs. */
  active: string
  tint: number
  accent: string
  /** Banner titles, when "<name> SẮP ĐẾN!" / "<name>!" would read badly. */
  warningTitle?: string
  activeTitle?: string
  /** Feed lines, when the default "<name> sắp đến!" / "<name>! <active>" would read badly. */
  feedWarning?: string
  feedStarted?: string
  /** Feed line when the event ends (most events end without one). */
  feedEnded?: string
}

export const RIVER_EVENT_COPY: Record<RiverEventKind, RiverEventCopy> = {
  FLASH_FLOOD: { icon: '🌊', iconKey: 'river-flood', name: 'LŨ QUÉT', warning: 'Lũ sắp đổ về: vịt càng tụt xa càng được cuốn lên!', active: 'Càng tụt xa, càng trôi nhanh!', tint: 0x38bdf8, accent: '#7dd3fc' },
  WHIRLPOOL: { icon: '🌀', iconKey: 'river-whirlpool', name: 'VỰC XOÁY', warning: 'Top 3 sắp bị hút ngược lại!', active: 'Top 3 đang bị vực xoáy giữ chân!', tint: 0xa78bfa, accent: '#c4b5fd' },
  GUST: { icon: '🌬️', iconKey: 'river-gust', name: 'GIÓ LỐC', warning: 'Mỗi vịt một luồng gió: hên xui!', active: 'Gió đẩy vịt này, cản vịt kia!', tint: 0xe2e8f0, accent: '#f1f5f9' },
  BREAD_RAIN: { icon: '🍞', iconKey: 'river-bread', name: 'MƯA BÁNH MÌ', warning: 'Nửa sau đoàn đua sắp được tiếp sức!', active: 'Nửa sau đoàn đua lao vào ăn!', tint: 0xfbbf24, accent: '#fde68a' },
  CROCODILE: {
    icon: '🐊', iconKey: 'river-crocodile', name: 'CÁ SẤU SĂN MỒI', warningTitle: 'CÁ SẤU SẮP SĂN MỒI!',
    warning: 'Cá sấu đuổi vịt đang bét bảng: ai chót thì hoảng loạn bơi nhanh nhất, áp chót nhanh nhì.',
    active: 'Vịt bét bảng chạy thục mạng. Bét đổi thì mồi đổi.',
    feedEnded: '🐊 Cá sấu lặn mất. Không ai bị ăn, chỉ có người bét bảng.',
    tint: 0x16a34a, accent: '#86efac',
  },
  MOTHER_DUCK: {
    icon: '🦆', iconKey: 'river-mother-duck', name: 'VỊT MẸ ĐIỂM DANH', warningTitle: 'VỊT MẸ SẮP ĐIỂM DANH!',
    warning: 'Cả đàn sắp phải xếp hàng đôi theo Vịt Mẹ: ai trước vẫn trước, nhưng khoảng cách dồn lại còn một nửa.',
    active: 'Xếp hàng đôi, dồn sát lại. Vịt Mẹ đi là bung nước rút.',
    feedEnded: '🦆 Vịt Mẹ đi rồi. Cả đàn đang sát nhau: bung nước rút!',
    tint: 0xf9a8d4, accent: '#fbcfe8',
  },
  TICKET_P0: {
    icon: '🎫', iconKey: 'river-ticket-p0', name: 'TICKET P0', warningTitle: 'SẮP CÓ TICKET P0!',
    warning: 'Sắp có vịt nhận ticket P0. Chạm vào vịt khác là đẩy được ticket sang.',
    active: 'Chạm vịt khác để đẩy ticket. Hết SLA còn cầm thì ngồi lại fix.',
    tint: 0xef4444, accent: '#fca5a5',
  },
  QUACKEN: {
    icon: '🐙', iconKey: 'river-quacken', name: 'THỦY QUÁI QUẮC-KEN', warningTitle: 'QUẮC-KEN SẮP TRỒI LÊN!', activeTitle: 'QUẮC-KEN!',
    warning: 'Xúc tu sắp tóm khoảng một phần ba đàn: hoặc quăng lên trước, hoặc đập dúi xuống.',
    active: 'Bị tóm thì hên xui: quăng lên trước hoặc đập dúi xuống.',
    tint: 0x312e81, accent: '#c4b5fd',
  },
  UFO: {
    icon: '🛸', iconKey: 'river-ufo', name: 'ĐĨA BAY',
    warning: 'Đĩa bay sắp bốc một con vịt và con cách nó vài hạng, thả xuống đổi chỗ cho nhau.',
    active: 'Hai vịt chung màu tia sáng sẽ đổi chỗ cho nhau.',
    tint: 0x134e4a, accent: '#a7f3d0',
  },
  ROLLBACK: {
    icon: '⏪', iconKey: 'river-rollback', name: 'ROLLBACK PRODUCTION', warningTitle: 'SỰ CỐ PRODUCTION!', activeTitle: 'ĐANG ROLLBACK…',
    warning: 'Sắp rollback: cả đàn bị tua ngược về vị trí vài giây trước. Item đã dùng không hoàn lại.',
    active: 'Cả sông đang tua ngược. Item đã dùng không được hoàn lại.',
    feedWarning: '🚨 SỰ CỐ PRODUCTION — chuẩn bị rollback!',
    feedStarted: '🚨 SỰ CỐ PRODUCTION — ĐANG ROLLBACK… Cả sông tua ngược.',
    feedEnded: '⏪ Đã rollback. Vẫn chết.',
    tint: 0x64748b, accent: '#f87171',
  },
}

/** Own keys only: `'constructor' in RIVER_EVENT_COPY` is true, and a stream may carry any string. */
const KNOWN_KINDS = new Set<string>(Object.keys(RIVER_EVENT_COPY))

export function isRiverEventKind(value: unknown): value is RiverEventKind {
  return typeof value === 'string' && KNOWN_KINDS.has(value)
}

/** `RIVER_EVENT_BEAT` joined the protocol in S3.18; compared as a string so older generated types still compile. */
export const isRiverBeat = (raceEvent: RaceEvent) => (raceEvent.type as string) === 'RIVER_EVENT_BEAT'

/** Display names of an event's source and target ducks, when the caller knows them. */
export interface RiverFeedNames { source?: string | null; target?: string | null }

/** Race time (ms) of the last crocodile and ticket line per race: both can fire many times a second. */
const lastChatter = new Map<string, { chase: number; pass: number; hunting: boolean; prey: string | null }>()
const CHASE_LINE_GAP_MS = 1200
const PASS_LINE_GAP_MS = 900

function chatter(raceEvent: RaceEvent) {
  let state = lastChatter.get(raceEvent.raceId)
  if (!state) {
    // One race is on screen at a time: forget the others.
    lastChatter.clear()
    state = { chase: -Infinity, pass: -Infinity, hunting: false, prey: null }
    lastChatter.set(raceEvent.raceId, state)
  }
  return state
}

function quiet(raceEvent: RaceEvent, key: 'chase' | 'pass', gapMs: number) {
  const now = raceEvent.timestampWithinRaceMs
  const state = chatter(raceEvent)
  // A replay that seeks back starts over.
  if (now < state[key]) state[key] = -Infinity
  if (now - state[key] < gapMs) return true
  state[key] = now
  return false
}

function beatLine(raceEvent: RaceEvent, kind: RiverEventKind, names: RiverFeedNames): string | null {
  const beat = raceEvent.metadata.beat
  const value = Number(raceEvent.metadata.value)
  const source = names.source || null
  const target = names.target || null
  // MARK: the warning names who the event will hit. The Quacken names several ducks on one tick, so the
  // banner lists them and the feed stays quiet.
  if (beat === 'MARK') {
    if (kind === 'UFO') return source && target ? `🛸 Đĩa bay đang nhắm: ${source} ↔ ${target}.` : null
    if (kind === 'TICKET_P0') return source ? `🎫 Ticket P0 sắp rơi vào ${source}.` : null
    return null
  }
  if (kind === 'UFO' && beat === 'SWAP') {
    return source && target ? `🛸 ${source} và ${target} vừa bị đổi chỗ cho nhau!` : '🛸 Một cặp vịt vừa bị đổi chỗ cho nhau!'
  }
  if (kind === 'TICKET_P0') {
    if (beat === 'ASSIGN') {
      const sla = Number.isFinite(value) && value > 0 ? ` SLA ${Math.round(value)} giây.` : ''
      return source ? `🎫 Ticket P0 được giao cho ${source}.${sla}` : `🎫 Ticket P0 đã có người nhận.${sla}`
    }
    if (beat === 'PASS') {
      if (quiet(raceEvent, 'pass', PASS_LINE_GAP_MS)) return null
      return source && target ? `🎫 ${source} đẩy ticket P0 sang ${target}!` : '🎫 Ticket P0 vừa được reassign!'
    }
    if (beat === 'BLOW') return source ? `💥 Hết SLA! ${source} ngồi lại fix bug.` : '💥 Hết SLA! Vịt cầm ticket ngồi lại fix bug.'
    return null
  }
  if (kind === 'CROCODILE' && beat === 'CHASE') {
    // The first one names the prey; after that at most one line each time last place changes hands,
    // and never a burst of them.
    const state = chatter(raceEvent)
    const first = !state.hunting
    state.hunting = true
    const prey = raceEvent.sourcePlayerId ?? null
    if (first) {
      state.chase = raceEvent.timestampWithinRaceMs
      state.prey = prey
      return source ? `🐊 Cá sấu nhắm vào ${source}: đang bét bảng!` : null
    }
    // Two ducks trading last place back and forth: the duck the feed named last is not news.
    if (prey !== null && prey === state.prey) return null
    if (quiet(raceEvent, 'chase', CHASE_LINE_GAP_MS)) return null
    state.prey = prey
    return source ? `🐊 Cá sấu đổi mồi: ${source} vừa xuống bét bảng!` : '🐊 Cá sấu đổi mồi: bét bảng vừa đổi chủ!'
  }
  // QUACKEN FLING/SLAM (several ducks on one tick) and ROLLBACK REWIND are told by the event's own line.
  return null
}

/**
 * The one-line feed message of a river event, or null for other events and for beats that would only
 * spam the feed. Pass the ducks' display names for lines that name them.
 */
export function riverEventFeedLine(raceEvent: RaceEvent, names: RiverFeedNames = {}): string | null {
  const kind = raceEvent.metadata?.kind
  if (!isRiverEventKind(kind)) return null
  const copy = RIVER_EVENT_COPY[kind]
  if (raceEvent.type === 'RIVER_EVENT_WARNING') return copy.feedWarning ?? `⚠️ ${copy.icon} ${copy.name} sắp đến!`
  if (raceEvent.type === 'RIVER_EVENT_STARTED') {
    if (kind === 'CROCODILE') chatter(raceEvent).hunting = false
    return copy.feedStarted ?? `${copy.icon} ${copy.name}! ${copy.active}`
  }
  if (raceEvent.type === 'RIVER_EVENT_ENDED') return copy.feedEnded ?? null
  if (isRiverBeat(raceEvent)) return beatLine(raceEvent, kind, names)
  return null
}
