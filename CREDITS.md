# Ашигласан сан, фонт, дуу

Монгол хөзөр цувралын (Хөзөр, Муушиг, 108, 13 болон нүүр хуудас) нэгдсэн загварт гадны дараах материалыг ашигласан. Бүгдийг энэ repo дотор хадгалсан тул гадны CDN-ээс хамаарахгүй. Хувилбарыг тогтмол болгосон.

| Юу | Хувилбар | Файл | Лиценз |
|---|---|---|---|
| [Anime.js](https://animejs.com) — Julian Garnier | 3.2.2 | `vendor/anime.min.js` | MIT — `vendor/anime.LICENSE.md` |
| [canvas-confetti](https://github.com/catdad/canvas-confetti) — Kiril Vatev | 1.9.3 | `vendor/confetti.browser.js` | ISC — `vendor/confetti.LICENSE` |
| [Rubik](https://github.com/googlefonts/rubik) фонт — The Rubik Project Authors | @fontsource-variable/rubik 5.2.8 | `fonts/rubik-*.woff2` | SIL Open Font License 1.1 — `fonts/Rubik-OFL.txt` |
| [Unbounded](https://github.com/googlefonts/unbounded) фонт — The Unbounded Project Authors | @fontsource-variable/unbounded 6.0.1 | `fonts/unbounded-*.woff2` | SIL Open Font License 1.1 — `fonts/Unbounded-OFL.txt` |
| [Casino Audio](https://kenney.nl/assets/casino-audio) — Kenney (kenney.nl) | 1.1 | `sounds/*.mp3` | CC0 1.0 (нийтийн өмч) — `sounds/Kenney-License.txt` |

## Тэмдэглэл

- Сангуудыг npm-ээс (`npm pack`) татаж, өөрчлөлтгүй хуулсан.
  - `anime.min.js` sha256: `b5ce1be3c3f530f192e0f2571d1942846096d66119cbada34bfdc912c4873f35`
  - `confetti.browser.js` sha256: `e103ab02784339d56c93ca3debe2c5a299372cafc5215148d55283de046e86d1`
- Фонтоос зөвхөн кирилл (Ө, Ү орсон cyrillic-ext) болон латин хэсгийг авсан.
- Kenney-ийн OGG дууг iPhone дээр тоглох боломжтой болгохын тулд ffmpeg-ээр mp3 (моно, 80 kbps) болгож хөрвүүлсэн. Нэрийг нь өөрчилсөн:

| Энд | Эх файл |
|---|---|
| `deal-1.mp3`, `deal-2.mp3`, `deal-3.mp3` | `card-slide-1.ogg`, `card-slide-3.ogg`, `card-slide-5.ogg` |
| `place-1.mp3`, `place-2.mp3`, `place-3.mp3` | `card-place-1.ogg`, `card-place-2.ogg`, `card-place-3.ogg` |
| `take-1.mp3`, `take-2.mp3` | `card-shove-1.ogg`, `card-shove-3.ogg` |
| `flip.mp3` | `card-slide-7.ogg` |
| `fan.mp3` | `card-fan-1.ogg` |
| `shuffle.mp3` | `card-shuffle.ogg` (эхний 1.3 сек, төгсгөлд нь намсгасан) |

- Модны дүрс, хээ, товч зэрэг бусад бүх зураг өөрсдийн зурсан SVG/CSS.
