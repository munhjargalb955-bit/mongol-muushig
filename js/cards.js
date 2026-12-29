/* Муушиг — модны дүрс (өөрийн зурсан SVG/CSS, гадны зураггүй). */
(function () {
  'use strict';
  const R = window.MuushigRules;

  // Тоон модны дүрсний байрлал (%)
  const PIPS = {
    '7': [[30, 16], [70, 16], [50, 33], [30, 50], [70, 50], [30, 84], [70, 84]],
    '8': [[30, 16], [70, 16], [50, 33], [30, 50], [70, 50], [50, 67], [30, 84], [70, 84]],
    '9': [[30, 14], [70, 14], [30, 38], [70, 38], [50, 50], [30, 62], [70, 62], [30, 86], [70, 86]],
    '10': [[30, 14], [70, 14], [50, 26], [30, 38], [70, 38], [30, 62], [70, 62], [50, 74], [30, 86], [70, 86]],
  };
  const FACE_NAME = { J: 'Боол', Q: 'Хатан', K: 'Ноён', A: 'Тамга' };

  const use = (id, cls, style) => '<svg class="' + cls + '"' + (style ? ' style="' + style + '"' : '') + '><use href="#' + id + '"/></svg>';
  const pip = (s, cls) => use('s-' + s, cls || 'pip');

  function art(r, s) {
    if (PIPS[r]) {
      return '<div class="art pips">' + PIPS[r].map(([x, y]) =>
        use('s-' + s, 'pip' + (y > 55 ? ' flip' : ''), 'left:' + x + '%;top:' + y + '%')).join('') + '</div>';
    }
    if (r === 'A') {
      return '<div class="art ace">' + use('seal', 'seal') + pip(s, 'ace-pip') + '<span class="face-name">' + FACE_NAME[r] + '</span></div>';
    }
    return '<div class="art face-art">' + use('fig-' + r, 'fig') + pip(s, 'face-pip') +
      '<span class="face-name">' + FACE_NAME[r] + '</span></div>';
  }

  /** Нүүр талын мод. opts.cls — нэмэлт класс, opts.attrs — нэмэлт аттрибут. */
  function face(id, opts) {
    opts = opts || {};
    const r = R.rankOf(id), s = R.suitOf(id);
    const color = R.isRed(id) ? 'red' : 'black';
    const index = '<b>' + R.RANK_SHORT[r] + '</b>' + pip(s, 'ipip');
    return '<div class="card face ' + color + ' r' + r + (opts.cls ? ' ' + opts.cls : '') + '" data-cid="' + id + '"' +
      ' aria-label="' + R.cardName(id) + '"' + (opts.attrs || '') + '>' +
      '<div class="idx tl">' + index + '</div><div class="idx br">' + index + '</div>' + art(r, s) + '</div>';
  }

  function back(opts) {
    opts = opts || {};
    return '<div class="card back' + (opts.cls ? ' ' + opts.cls : '') + '"' + (opts.attrs || '') + '>' +
      '<svg viewBox="0 0 70 98" preserveAspectRatio="none"><use href="#card-back"/></svg></div>';
  }

  function suitIcon(s, cls) { return pip(s, (cls || 'suit-ic') + ' ' + (s === 'H' || s === 'D' ? 'red' : 'black')); }

  window.MuushigCards = { face, back, suitIcon, FACE_NAME };
})();
