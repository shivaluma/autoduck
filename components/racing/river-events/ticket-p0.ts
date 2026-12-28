import type PhaserType from 'phaser'
import { attach, DEPTH, isAlive, loopSprite, nameList, pill, targetMark, type DuckAnchor, type Point, type RiverShowFactory, type Scope } from './stage'

/**
 * TICKET_P0. Telegraph: a P0 ticket hangs under the banner, looking for an assignee; each MARK beat
 * rings the duck it will land on. Event: it drops on
 * its holder with a countdown ring (the SLA); each PASS beat throws it to the next duck ("REASSIGNED!");
 * BLOW bursts it into error marks and the holder sits down behind a laptop for the penalty. The banner's
 * timer shows the fuse, then the penalty.
 */

/** Above the holder's loadout icons. */
const OVERHEAD = { x: 0, y: -108 }
const RING_RADIUS = 31
const PASS_FLIGHT_MS = 300
const ASSIGN_FLIGHT_MS = 460
const PASS_CALLOUT_GAP_MS = 380

interface Ticket {
  widget: PhaserType.GameObjects.Container
  ring: PhaserType.GameObjects.Graphics
  seconds: PhaserType.GameObjects.Text
  holder: DuckAnchor
  holderId: string | null
  /** Scene time the fuse runs out. */
  endsAt: number
  fuseMs: number
  flight: { from: Point; startedAt: number; duration: number; height: number } | null
  marks: Scope
  shownSeconds: number
}

