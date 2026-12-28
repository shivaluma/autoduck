import { RACE_FX_SHEETS } from '../../lib/race-fx/manifest'
import { INK, defs, dot, glow, group, line, linear, part, radial, solid, sparkle, tone } from '../cosmetics/kit'

// River event art of the 2027 edition (engine S3.18, docs/2027/06-race-mechanics.md): the crocodile, Mother
// Duck, the P0 ticket, the Quacken, the UFO and the rollback glyph, plus their six banner icons. Same
// conventions as art.ts and river-art.ts: sheets in a 256×256 viewBox, icons in 128×128, everything faces
// right (the way the ducks swim), and every animation's period equals its sheet duration.

const D = Object.fromEntries(RACE_FX_SHEETS.map((sheet) => [sheet.key, sheet.frames / sheet.fps])) as Record<string, number>

const loop = (attr: string, values: string, seconds: number, begin = 0, extra = '') =>
  `<animate attributeName="${attr}" values="${values}" dur="${seconds}s" begin="${begin}s" repeatCount="indefinite"${extra}/>`
const move = (type: 'translate' | 'rotate' | 'scale', values: string, seconds: number, begin = 0, extra = '') =>
  `<animateTransform attributeName="transform" type="${type}" values="${values}" dur="${seconds}s" begin="${begin}s" repeatCount="indefinite" additive="sum"${extra}/>`
const LINEAR = ' calcMode="linear"'
const ease = (count: number) => ` calcMode="spline" keySplines="${Array.from({ length: count }, () => '0.45 0 0.55 1').join(';')}"`

/** Browsers silently ignore a timeline whose keyTimes do not start at 0, end at 1 and match the values. */
function timed(values: string, keyTimes: string) {
  const v = values.split(';').length
  const k = keyTimes.split(';')
  if (v !== k.length || k[0] !== '0' || k.at(-1) !== '1') throw new Error(`Invalid SMIL timeline: values="${values}" keyTimes="${keyTimes}"`)
  return ` keyTimes="${keyTimes}"`
}
const shot = (attr: string, values: string, keyTimes: string, seconds: number) => loop(attr, values, seconds, 0, timed(values, keyTimes))
const shotMove = (type: 'translate' | 'rotate' | 'scale', values: string, keyTimes: string, seconds: number) => move(type, values, seconds, 0, timed(values, keyTimes))

const text = (x: number, y: number, size: number, fill: string, label: string, strokeWidth = 7, extra = '') =>
  `<text x="${x}" y="${y}" font-family="Arial Black, Arial, sans-serif" font-weight="900" font-size="${size}" fill="${fill}" stroke="${INK}" stroke-width="${strokeWidth}" stroke-linejoin="round" paint-order="stroke" text-anchor="middle"${extra}>${label}</text>`

/** Foam along a waterline: white blobs that swell and fade in turn. */
const foam = (y: number, xs: number[], seconds: number, rx = 20) => xs.map((x, i) =>
  `<ellipse cx="${x}" cy="${y + (i % 2) * 4}" rx="${rx}" ry="6" fill="#F0F9FF" opacity="0.85">${loop('rx', `${rx * 0.5};${rx * 1.2};${rx * 0.5}`, seconds, -(i * seconds) / xs.length)}${loop('opacity', '0.9;0.25;0.9', seconds, -(i * seconds) / xs.length)}</ellipse>`).join('')

const ripple = (cx: number, cy: number, rx: number, seconds: number, begin = 0, color = '#E0F2FE') =>
  `<ellipse cx="${cx}" cy="${cy}" rx="${rx * 0.4}" ry="${rx * 0.1}" fill="none" stroke="${color}" stroke-width="5">${loop('rx', `${rx * 0.4};${rx}`, seconds, begin)}${loop('ry', `${rx * 0.1};${rx * 0.22}`, seconds, begin)}${loop('opacity', '0.9;0', seconds, begin)}</ellipse>`

const triangleUp = (x: number, y: number, w: number, h: number) => `M${x} ${y} l${w / 2} ${-h} l${w / 2} ${h} Z`
const triangleDown = (x: number, y: number, w: number, h: number) => `M${x} ${y} l${w / 2} ${h} l${w / 2} ${-h} Z`

// ─── Crocodile ────────────────────────────────────────────────────────────────────────────────────

const CROC = { skin: '#4D9F3B', dark: '#2F6B2A', belly: '#D9E88F', mouth: '#7F1D1D', tooth: '#FFFDF4' }

