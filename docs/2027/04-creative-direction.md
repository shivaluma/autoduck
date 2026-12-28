# ĐUA DZỊT 2027 — creative direction

## The show in one line

**A one-minute incident on a river.** The ducks are colleagues, the river is production, and every week
something goes wrong for exactly the wrong people. The 2027 edition does not change the game; it changes how
much happens in the minute and how well the screen tells it.

## Three promises to the room

1. **You always know who is in trouble.** The cut line and the ducks under it are on screen from the final
   stretch on. Nobody has to ask "ai đang chót vậy?".
2. **You see it coming.** Every event is announced 2.5 s ahead, and the ones that pick victims name them:
   "ĐĨA BAY đang nhắm: An ↔ Chi". The room gets two and a half seconds to shout.
3. **Afterwards there is a story, and it is true.** The incident report names the victim, the suspect and the
   evidence from the recorded race, never from imagination.

## Tone

Office incident humour, dry and short. The river speaks like a production channel:

- "TICKET P0 đã được assign cho Kiên."
- "Reassign thành công. Giờ là việc của Thanh."
- "SLA hết hạn. Ngồi xuống fix."
- "ROLLBACK PRODUCTION. Ba giây vừa rồi coi như chưa xảy ra."
- "VỊT MẸ ĐIỂM DANH. Cả đàn vào hàng."
- "Không có ai hại. Tự bơi chậm."

Rules for copy: one line, no exclamation marks stacked, no emoji standing in for art, never a claim the
recorded race does not support, never a joke about a person rather than about what their duck did.

## The cast of the river

| Event | Character | What the room says |
|---|---|---|
| CÁ SẤU SĂN MỒI | a crocodile at the back of the pack | "Chạy đi, nó cắn con chót kìa" |
| VỊT MẸ ĐIỂM DANH | an enormous, calm mother duck | "Ủa sao dồn lại hết rồi?" |
| TICKET P0 | a red ticket with a burning SLA | "Đừng chạm vô tao!" |
| THỦY QUÁI QUẮC-KEN | tentacles from below | "CỨU TAO!" |
| ĐĨA BAY | a UFO with a beam | "ĐM sao nó bay được hay vậy?" |
| ROLLBACK PRODUCTION | the whole river rewinding | "Replay lại đoạn đó coi" (it just did) |
| LŨ QUÉT, VỰC XOÁY, GIÓ LỐC, MƯA BÁNH MÌ | the S3.17 weather | still there, half of all events |

## Pacing of the minute

| Leader's progress | Beat | Screen |
|---|---|---|
| 0–35 % | the field sorts itself, items start flying | wide shot, quiet danger line |
| 36–59 % | **mid-race event** (any of the ten): the story of the week | camera pulls back, banner, marked ducks |
| 60–73 % | aftermath: who recovers | camera returns to the pack |
| 74–90 % | **final-stretch event** (speed only): the field closes up | danger zone gets loud |
| 90–100 % | the fight at the cut line | camera on the ducks around the line, then the finish line |
| after | podium, "Biên bản sự cố", awards | one screen, copyable to Teams |

## Art direction

Unchanged in kind: the hand-drawn, thick-outlined, flat-shaded SVG style of the Race FX sheets
(`docs/race-fx.md`), baked to sprite sheets by `pnpm race:fx`. New pieces follow the same rules: one
silhouette per idea, readable at 60 % zoom on a shared screen, no gradients doing the work of a drawing.
Details and the sheet list: `07-art-direction.md`.

## Sound

Two existing cues (warning, start) plus one quiet beat cue, throttled so that a hot potato does not become a
drum roll. The race stays fully readable muted: every audio cue has a banner or a marker saying the same thing.

## What we did not do, on purpose

- No new screens to visit before the race. The host flow is the same: open, start, watch.
- No mechanic that needs a player online. Everything new happens inside the simulation.
- No event that picks its victims by anything but the seed and the running order.