export const ticketShow: RiverShowFactory = (stage) => {
  const { scene, reducedMotion, width } = stage
  const scope = stage.scope()
  const telegraph = stage.scope()
  const fixing = stage.scope()
  const tickets: Ticket[] = []
  const fixers: DuckAnchor[] = []
  let hook: PhaserType.GameObjects.Container | null = null
  /** Stated by the ASSIGN beat (the engine's fuse); the event's whole length until then. */
  let fuseSeconds = 0
  let hookLabel: PhaserType.GameObjects.Text | null = null
  const markedNames: string[] = []
  const marked: DuckAnchor[] = []
  /** Ducks an ASSIGN beat has already given a ticket in this event: a redelivered beat adds none. */
  const assigned = new Set<DuckAnchor | string>()
  let lastPassCalloutAt = -Infinity
  const hookAt = { x: width / 2, y: stage.banner.bottom + 34 }

  const drawRing = (ticket: Ticket, left: number) => {
    const share = Math.max(0, Math.min(1, left / ticket.fuseMs))
    const urgent = left < 2000
    ticket.ring.clear()
    ticket.ring.fillStyle(0x100b20, 0.88).fillCircle(0, 0, RING_RADIUS + 5)
    ticket.ring.lineStyle(8, 0x475569, 1).strokeCircle(0, 0, RING_RADIUS)
    if (share > 0) {
      ticket.ring.lineStyle(8, urgent ? 0xef4444 : share < 0.5 ? 0xfb923c : 0xfde047, 1)
      ticket.ring.beginPath()
      ticket.ring.arc(0, 0, RING_RADIUS, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * share, false)
      ticket.ring.strokePath()
    }
    const whole = Math.ceil(left / 1000)
    if (whole !== ticket.shownSeconds) {
      ticket.shownSeconds = whole
      ticket.seconds.setText(String(Math.max(0, whole))).setBackgroundColor(urgent ? '#dc2626' : '#1b1440')
      if (urgent && !reducedMotion && left > 0) {
        ticket.widget.setScale(1.3)
        ticket.marks.tween({ targets: ticket.widget, scale: 1, duration: 220, ease: 'Back.Out' })
      }
    }
  }

  const perch = (holder: DuckAnchor): Point => ({ x: holder.root.x + OVERHEAD.x, y: holder.root.y + OVERHEAD.y })

  scope.onUpdate(() => {
    const now = scene.time.now
    for (const ticket of tickets) {
      if (!ticket.widget.active) continue
      if (isAlive(ticket.holder)) {
        const to = perch(ticket.holder)
        const flight = ticket.flight
        if (flight) {
          const t = Math.min(1, (now - flight.startedAt) / flight.duration)
          ticket.widget.setPosition(flight.from.x + (to.x - flight.from.x) * t, flight.from.y + (to.y - flight.from.y) * t - Math.sin(Math.PI * t) * flight.height)
          ticket.widget.setAngle(reducedMotion ? 0 : 360 * t)
          if (t >= 1) { ticket.flight = null; ticket.widget.setAngle(0) }
        } else {
          ticket.widget.setPosition(to.x, to.y)
        }
      }
      drawRing(ticket, ticket.endsAt - now)
    }
  })

  /** Puts the panic marker on the ticket's current holder. */
  const mark = (ticket: Ticket) => {
    ticket.marks.clear()
    ticket.marks = stage.scope()
    if (isAlive(ticket.holder)) attach(stage, ticket.marks, ticket.holder, 'river-panic', 44, -40, 52)
  }

  const dropTicket = (ticket: Ticket) => {
    ticket.marks.clear()
    if (ticket.widget.active) ticket.widget.destroy()
    const index = tickets.indexOf(ticket)
    if (index >= 0) tickets.splice(index, 1)
  }

  const assign = (holder: DuckAnchor, holderId: string | null, seconds: number) => {
    const from = hook?.active ? stage.toWorld(hookAt.x, hookAt.y) : { x: holder.root.x, y: holder.root.y - 260 }
    const ring = scene.add.graphics()
    const sprite = loopSprite(scene, 'river-ticket', 0, 0, 56, tickets.length * 5)
    const badge = scene.add.text(RING_RADIUS - 2, -RING_RADIUS + 2, '', {
      fontFamily: '"Arial Black", "Arial", sans-serif', fontSize: '17px', fontStyle: 'bold', color: '#ffffff',
      backgroundColor: '#1b1440', padding: { x: 6, y: 2 }, stroke: '#100b20', strokeThickness: 3,
    }).setOrigin(0.5)
    const widget = scope.add(scene.add.container(from.x, from.y, [ring, sprite, badge]).setDepth(DEPTH.air + 5))
    const now = scene.time.now
    const ticket: Ticket = {
      widget, ring, seconds: badge, holder, holderId, endsAt: now + seconds * 1000, fuseMs: seconds * 1000,
      flight: reducedMotion ? null : { from, startedAt: now, duration: ASSIGN_FLIGHT_MS, height: 40 },
      marks: stage.scope(), shownSeconds: -1,
    }
    tickets.push(ticket)
    mark(ticket)
    scope.later(reducedMotion ? 0 : ASSIGN_FLIGHT_MS, () => {
      if (isAlive(ticket.holder) && tickets.includes(ticket)) stage.callout(ticket.holder.root.x, ticket.holder.root.y - 150, 'DÍNH P0!', 'fire', 24)
    })
    // No BLOW for a holder that already finished: the ticket just expires.
    scope.later(seconds * 1000 + 500, () => { if (tickets.includes(ticket)) dropTicket(ticket) })
  }

  const clearTelegraph = () => {
    telegraph.clear()
    hook = null
    hookLabel = null
  }

  return {
    warn() {
      // The ticket hangs under the banner while it looks for someone to land on.
      const sprite = loopSprite(scene, 'river-ticket', 0, 0, 64)
      const label = scene.add.text(0, 38, 'ĐANG TÌM NGƯỜI NHẬN…', {
        fontFamily: '"Arial Black", "Arial", sans-serif', fontSize: '11px', fontStyle: 'bold', color: '#fee2e2',
        backgroundColor: '#7f1d1d', padding: { x: 8, y: 3 }, stroke: '#100b20', strokeThickness: 2,
      }).setOrigin(0.5)
      hookLabel = label
      hook = telegraph.add(scene.add.container(hookAt.x, hookAt.y, [sprite, label]))
      stage.screen.add(hook)
      if (reducedMotion) return
      hook.setScale(0.2)
      telegraph.tween({ targets: hook, scale: 1, duration: 300, ease: 'Back.Out' })
      telegraph.tween({ targets: hook, y: hookAt.y + 8, duration: 420, yoyo: true, repeat: -1, ease: 'Sine.InOut' })
    },

    start(seconds) {
      // The banner counts the fuse, not the fuse plus the penalty: ASSIGN states the fuse on this same tick.
      fuseSeconds = seconds
      // Whatever happens next, the telegraph ticket does not outlive this tick's ASSIGN beats.
      scope.later(60, clearTelegraph)
    },

    beat(beat, source, target, value, ids) {
      if (beat === 'MARK') {
        // The warning names who gets the ticket: a ring on that duck, its name under the hanging ticket.
        if (!source || marked.includes(source)) return
        marked.push(source)
        targetMark(stage, telegraph, source, 'SẮP DÍNH P0', undefined, marked.length * 4)
        const name = stage.name(ids.source)
        if (!name) return
        markedNames.push(name)
        const list = nameList(markedNames)
        if (hookLabel?.active) hookLabel.setText(`SẮP GIAO CHO: ${list.toUpperCase()}`)
        stage.banner.line(`Sắp giao cho: ${list}.\nChạm vào vịt khác là đẩy được ticket sang.`)
        return
      }
      if (beat === 'ASSIGN') {
        if (!source) return
        // Idempotent: one ticket per assignment, and never two on one duck. The first holder is remembered
        // too, so an ASSIGN delivered again after the ticket has moved on does not make a second ticket.
        if (assigned.has(source) || (ids.source !== null && assigned.has(ids.source))) return
        if (tickets.some((ticket) => ticket.holder === source || (ids.source !== null && ticket.holderId === ids.source))) return
        assigned.add(source)
        if (ids.source !== null) assigned.add(ids.source)
        if (value > 0) { fuseSeconds = value; stage.banner.time(value) }
        assign(source, ids.source, fuseSeconds)
        return
      }
      if (beat === 'PASS') {
        const ticket = tickets.find((candidate) => candidate.holderId === ids.source) ?? tickets.find((candidate) => candidate.holder === source)
        // A PASS delivered twice finds no ticket on its source the second time, and moves nothing.
        if (!ticket || !target) return
        const from = { x: ticket.widget.x, y: ticket.widget.y }
        const now = scene.time.now
        ticket.holder = target
        ticket.holderId = ids.target
        // The engine's clock wins over ours.
        if (value > 0) ticket.endsAt = now + value * 1000
        ticket.flight = reducedMotion ? null : { from, startedAt: now, duration: PASS_FLIGHT_MS, height: 64 }
        mark(ticket)
        if (now - lastPassCalloutAt > PASS_CALLOUT_GAP_MS) {
          lastPassCalloutAt = now
          const to = perch(target)
          stage.callout((from.x + to.x) / 2, Math.min(from.y, to.y) - 44, 'REASSIGNED!', 'gold', 20)
        }
        return
      }
      if (beat === 'BLOW') {
        const ticket = tickets.find((candidate) => candidate.holderId === ids.source) ?? tickets.find((candidate) => candidate.holder === source)
        const holder = source ?? ticket?.holder ?? null
        if (ticket) dropTicket(ticket)
        // A BLOW delivered twice sits the duck down once.
        if (!isAlive(holder) || fixers.includes(holder)) return
        stage.burst('river-error-burst', holder.root.x, holder.root.y - 30, 210)
        stage.shake(260, 0.006)
        stage.callout(holder.root.x, holder.root.y - 130, 'HẾT SLA!', 'fire', 28)
        // Sitting down to fix it.
        attach(stage, fixing, holder, 'river-fixing', 0, -112, 78)
        pill(stage, fixing, holder, 'ĐANG FIX…', false)
        fixers.push(holder)
        stage.banner.text('HẾT SLA!', 'Vịt cầm ticket ngồi lại fix, bơi chậm hẳn. Không có bug, chỉ có nạn nhân.', '#fca5a5')
        if (value > 0) stage.banner.time(value)
      }
    },

    end() {
      for (const ticket of [...tickets]) dropTicket(ticket)
      clearTelegraph()
      fixing.clear()
      for (const holder of fixers) if (isAlive(holder)) stage.callout(holder.root.x, holder.root.y - 96, 'ĐÃ FIX!', 'green', 22)
      return 0
    },
  }
}