/** The head, jaws hinged at (150,150). `jaw` is the upper jaw's animation, or `open` a fixed angle for a still icon. */
function crocHead(jaw: string, open = 0) {
  return (
    // Inside of the mouth: only visible while the jaws are open.
    tone('M150 146 L232 124 L240 162 L150 172 Z', CROC.mouth) +
    tone('M168 160 C186 150 212 150 232 158 L232 168 L168 170 Z', '#F472B6', 0.9) +
    // Lower jaw with its teeth
    [172, 190, 208, 224].map((x) => part(triangleUp(x, 160, 12, 13), CROC.tooth, { strokeWidth: 4 })).join('') +
    solid('M146 156 L236 158 C248 160 248 176 236 178 L146 182 Z', CROC.belly, { strokeWidth: 8 }) +
    // Upper jaw and skull
    `<g${open ? ` transform="rotate(${-open} 150 150)"` : ''}>${jaw}` +
      [170, 188, 206, 222].map((x) => part(triangleDown(x, 148, 12, 13), CROC.tooth, { strokeWidth: 4 })).join('') +
      solid('M138 152 C132 122 150 102 172 104 C184 104 192 112 196 124 L226 126 C232 118 246 122 246 134 C248 144 244 152 236 152 Z', CROC.skin, { strokeWidth: 8 }) +
      tone('M146 148 C142 128 154 112 172 112 C160 120 156 134 158 148 Z', CROC.dark, 0.5) +
      dot(236, 132, 3.5, INK) +
      // Eye: an angry yellow slit under a heavy brow
      dot(174, 120, 11, '#FDE047', { stroke: INK, strokeWidth: 5 }) +
      `<ellipse cx="176" cy="120" rx="3.5" ry="8" fill="${INK}"/>` +
      line('M160 106 L190 114', INK, 7) +
    `</g>`
  )
}

function crocBody(seconds: number) {
  return (
    // Tail, wagging around its root
    `<g>${move('rotate', '-9 76 166;10 76 166;-9 76 166', seconds, 0, ease(2))}` +
      solid('M80 146 C56 138 34 150 10 126 C16 162 42 182 84 182 Z', CROC.skin, { strokeWidth: 8 }) +
      part(triangleUp(40, 142, 14, 13), CROC.dark, { strokeWidth: 4 }) + part(triangleUp(58, 140, 14, 14), CROC.dark, { strokeWidth: 4 }) +
    `</g>` +
    // Back with scutes
    [84, 104, 124].map((x, i) => part(triangleUp(x, 128 - (i === 1 ? 4 : 0), 18, 16), CROC.dark, { strokeWidth: 5 })).join('') +
    solid('M66 182 C60 142 96 120 132 124 C152 126 164 138 166 154 L166 182 Z', CROC.skin, { strokeWidth: 8 }) +
    tone('M76 176 C74 152 96 134 126 134 C104 144 96 160 98 178 Z', '#86C55B', 0.6) +
    [[96, 156], [118, 148], [138, 158], [112, 168]].map(([x, y]) => dot(x!, y!, 4, CROC.dark, { opacity: 0.6 })).join('')
  )
}

// ─── Mother Duck ──────────────────────────────────────────────────────────────────────────────────

const MOM = { body: '#FFFDF4', shade: '#E7DFC8', beak: '#FF9B42', beakDark: '#C95E24', bonnet: '#F9A8D4', bonnetDark: '#DB2777' }
const HEART = 'M0 34 C-34 12 -42 -12 -30 -26 C-18 -38 -4 -32 0 -18 C4 -32 18 -38 30 -26 C42 -12 34 12 0 34 Z'
const heart = (x: number, y: number, scale: number, fill = '#FB7185') =>
  `<g transform="translate(${x} ${y}) scale(${scale})">${part(HEART, fill, { strokeWidth: 7 })}${tone('M-22 -18 C-18 -26 -8 -26 -6 -18 C-12 -20 -18 -18 -22 -12 Z', '#FFE4E6', 0.9)}</g>`

