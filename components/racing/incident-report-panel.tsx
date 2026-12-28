import { useEffect, useRef, useState } from 'react'
import { Season3Avatar } from '@/components/season3-avatar'
import { UiIcon } from '@/components/game-ui'
import { cn } from '@/lib/utils'
import { ITEM_ICON_BY_ID, raceFxIconPath, uiIconPath, type RaceFxIconKey, type UiIconName } from '@/lib/race-fx/manifest'
import type { DuckAppearance } from '@/lib/cosmetics/types'
import { raceStoriesAsText, type IncidentReport, type RaceStories, type StoryAward, type StoryAwardId, type StoryExhibit } from '@/src/race/race-stories'
import { isRiverEventKind, RIVER_EVENT_COPY } from './river-event-copy'

/**
 * "Biên bản điều tra sự cố": the case file of a finished race. One paper sheet per duck that was
 * "làm dzịt" (victim, suspect, exhibit, timeline, conclusion) and the race's awards as stamps.
 * Everything shown comes from `buildRaceStories` (src/race/race-stories.ts); this component only lays it out.
 * Render it for a resolved race only: it names the losers.
 */

export interface IncidentReportPlayer {
  playerId: string
  name: string
  avatarUrl?: string | null
  appearance?: DuckAppearance | null
}

const INK = 'var(--gx-ink)'
const STAMP_RED = '#c2182b'

/** How many case files are open before "xem thêm" (cards such as CUT LINE can have four or more). */
const OPEN_REPORTS = 3

type AwardTone = 'gold' | 'rose' | 'sky' | 'mint' | 'violet' | 'orange'

const TONE: Record<AwardTone, { fill: string; edge: string; text: string }> = {
  gold: { fill: '#ffd84d', edge: '#c98a10', text: '#ffe58a' },
  rose: { fill: '#fb7185', edge: '#be123c', text: '#fda4af' },
  sky: { fill: '#38bdf8', edge: '#0369a1', text: '#7dd3fc' },
  mint: { fill: '#4ade80', edge: '#15803d', text: '#86efac' },
  violet: { fill: '#a78bfa', edge: '#6d28d9', text: '#c4b5fd' },
  orange: { fill: '#fb923c', edge: '#c2410c', text: '#fdba74' },
}

const AWARD_ART: Record<StoryAwardId, { tone: AwardTone; icon: { ui: UiIconName } | { fx: RaceFxIconKey } }> = {
  SELF_DESTRUCT: { tone: 'rose', icon: { ui: 'scar' } },
  NARROW_ESCAPE: { tone: 'mint', icon: { ui: 'flag' } },
  LED_BUT_LOST: { tone: 'gold', icon: { ui: 'crown' } },
  COMEBACK: { tone: 'sky', icon: { ui: 'trophy' } },
  TICKET_DODGER: { tone: 'orange', icon: { fx: 'river-ticket-p0' } },
  READ_THE_DOCS: { tone: 'sky', icon: { ui: 'book' } },
  INCIDENT_MAKER: { tone: 'rose', icon: { fx: 'homing-rocket' } },
  PHYSICS_VICTIM: { tone: 'violet', icon: { fx: 'banana' } },
  BENEFICIARY: { tone: 'gold', icon: { ui: 'coin' } },
  COLLISION_KING: { tone: 'orange', icon: { fx: 'shock-absorber' } },
  FIREWALL: { tone: 'mint', icon: { ui: 'shield' } },
}

function exhibitIcon(exhibit: StoryExhibit): string | null {
  const item = ITEM_ICON_BY_ID[exhibit.key]
  if (item) return raceFxIconPath(item)
  if (exhibit.key.startsWith('RIVER_')) {
    const kind = exhibit.key.slice('RIVER_'.length)
    if (isRiverEventKind(kind)) return raceFxIconPath(RIVER_EVENT_COPY[kind].iconKey)
  }
  return null
}