function motherDuck() {
  return (
    // Tail and body
    solid('M30 150 C14 132 12 110 22 96 C32 116 48 126 66 128 Z', MOM.body, { strokeWidth: 8 }) +
    solid('M30 160 C24 122 62 108 112 114 C124 116 134 112 140 104 C128 70 148 40 184 42 C214 44 230 68 226 94 C224 112 214 124 200 130 C220 156 208 196 166 204 C112 214 40 206 30 160 Z', MOM.body, { strokeWidth: 9 }) +
    tone('M40 166 C60 196 130 204 170 196 C196 190 206 170 204 152 C192 178 150 190 100 186 C70 184 50 176 40 166 Z', MOM.shade, 0.9) +
    // Wing holding the roll-call clipboard
    `<g transform="rotate(-10 112 150)">` +
      part('M82 118 h56 a6 6 0 0 1 6 6 v52 a6 6 0 0 1 -6 6 h-56 a6 6 0 0 1 -6 -6 v-52 a6 6 0 0 1 6 -6 Z', '#B45309', { strokeWidth: 6 }) +
      tone('M84 128 h52 v46 h-52 Z', '#FFFDF4') +
      part('M98 112 h24 v12 h-24 Z', '#94A3B8', { strokeWidth: 4 }) +
      [136, 150, 164].map((y) => line(`M90 ${y} l5 5 l8 -9`, '#16A34A', 4) + line(`M110 ${y + 1} h22`, '#94A3B8', 4)).join('') +
    `</g>` +
    solid('M58 158 C70 140 96 138 108 150 C100 174 74 180 58 158 Z', MOM.shade, { strokeWidth: 7 }) +
    // Beak, eye with lashes, blush
    solid('M220 80 C244 76 256 86 252 96 C244 106 226 104 216 98 Z', MOM.beak, { strokeWidth: 7 }) +
    line('M224 92 C234 94 244 92 250 90', MOM.beakDark, 3) +
    dot(198, 76, 8, INK) + dot(200.5, 73, 2.6, '#FFFDF4') +
    line('M188 66 l-7 -7 M196 62 l-2 -10 M205 64 l5 -8', INK, 3.5) +
    `<ellipse cx="192" cy="96" rx="9" ry="6" fill="#FF78A8" opacity="0.7"/>` +
    // Bonnet with a bow
    solid('M138 72 C132 34 176 16 210 36 C222 44 226 54 224 62 C198 46 164 50 138 72 Z', MOM.bonnet, { strokeWidth: 8 }) +
    tone('M150 58 C156 40 184 30 206 40 C184 38 164 46 150 58 Z', '#FCE7F3', 0.9) +
    line('M140 74 C150 86 150 100 142 110', MOM.bonnetDark, 6) +
    part('M136 104 C122 96 116 110 128 116 C116 122 124 134 138 122 C150 134 160 124 148 116 C160 108 150 96 136 104 Z', MOM.bonnetDark, { strokeWidth: 5 })
  )
}

// ─── P0 ticket ────────────────────────────────────────────────────────────────────────────────────

/** A support ticket stub, centred on the origin: red header, "P0", a bug sitting on the corner. */
function ticketCard() {
  return (
    // Card with punched sides
    solid('M-78 -52 H78 V-14 A12 12 0 0 0 78 10 V52 H-78 V10 A12 12 0 0 0 -78 -14 Z', '#FFF7ED', { strokeWidth: 8 }) +
    tone('M-74 -48 H74 V-18 H-74 Z', '#EF4444') +
    line('M-62 -33 h58', '#FECACA', 6) +
    line('M-74 -17 H74', INK, 4) +
    text(-24, 40, 52, '#DC2626', 'P0', 7) +
    // Bug
    `<g transform="translate(52 20) rotate(20) scale(0.78)">` +
      line('M-16 -8 l-10 -6 M-18 2 l-12 0 M-16 12 l-10 6 M16 -8 l10 -6 M18 2 l12 0 M16 12 l10 6 M-6 -20 l-6 -10 M6 -20 l6 -10', INK, 4.5) +
      `<ellipse cx="0" cy="2" rx="17" ry="21" fill="#1E293B" stroke="${INK}" stroke-width="5"/>` +
      `<path d="M0 -14 V22" stroke="#475569" stroke-width="3"/>` +
      dot(-6, -8, 3.2, '#F87171') + dot(6, -8, 3.2, '#F87171') +
    `</g>`
  )
}

// ─── Quacken ──────────────────────────────────────────────────────────────────────────────────────

const KRAKEN = { skin: '#7C3AED', dark: '#4C1D95', light: '#A78BFA', sucker: '#F9A8D4' }
const TENTACLE = 'M96 222 C92 176 70 136 92 90 C112 48 176 40 198 76 C214 104 198 132 172 130 C152 128 142 110 152 96 C158 108 172 108 178 96 C184 80 162 66 140 78 C118 92 124 134 142 164 C152 182 158 204 160 222 Z'
const tentacle = () =>
  solid(TENTACLE, KRAKEN.skin, { strokeWidth: 9 }) +
  tone('M104 214 C100 172 82 136 100 96 C114 64 150 52 178 64 C150 62 124 76 116 104 C108 136 124 176 126 214 Z', KRAKEN.light, 0.65) +
  [[138, 196, 7], [132, 170, 7], [124, 144, 6.5], [122, 118, 6], [130, 96, 5.5], [146, 84, 5]].map(([x, y, r]) => dot(x!, y!, r!, KRAKEN.sucker, { stroke: INK, strokeWidth: 3.5 })).join('')

// ─── UFO ──────────────────────────────────────────────────────────────────────────────────────────