/** Evidence tag: the fallback art for an exhibit without its own drawing (hazards, unknown river events). */
function EvidenceTag({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden className="shrink-0">
      <path d="M9 20 20 7h19a3 3 0 0 1 3 3v28a3 3 0 0 1-3 3H12a3 3 0 0 1-3-3Z" fill="#ffd84d" stroke="#1b132b" strokeWidth="3" strokeLinejoin="round" />
      <circle cx="19" cy="17" r="3.2" fill="#f7edd3" stroke="#1b132b" strokeWidth="2.5" />
      <path d="M19 17C12 12 8 9 4 4" fill="none" stroke="#1b132b" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M17 27h18M17 33h12" stroke="#1b132b" strokeWidth="3" strokeLinecap="round" />
    </svg>
  )
}

function ExhibitArt({ exhibit, size }: { exhibit: StoryExhibit; size: number }) {
  const [failed, setFailed] = useState(false)
  const source = exhibitIcon(exhibit)
  if (!source || failed) return <EvidenceTag size={size} />
  return <img src={source} alt="" aria-hidden width={size} height={size} draggable={false} onError={() => setFailed(true)} className="shrink-0 select-none drop-shadow-[0_2px_0_rgba(27,19,43,.55)]" />
}

function FieldLabel({ children }: { children: string }) {
  return <dt className="text-[12px] font-black uppercase tracking-[0.2em] text-[#8a5a2b]">{children}</dt>
}