/** The saucer, centred on (128,118). `lights` are drawn on the rim so sheets can animate them. */
function saucer(lights: string) {
  return (
    // Glass dome with something watching from inside
    solid('M84 112 C84 62 172 62 172 112 Z', '#A5F3FC', { strokeWidth: 8 }) +
    tone('M96 104 C98 78 120 70 134 72 C116 78 108 90 108 104 Z', '#ECFEFF', 0.9) +
    `<ellipse cx="118" cy="96" rx="6" ry="9" fill="${INK}"/><ellipse cx="140" cy="96" rx="6" ry="9" fill="${INK}"/>` +
    dot(120, 93, 2, '#FFFDF4') + dot(142, 93, 2, '#FFFDF4') +
    // Disc
    solid('M22 128 C22 104 234 104 234 128 C234 150 22 150 22 128 Z', '#C4B5FD', { strokeWidth: 9 }) +
    tone('M30 130 C60 146 196 146 226 130 C222 144 34 144 30 130 Z', '#7C3AED', 0.55) +
    tone('M40 120 C70 110 186 110 216 120 C186 114 70 114 40 120 Z', '#EDE9FE', 0.9) +
    lights +
    // Emitter under the hull
    solid('M96 146 C100 164 156 164 160 146 Z', '#475569', { strokeWidth: 7 }) +
    `<ellipse cx="128" cy="158" rx="20" ry="5" fill="#A7F3D0"/>`
  )
}

// ─── Sheets ───────────────────────────────────────────────────────────────────────────────────────

export const RIVER_2027_FX_ART: Record<string, () => string> = {
  // The crocodile on the hunt, half out of the water, jaws snapping. Sits right behind its prey.
  'river-croc': () => {
    const s = D['river-croc']!
    const snap = '-4 150 150;-30 150 150;-30 150 150;3 150 150;-4 150 150'
    return group('croc',
      ripple(120, 196, 116, s, 0), ripple(120, 196, 116, s, -s / 2),
      `<g>${move('translate', '0 2;4 -3;0 2', s, 0, ease(2))}` +
        crocBody(s) + crocHead(move('rotate', snap, s, 0, timed(snap, '0;0.4;0.58;0.7;1'))) +
      `</g>`,
      foam(186, [40, 82, 124, 166, 210], s, 24),
      // Spit flying off the snap
      `<g>${shot('opacity', '0;0;1;0', '0;0.62;0.72;1', s)}${dot(250, 142, 4, '#F0F9FF', { stroke: INK, strokeWidth: 2.5 })}${dot(244, 122, 3, '#F0F9FF', { stroke: INK, strokeWidth: 2.5 })}</g>`,
    )
  },

  // The crocodile before it strikes: only the eyes and nostrils above the water.
  'river-croc-lurk': () => {
    const s = D['river-croc-lurk']!
    const eye = (x: number) =>
      solid(`M${x - 24} 150 C${x - 24} 112 ${x + 24} 112 ${x + 24} 150 Z`, CROC.skin, { strokeWidth: 8 }) +
      `<g>${dot(x + 2, 134, 12, '#FDE047', { stroke: INK, strokeWidth: 5 })}<ellipse cx="${x + 6}" cy="134" rx="3.5" ry="9" fill="${INK}"/>` +
      // Blink
      `<g>${shot('opacity', '0;0;1;0;0', '0;0.8;0.86;0.94;1', s)}${dot(x + 2, 134, 14, CROC.skin)}${line(`M${x - 10} 136 h24`, INK, 5)}</g></g>` +
      line(`M${x - 14} 116 L${x + 18} 124`, INK, 7)
    return group('lurk',
      `<ellipse cx="128" cy="160" rx="118" ry="34" fill="#0B3A52" opacity="0.32"/>`,
      ripple(128, 160, 120, s, 0, '#CFF6FF'), ripple(128, 160, 120, s, -s / 2, '#CFF6FF'),
      `<g>${move('translate', '0 3;0 -3;0 3', s, 0, ease(2))}` +
        // Back ridge and snout tip breaking the surface
        part(triangleUp(18, 158, 20, 14), CROC.dark, { strokeWidth: 5 }) + part(triangleUp(42, 158, 20, 18), CROC.dark, { strokeWidth: 5 }) +
        eye(92) + eye(142) +
        solid('M200 158 C200 138 244 138 244 158 Z', CROC.skin, { strokeWidth: 8 }) + dot(214, 150, 3.5, INK) + dot(230, 150, 3.5, INK) +
      `</g>`,
      foam(160, [30, 76, 122, 168, 222], s, 22),
    )
  },

  // Panic over a duck's head: sweat flying off and a "!!".
  'river-panic': () => {
    const s = D['river-panic']!
    const drop = (angle: number, begin: number) =>
      `<g transform="rotate(${angle} 128 190)"><g>${move('translate', '0 0;0 -64', s, begin, LINEAR)}${loop('opacity', '0;1;1;0', s, begin)}` +
        part('M128 96 C142 118 146 128 128 136 C110 128 114 118 128 96 Z', '#7DD3FC', { strokeWidth: 5 }) + tone('M124 116 C122 122 124 128 128 130 C122 130 118 124 124 116 Z', '#F0F9FF') +
      `</g></g>`
    return group('panic',
      drop(-58, 0), drop(-22, -s / 3), drop(24, (-2 * s) / 3), drop(60, -s / 2),
      `<g>${move('translate', '0 0;0 -8;0 0', s / 2, 0, ease(2))}${move('rotate', '-6 128 150;6 128 150;-6 128 150', s / 2, 0, ease(2))}` +
        text(128, 178, 92, '#FDE047', '!!', 12) +
      `</g>`,
    )
  },

  // Mother Duck, bonnet on and roll-call clipboard under her wing, cruising at the head of the line.
  'river-mother': () => {
    const s = D['river-mother']!
    return group('mother',
      `<ellipse cx="124" cy="212" rx="104" ry="18" fill="#0B3A52" opacity="0.3"/>`,
      ripple(124, 210, 124, s, 0), ripple(124, 210, 124, s, -s / 2),
      `<g>${move('translate', '0 3;0 -4;0 3', s, 0, ease(2))}${move('rotate', '-2 124 200;2 124 200;-2 124 200', s, 0, ease(2))}${motherDuck()}</g>`,
      foam(210, [44, 92, 140, 190], s, 22),
    )
  },

  // A heart for every duck that follows her.
  'river-heart': () => {
    const s = D['river-heart']!
    return group('heart',
      defs(radial('heart-halo', [[0, '#FECDD3', 0.8], [1, '#FECDD3', 0]])),
      `<circle cx="128" cy="128" r="110" fill="url(#heart-halo)">${loop('opacity', '0.4;1;0.4', s)}</circle>`,
      `<g transform="translate(128 132)"><g>${move('scale', '1;1.18;1;1.1;1', s, 0, timed('1;1.18;1;1.1;1', '0;0.2;0.45;0.65;1'))}<g transform="scale(2.4)">${part(HEART, '#FB7185', { strokeWidth: 4 })}${tone('M-22 -18 C-18 -26 -8 -26 -6 -18 C-12 -20 -18 -18 -22 -12 Z', '#FFE4E6', 0.9)}</g></g></g>`,
      `<g>${loop('opacity', '0;1;0', s, -s / 3)}${sparkle(206, 56, 16, '#FFFDF4', { stroke: INK, strokeWidth: 3 })}</g>`,
    )
  },

  // The P0 ticket: it shakes, it glows, nobody wants it.
  'river-ticket': () => {
    const s = D['river-ticket']!
    return group('ticket',
      defs(radial('ticket-alarm', [[0, '#FCA5A5', 0.95], [0.6, '#EF4444', 0.45], [1, '#EF4444', 0]])),
      `<circle cx="128" cy="128" r="124" fill="url(#ticket-alarm)">${loop('opacity', '0.35;1;0.35', s / 2)}</circle>`,
      `<g transform="translate(128 128)"><g>${move('rotate', '-9;7;-6;9;-9', s, 0, ease(4))}${move('scale', '1;1.06;1;1.06;1', s, 0, ease(4))}<g transform="rotate(-6) scale(1.18)">${ticketCard()}</g></g></g>`,
      // Alarm ticks
      `<g>${loop('opacity', '1;0;1', s / 2)}${line('M36 40 l-16 -14 M22 78 l-20 -4 M220 40 l16 -14 M234 78 l20 -4', '#FDE047', 9)}</g>`,
    )
  },

  // Sitting down to fix it: a laptop, an error on the screen, keys flying.
  'river-fixing': () => {
    const s = D['river-fixing']!
    return group('fixing',
      // Screen
      solid('M52 46 H204 A10 10 0 0 1 214 56 V150 H42 V56 A10 10 0 0 1 52 46 Z', '#334155', { strokeWidth: 9 }) +
      tone('M56 60 H200 V140 H56 Z', '#0F172A') +
      `<g>${loop('opacity', '1;1;0.25;1', s, 0, timed('1;1;0.25;1', '0;0.5;0.56;1'))}` +
        line('M68 76 h44 M68 92 h76 M68 108 h30', '#4ADE80', 6) + line('M120 108 h58 M68 124 h96', '#F87171', 6) +
      `</g>` +
      `<rect x="150" y="68" width="12" height="16" fill="#E2E8F0">${loop('opacity', '1;1;0;0;1', s / 4, 0, timed('1;1;0;0;1', '0;0.45;0.5;0.95;1'))}</rect>`,
      // Base
      solid('M22 150 H234 L250 192 A8 8 0 0 1 242 202 H14 A8 8 0 0 1 6 192 Z', '#94A3B8', { strokeWidth: 9 }) +
      tone('M38 160 H218 L226 180 H30 Z', '#475569') + line('M100 192 h56', '#475569', 6),
      // Keys and sparks knocked loose
      ...[[60, 150, -44, -70, 0], [128, 150, 6, -92, -s / 3], [196, 150, 48, -66, (-2 * s) / 3]].map(([x, y, dx, dy, begin]) =>
        `<g>${move('translate', `0 0;${dx} ${dy}`, s, begin, LINEAR)}${loop('opacity', '0;1;0', s, begin)}<g>${move('rotate', `0 ${x} ${y};300 ${x} ${y}`, s, begin, LINEAR)}${part(`M${x! - 10} ${y! - 10} h20 v20 h-20 Z`, '#E2E8F0', { strokeWidth: 4 })}</g></g>`),
      `<g>${loop('opacity', '0;1;0', s / 2)}${sparkle(226, 40, 18, '#FDE047', { stroke: INK, strokeWidth: 3 })}</g>`,
      `<g>${loop('opacity', '0;1;0', s / 2, -s / 4)}${sparkle(30, 56, 14, '#FDE047', { stroke: INK, strokeWidth: 3 })}</g>`,
    )
  },

  // The SLA ran out: a burst of error marks.
  'river-error-burst': () => {
    const s = D['river-error-burst']!
    const cross = part('M-16 -16 h32 v32 h-32 Z', '#EF4444', { strokeWidth: 5 }) + line('M-8 -8 L8 8 M8 -8 L-8 8', '#FFFDF4', 6)
    const warn = part('M0 -20 L20 16 H-20 Z', '#FACC15', { strokeWidth: 5 }) + line('M0 -8 V4', INK, 5) + dot(0, 11, 2.8, INK)
    const bug = `<ellipse rx="11" ry="14" fill="#1E293B" stroke="${INK}" stroke-width="4"/>` + line('M-10 -6 l-9 -5 M-11 4 l-10 2 M10 -6 l9 -5 M11 4 l10 2', INK, 4) + dot(-4, -6, 2.5, '#F87171') + dot(4, -6, 2.5, '#F87171')
    const shards = [cross, warn, bug, cross, warn, cross, bug, warn]
    return group('errburst',
      defs(radial('errburst-core', [[0, '#FFFDF4'], [0.35, '#FDE047'], [0.7, '#EF4444'], [1, '#7F1D1D', 0]])),
      `<g transform="translate(128 128)">` +
        `<circle r="96" fill="url(#errburst-core)">${shot('r', '10;104;116', '0;0.3;1', s)}${shot('opacity', '1;0.9;0', '0;0.3;1', s)}</circle>` +
        `<circle r="20" fill="none" stroke="#FFFDF4" stroke-width="10">${shot('r', '14;122', '0;1', s)}${shot('opacity', '1;0', '0;1', s)}${shot('stroke-width', '14;2', '0;1', s)}</circle>` +
        // Jagged star
        `<g>${shotMove('scale', '0.2;1.15;1;0.9', '0;0.2;0.45;1', s)}${shot('opacity', '1;1;0', '0;0.4;1', s)}` +
          solid('M0 -74 L16 -30 L58 -50 L36 -10 L80 4 L36 20 L52 62 L12 38 L-6 80 L-20 36 L-62 52 L-40 12 L-82 -6 L-38 -22 L-54 -62 L-14 -36 Z', '#F97316', { strokeWidth: 7 }) +
          tone('M0 -44 L10 -16 L36 -28 L22 -4 L48 4 L22 14 L30 38 L8 24 L-4 48 L-12 22 L-36 30 L-24 8 L-48 -4 L-22 -12 L-32 -36 L-8 -22 Z', '#FDE047') +
        `</g>` +
        shards.map((shard, i) => {
          const angle = (i * Math.PI * 2) / shards.length + 0.3
          const reach = 96 + (i % 3) * 8
          return `<g>${shotMove('translate', `0 0;${(Math.cos(angle) * reach).toFixed(1)} ${(Math.sin(angle) * reach).toFixed(1)};${(Math.cos(angle) * reach * 1.12).toFixed(1)} ${(Math.sin(angle) * reach * 1.12 + 10).toFixed(1)}`, '0;0.55;1', s)}${shot('opacity', '0;1;1;0', '0;0.1;0.7;1', s)}<g>${shotMove('rotate', `0;${i % 2 ? 220 : -220}`, '0;1', s)}${shard}</g></g>`
        }).join('') +
      `</g>`,
    )
  },

  // A tentacle of the Quacken, risen out of the river.
  'river-tentacle': () => {
    const s = D['river-tentacle']!
    return group('tentacle',
      `<ellipse cx="128" cy="222" rx="74" ry="16" fill="#0B1026" opacity="0.4"/>`,
      ripple(128, 222, 108, s, 0), ripple(128, 222, 108, s, -s / 2),
      `<g>${move('rotate', '-7 128 222;8 128 222;-7 128 222', s, 0, ease(2))}${move('scale', '1 1;1.03 0.97;1 1', s, 0, ease(2))}${tentacle()}</g>`,
      foam(224, [80, 112, 146, 178], s, 20),
      ...[[70, 200, -18, -40, 0], [186, 204, 20, -34, -s / 2]].map(([x, y, dx, dy, begin]) =>
        `<g>${move('translate', `0 0;${dx} ${dy}`, s, begin)}${loop('opacity', '0;1;0', s, begin)}${dot(x!, y!, 6, '#F0F9FF', { stroke: INK, strokeWidth: 3 })}</g>`),
    )
  },

  // The Quacken under the pack: a huge shadow, two eyes, bubbles.
  'river-quacken-shadow': () => {
    const s = D['river-quacken-shadow']!
    const arm = (angle: number, i: number) =>
      `<g transform="rotate(${angle} 128 128)"><g>${move('rotate', `-8 128 128;8 128 128;-8 128 128`, s, -(i * s) / 7, ease(2))}` +
        `<path d="M128 128 C150 110 176 150 204 126 C220 112 236 124 244 116" fill="none" stroke="#0B1026" stroke-width="${22 - (i % 3) * 3}" stroke-linecap="round" opacity="0.62"/></g></g>`
    return group('qshadow',
      defs(radial('qshadow-body', [[0, '#0B1026', 0.85], [0.7, '#0B1026', 0.7], [1, '#0B1026', 0]]), glow('qshadow-glow', 4)),
      ...[10, 62, 118, 170, 222, 276, 328].map(arm),
      `<ellipse cx="128" cy="128" rx="82" ry="66" fill="url(#qshadow-body)">${loop('rx', '78;86;78', s, 0, ease(2))}</ellipse>`,
      `<g filter="url(#qshadow-glow)">${shot('opacity', '1;1;0.1;1;1', '0;0.7;0.76;0.84;1', s)}` +
        `<ellipse cx="104" cy="120" rx="15" ry="9" fill="#FDE047"/><ellipse cx="154" cy="120" rx="15" ry="9" fill="#FDE047"/>` +
        `<ellipse cx="106" cy="120" rx="4" ry="8" fill="#0B1026"/><ellipse cx="156" cy="120" rx="4" ry="8" fill="#0B1026"/>` +
      `</g>`,
      ...[[60, 170, 0], [200, 90, -s / 4], [150, 200, -s / 2], [84, 70, (-3 * s) / 4]].map(([x, y, begin]) =>
        `<circle cx="${x}" cy="${y}" r="4" fill="none" stroke="#BAE6FD" stroke-width="3">${loop('r', '2;10', s, begin)}${loop('opacity', '0.9;0', s, begin)}${loop('cy', `${y};${y! - 26}`, s, begin)}</circle>`),
    )
  },

  // A flying saucer, lights chasing around the rim.
  'river-ufo': () => {
    const s = D['river-ufo']!
    const colors = ['#FDE047', '#F472B6', '#67E8F9', '#A3E635', '#FDBA74']
    const lights = [44, 86, 128, 170, 212].map((x, i) => {
      const y = 131 + (i === 0 || i === 4 ? -3 : i === 2 ? 3 : 1)
      return `<circle cx="${x}" cy="${y}" r="8" fill="${colors[i]}" stroke="${INK}" stroke-width="4">${loop('fill', `${colors[i]};#FFFDF4;${colors[(i + 2) % 5]};${colors[i]}`, s, -(i * s) / 5)}</circle>`
    }).join('')
    return group('ufo',
      defs(radial('ufo-under', [[0, '#A7F3D0', 0.9], [1, '#A7F3D0', 0]])),
      `<ellipse cx="128" cy="176" rx="70" ry="22" fill="url(#ufo-under)">${loop('opacity', '0.5;1;0.5', s / 2)}</ellipse>`,
      `<g>${move('translate', '0 4;0 -6;0 4', s, 0, ease(2))}${move('rotate', '-3 128 120;3 128 120;-3 128 120', s, 0, ease(2))}${saucer(lights)}</g>`,
    )
  },

  // The tractor beam: drawn pale so the canvas can tint each pair its own colour. Rings climb the cone.
  'river-beam': () => {
    const s = D['river-beam']!
    const ring = (begin: number) =>
      `<ellipse cx="128" cy="236" rx="98" ry="14" fill="none" stroke="#FFFFFF" stroke-width="5" opacity="0.9">` +
        loop('cy', '236;20', s, begin, LINEAR) + loop('rx', '98;22', s, begin, LINEAR) + loop('ry', '14;4', s, begin, LINEAR) + loop('opacity', '0;0.95;0.7;0', s, begin) +
      `</ellipse>`
    return group('beam',
      defs(linear('beam-fill', [[0, '#FFFFFF', 0.85], [0.6, '#FFFFFF', 0.4], [1, '#FFFFFF', 0.12]])),
      `<path d="M106 6 H150 L234 250 H22 Z" fill="url(#beam-fill)">${loop('opacity', '0.75;1;0.75', s / 2)}</path>`,
      `<path d="M118 6 H138 L170 250 H86 Z" fill="#FFFFFF" opacity="0.28"/>`,
      ring(0), ring(-s / 3), ring((-2 * s) / 3),
      `<ellipse cx="128" cy="244" rx="104" ry="10" fill="#FFFFFF" opacity="0.5">${loop('opacity', '0.25;0.7;0.25', s / 2)}</ellipse>`,
    )
  },

  // The rewind glyph of the rollback: two arrows with a tape-glitch ghost.
  'river-rewind': () => {
    const s = D['river-rewind']!
    const arrows = 'M124 44 L20 128 L124 212 Z M236 44 L132 128 L236 212 Z'
    const jitter = '0 0;-10 0;6 0;0 0;0 0'
    return group('rewind',
      `<g opacity="0.75">${move('translate', '-12 0;8 0;-4 0;-12 0', s, 0, timed('-12 0;8 0;-4 0;-12 0', '0;0.3;0.6;1'))}<path d="${arrows}" fill="#22D3EE"/></g>`,
      `<g opacity="0.75">${move('translate', '12 0;-8 0;4 0;12 0', s, 0, timed('12 0;-8 0;4 0;12 0', '0;0.3;0.6;1'))}<path d="${arrows}" fill="#F472B6"/></g>`,
      `<g>${move('translate', jitter, s, 0, timed(jitter, '0;0.08;0.16;0.24;1'))}${solid(arrows, '#FFFDF4', { strokeWidth: 10 })}</g>`,
      // Tape tear sliding down
      `<rect x="0" y="0" width="256" height="14" fill="#FFFDF4" opacity="0.55">${loop('y', '30;212', s, 0, LINEAR)}${loop('opacity', '0;0.6;0.6;0', s)}</rect>`,
    )
  },
}