function CaseFile({ report, index, total, playerOf }: {
  report: IncidentReport
  index: number
  total: number
  playerOf(playerId: string): IncidentReportPlayer | undefined
}) {
  const victim = playerOf(report.playerId)
  const suspect = report.suspect ? playerOf(report.suspect.playerId) : undefined
  const fileNumber = `${String(index + 1).padStart(2, '0')}/${String(total).padStart(2, '0')}`
  return (
    <article
      data-testid="incident-case-file"
      className="relative overflow-hidden rounded-[20px] border-[3px] border-[var(--gx-ink)] text-[var(--gx-ink)] shadow-[0_6px_0_var(--gx-ink)]"
      style={{ background: 'linear-gradient(180deg,#fbf3dc 0%,#f3e5c0 100%)' }}
    >
      {/* Folder tab */}
      <div className="flex items-center justify-between gap-3 border-b-[3px] border-[var(--gx-ink)] bg-[#e9c46a] px-4 py-1.5 sm:px-5">
        <span className="font-data text-[13px] font-black uppercase tracking-[0.18em]">Hồ sơ {fileNumber}</span>
        <span className="font-data text-[13px] font-black uppercase tracking-[0.18em] text-[#6b4a12]">
          {report.finalRank !== null ? `Hạng ${report.finalRank}/${report.fieldSize}` : 'Chưa rõ hạng'}
        </span>
      </div>

      <div className="grid gap-x-6 gap-y-4 p-4 sm:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] sm:p-5">
        {/* Who, by whom, with what */}
        <dl className="relative space-y-3">
          <div
            aria-hidden
            className="font-display pointer-events-none absolute right-0 top-0 rotate-[-9deg] select-none rounded-md border-[3px] px-2 py-0.5 text-lg uppercase leading-none tracking-wider opacity-85 sm:text-xl"
            style={{ borderColor: STAMP_RED, color: STAMP_RED }}
          >
            Làm dzịt
          </div>

          <div>
            <FieldLabel>Nạn nhân</FieldLabel>
            <dd className="mt-1.5 flex items-center gap-3">
              <Season3Avatar name={report.name} avatarUrl={victim?.avatarUrl} appearance={victim?.appearance} size={64} />
              <span className="font-display min-w-0 break-words text-[32px] leading-[1.05] sm:text-4xl">{report.name}</span>
            </dd>
          </div>

          <div className="border-t-2 border-dashed border-[rgba(27,19,43,.28)] pt-3">
            <FieldLabel>Nghi phạm</FieldLabel>
            <dd className="mt-1.5 flex items-center gap-2.5">
              {report.selfInflicted ? (
                <>
                  <Season3Avatar name={report.name} avatarUrl={victim?.avatarUrl} appearance={victim?.appearance} size={40} />
                  <span className="text-xl font-black" style={{ color: STAMP_RED }}>Chính chủ</span>
                </>
              ) : report.suspect ? (
                <>
                  <Season3Avatar name={report.suspect.name} avatarUrl={suspect?.avatarUrl} appearance={suspect?.appearance} size={40} />
                  <span className="min-w-0">
                    <span className="block break-words text-xl font-black leading-tight">
                      {report.suspect.name}
                      {report.suspect.isGhost && <span className="ml-1.5 text-sm font-black text-[#8a5a2b]">(vịt ma)</span>}
                    </span>
                    <span className="block text-sm font-bold text-[#6b5a45]">
                      {report.suspect.hits} lần ra tay
                      {report.suspect.weapon && report.suspect.weapon.key !== report.exhibit?.key && ` · dùng ${report.suspect.weapon.label}`}
                      {report.accomplices.length > 0 && ` · cùng ${report.accomplices.map((entry) => entry.name).join(', ')}`}
                    </span>
                  </span>
                </>
              ) : (
                <span className="text-xl font-black text-[#8a7a62]">Không có</span>
              )}
            </dd>
          </div>

          <div className="border-t-2 border-dashed border-[rgba(27,19,43,.28)] pt-3">
            <FieldLabel>Tang vật</FieldLabel>
            <dd className="mt-1.5 flex items-center gap-2.5">
              {report.exhibit ? (
                <>
                  <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl border-[3px] border-[var(--gx-ink)] bg-[linear-gradient(180deg,#ffffff,#ffe9a8)] shadow-[0_3px_0_var(--gx-ink)]">
                    <ExhibitArt exhibit={report.exhibit} size={36} />
                  </span>
                  <span className="min-w-0 break-words text-xl font-black leading-tight">{report.exhibit.label}</span>
                </>
              ) : (
                <span className="text-xl font-black text-[#8a7a62]">Không thu giữ được</span>
              )}
            </dd>
          </div>
        </dl>

        {/* What happened */}
        <div className="min-w-0 sm:border-l-2 sm:border-dashed sm:border-[rgba(27,19,43,.28)] sm:pl-6">
          <div className="text-[12px] font-black uppercase tracking-[0.2em] text-[#8a5a2b]">Diễn biến</div>
          {report.notes.map((note) => (
            <p key={note} className="mt-2 rounded-lg border-2 border-[rgba(27,19,43,.35)] bg-[#fff8e1] px-3 py-2 text-[15px] font-bold leading-snug">{note}</p>
          ))}
          <ol className="mt-2 space-y-2">
            {report.timeline.length === 0 && (
              <li className="text-[17px] font-bold italic leading-snug text-[#6b5a45]">Không ghi nhận tác động nào từ vịt khác, vật phẩm hay dòng sông.</li>
            )}
            {report.timeline.map((line) => (
              <li key={`${line.time}-${line.text}`} className="flex items-start gap-3">
                <span
                  className={cn('font-data mt-0.5 shrink-0 rounded-md px-1.5 py-0.5 text-[15px] font-black tabular-nums leading-none text-[#fbf3dc]', line.timeMs === null && 'tracking-tighter')}
                  style={{ background: line.tone === 'bad' ? STAMP_RED : INK }}
                  title={line.timeMs === null ? 'Cả cuộc đua' : undefined}
                >
                  {line.timeMs === null ? 'cả race' : line.time}
                </span>
                <span className="min-w-0 text-[17px] font-bold leading-snug">{line.text}</span>
              </li>
            ))}
            {report.finishLine && (
              <li className="flex items-start gap-3 text-[#6b5a45]">
                <span className="mt-0.5 grid h-[21px] w-[52px] shrink-0 place-items-center rounded-md border-2 border-[rgba(27,19,43,.45)]"><UiIcon name="flag" size={16} /></span>
                <span className="min-w-0 text-[17px] font-bold leading-snug">{report.finishLine}</span>
              </li>
            )}
          </ol>
        </div>
      </div>

      {/* Verdict */}
      <div className="border-t-[3px] border-[var(--gx-ink)] bg-[#fff8e1] px-4 py-3.5 sm:px-5">
        <div className="text-[12px] font-black uppercase tracking-[0.24em]" style={{ color: STAMP_RED }}>Kết luận</div>
        <p className="font-display mt-1 text-[26px] leading-[1.15] sm:text-[32px]" data-testid="incident-conclusion">{report.conclusion}</p>
      </div>
    </article>
  )
}

/** A medal: scalloped seal in the award's colour with its icon, the same ink outline as the rest of the art. */
function Medal({ award }: { award: StoryAward }) {
  const art = AWARD_ART[award.id]
  const tone = TONE[art.tone]
  const points = Array.from({ length: 24 }, (_, step) => {
    const radius = step % 2 === 0 ? 30 : 25.5
    const angle = (step / 24) * Math.PI * 2
    return `${(32 + Math.cos(angle) * radius).toFixed(2)},${(32 + Math.sin(angle) * radius).toFixed(2)}`
  }).join(' ')
  const source = 'ui' in art.icon ? uiIconPath(art.icon.ui) : raceFxIconPath(art.icon.fx)
  return (
    <span className="relative grid h-[72px] w-[72px] shrink-0 place-items-center">
      <svg viewBox="0 0 64 64" aria-hidden className="absolute inset-0 h-full w-full drop-shadow-[0_4px_0_var(--gx-ink)]">
        <polygon points={points} fill={tone.fill} stroke="#1b132b" strokeWidth="3" strokeLinejoin="round" />
        <circle cx="32" cy="32" r="20.5" fill="#fff7d6" stroke="#1b132b" strokeWidth="3" />
        <circle cx="32" cy="32" r="16.5" fill="none" stroke={tone.edge} strokeWidth="1.5" strokeDasharray="2 4" opacity="0.7" />
      </svg>
      <img src={source} alt="" aria-hidden width={34} height={34} draggable={false} className="relative select-none" />
    </span>
  )
}

function AwardStamp({ award, player }: { award: StoryAward; player: IncidentReportPlayer | undefined }) {
  const tone = TONE[AWARD_ART[award.id].tone]
  return (
    <li data-testid="incident-award" className="flex gap-3 rounded-[18px] border-[3px] border-dashed bg-[rgba(10,6,24,.38)] p-3" style={{ borderColor: tone.edge }}>
      <Medal award={award} />
      <div className="min-w-0">
        <div className="font-display text-[22px] leading-[1.05]" style={{ color: tone.text, textShadow: '0 2px 0 var(--gx-ink)' }}>{award.title}</div>
        <div className="mt-1.5 flex items-center gap-2">
          <Season3Avatar name={award.name} avatarUrl={player?.avatarUrl} appearance={player?.appearance} size={30} />
          <span className="min-w-0 break-words text-lg font-black leading-tight">{award.name}</span>
        </div>
        <p className="mt-1.5 text-[15px] font-bold leading-snug text-white/85">{award.detail}</p>
        <p className="mt-0.5 text-[15px] font-bold italic leading-snug text-white/55">{award.quip}</p>
      </div>
    </li>
  )
}

function CopyButton({ stories }: { stories: RaceStories }) {
  const [state, setState] = useState<'idle' | 'done' | 'failed'>('idle')
  const timer = useRef(0)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  if (typeof navigator === 'undefined' || !navigator.clipboard) return null
  const copy = () => {
    void navigator.clipboard.writeText(raceStoriesAsText(stories)).then(() => 'done' as const, () => 'failed' as const).then((result) => {
      setState(result)
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => setState('idle'), 2200)
    })
  }
  return (
    <button type="button" onClick={copy} className="gx-btn" data-variant="ghost" data-size="sm" data-testid="incident-copy" aria-live="polite">
      <UiIcon name="news" size={20} />
      {state === 'done' ? 'Đã chép' : state === 'failed' ? 'Không chép được' : 'Chép dạng chữ'}
    </button>
  )
}

export function IncidentReportPanel({ raceId, stories, players }: {
  raceId: number | string
  /** null while the recorded track is still loading: the report is drawn once, with everything it will say. */
  stories: RaceStories | null
  players: IncidentReportPlayer[]
}) {
  const [showAll, setShowAll] = useState(false)
  const playerOf = (playerId: string) => players.find((player) => player.playerId === playerId)

  const header = (
    <header className="relative flex flex-wrap items-end justify-between gap-3 px-4 pt-5 sm:px-6">
      <div className="min-w-0">
        <div className="gx-kicker text-[#fda4af]">Phòng điều tra dòng sông</div>
        <h2 className="gx-title mt-1 text-[30px] sm:text-[40px]">BIÊN BẢN ĐIỀU TRA SỰ CỐ <span className="text-[var(--gx-gold)]">#{raceId}</span></h2>
      </div>
      {stories && <CopyButton stories={stories} />}
    </header>
  )

  if (!stories) {
    return (
      <section className="gx-panel overflow-hidden" data-tone="dark" data-testid="incident-report" aria-busy>
        {header}
        <p className="relative px-4 pb-6 pt-3 text-base font-bold text-white/60 sm:px-6">Đang đối chiếu bản ghi đường đua…</p>
      </section>
    )
  }

  const shown = showAll ? stories.reports : stories.reports.slice(0, OPEN_REPORTS)
  const hidden = stories.reports.length - shown.length

  return (
    <section className="gx-panel overflow-hidden" data-tone="dark" data-testid="incident-report">
      {header}
      <p className="relative px-4 pt-1.5 text-sm font-bold text-white/55 sm:px-6">
        Lập từ nhật ký sự kiện{stories.hasTrack ? ' và bản ghi đường đua' : ''} của cuộc đua. Mỗi dòng là một việc đã xảy ra.
      </p>

      <div className="relative space-y-5 p-4 sm:p-6">
        {stories.reports.length === 0 && (
          <p className="rounded-[18px] border-[3px] border-[var(--gx-ink)] bg-[#fbf3dc] px-4 py-4 text-lg font-black text-[var(--gx-ink)] shadow-[0_5px_0_var(--gx-ink)]">
            {stories.losersKnown ? 'Không có vịt nào bị làm dzịt trong cuộc đua này. Hồ sơ đóng.' : 'Chưa có danh sách vịt bị làm dzịt. Hồ sơ để ngỏ.'}
          </p>
        )}

        {shown.map((report, index) => (
          <CaseFile key={report.playerId} report={report} index={index} total={stories.reports.length} playerOf={playerOf} />
        ))}

        {hidden > 0 && (
          <button type="button" onClick={() => setShowAll(true)} className="gx-btn w-full" data-variant="ghost" data-size="md">
            Mở thêm {hidden} hồ sơ
          </button>
        )}

        {stories.shieldSaved.length > 0 && (
          <p className="flex flex-wrap items-center gap-2 text-base font-bold text-white/80">
            <UiIcon name="shield" size={26} />
            <span>Thoát án nhờ Khiên:</span>
            {stories.shieldSaved.map((entry) => <span key={entry.playerId} className="gx-chip pl-2.5 text-[#7dd3fc]">{entry.name}</span>)}
          </p>
        )}

        {stories.awards.length > 0 && (
          <div>
            <div className="flex items-center gap-3">
              <h3 className="gx-title text-[26px] text-[var(--gx-gold)] sm:text-3xl">KHEN THƯỞNG SAU SỰ CỐ</h3>
              <span className="h-[3px] flex-1 rounded-full bg-white/10" />
            </div>
            <ul className="mt-3 grid gap-3 sm:grid-cols-2">
              {stories.awards.map((award) => <AwardStamp key={award.id} award={award} player={playerOf(award.playerId)} />)}
            </ul>
          </div>
        )}
      </div>
    </section>
  )
}