// ─── Banner icons (128×128) ───────────────────────────────────────────────────────────────────────

export const RIVER_2027_ICON_ART: Record<string, () => string> = {
  'river-crocodile': () => group('i-croc',
    `<g transform="translate(-92 -52) scale(0.86)"><g transform="rotate(-8 190 150)">${crocHead('', 24)}</g></g>`,
    `<path d="M6 116 q14 -10 28 0 t28 0 t28 0 t28 0" fill="none" stroke="${INK}" stroke-width="11" stroke-linecap="round"/><path d="M6 116 q14 -10 28 0 t28 0 t28 0 t28 0" fill="none" stroke="#86EFAC" stroke-width="5" stroke-linecap="round"/>`,
  ),
  'river-mother-duck': () => group('i-mother',
    `<g transform="translate(-10 4) scale(0.52)">${motherDuck()}</g>`,
    heart(26, 30, 0.42), heart(116, 20, 0.24, '#FDA4AF'),
    `<path d="M6 118 q14 -10 28 0 t28 0 t28 0 t28 0" fill="none" stroke="${INK}" stroke-width="11" stroke-linecap="round"/><path d="M6 118 q14 -10 28 0 t28 0 t28 0 t28 0" fill="none" stroke="#F9A8D4" stroke-width="5" stroke-linecap="round"/>`,
  ),
  'river-ticket-p0': () => group('i-ticket',
    `<g transform="translate(64 66) rotate(-10) scale(0.72)">${ticketCard()}</g>`,
    line('M14 22 l-8 -10 M30 12 l-2 -12 M112 20 l8 -10', '#FDE047', 7),
  ),
  'river-quacken': () => group('i-quacken',
    `<g transform="translate(162 40) scale(-0.34 0.34)">${tentacle()}</g>`,
    `<g transform="translate(-26 -6) scale(0.56)">${tentacle()}</g>`,
    `<path d="M6 116 q14 -10 28 0 t28 0 t28 0 t28 0" fill="none" stroke="${INK}" stroke-width="11" stroke-linecap="round"/><path d="M6 116 q14 -10 28 0 t28 0 t28 0 t28 0" fill="none" stroke="#C4B5FD" stroke-width="5" stroke-linecap="round"/>`,
  ),
  'river-ufo': () => group('i-ufo',
    defs(linear('i-ufo-beam', [[0, '#FEF08A', 1], [1, '#FEF08A', 0.35]])),
    `<path d="M48 64 H80 L116 130 H12 Z" fill="url(#i-ufo-beam)" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>`,
    `<g transform="translate(-14 -42) scale(0.61)">${saucer([44, 86, 128, 170, 212].map((x, i) => dot(x, 131 + (i === 2 ? 3 : i === 0 || i === 4 ? -3 : 1), 8, ['#FDE047', '#F472B6', '#67E8F9', '#A3E635', '#FDBA74'][i]!, { stroke: INK, strokeWidth: 4 })).join(''))}</g>`,
  ),
  'river-rollback': () => group('i-rollback',
    // A counter-clockwise arrow around the rewind arrows
    line('M100 32 A50 50 0 1 1 30 28', INK, 17), line('M100 32 A50 50 0 1 1 30 28', '#F87171', 9),
    solid('M80 10 L120 20 L92 50 Z', '#F87171', { strokeWidth: 6 }),
    solid('M58 48 L30 70 L58 92 Z M90 48 L62 70 L90 92 Z', '#FFFDF4', { strokeWidth: 6 }),
  ),
}
