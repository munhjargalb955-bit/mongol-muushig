/* Муушиг — модны дүрс (өөрийн зурсан SVG/CSS, гадны зураггүй). */
(function () {
  'use strict';
  const R = window.MuushigRules;

  const FACE_NAME = { J: 'Боол', Q: 'Хатан', K: 'Ноён', A: 'Тамга' };

  const use = (id, cls) => '<svg class="' + cls + '" aria-hidden="true"><use href="#' + id + '"/></svg>';
  const pip = (s, cls) => use('s-' + s, cls || 'pip');

  // Цувралын нэгдсэн загвар: зүүн дээд буланд том тоо, баруун доор том дүрс
  function art(r, s) {
    if (r === 'J' || r === 'Q' || r === 'K') return '<div class="art face-art">' + use('fig-' + r, 'fig') + '</div>';
    if (r === 'A') return '<div class="art ace">' + use('seal', 'seal') + pip(s, 'ace-pip') + '</div>';
    return '<div class="art num">' + pip(s, 'big-pip') + '</div>';
  }

  /** Нүүр талын мод. opts.cls — нэмэлт класс, opts.attrs — нэмэлт аттрибут. */
  function face(id, opts) {
    opts = opts || {};
    const r = R.rankOf(id), s = R.suitOf(id);
    const color = R.isRed(id) ? 'red' : 'black';
    return '<div class="card face ' + color + ' r' + r + ' s' + s + (opts.cls ? ' ' + opts.cls : '') + '" data-cid="' + id + '"' +
      ' aria-label="' + R.cardName(id) + '"' + (opts.attrs || '') + '>' +
      '<div class="idx"><b>' + R.RANK_SHORT[r] + '</b>' + pip(s, 'ipip') + '</div>' + art(r, s) +
      '<div class="corner">' + use('hee-corner', 'hc') + '</div></div>';
  }

  function back(opts) {
    opts = opts || {};
    return '<div class="card back' + (opts.cls ? ' ' + opts.cls : '') + '"' + (opts.attrs || '') + '>' +
      '<svg viewBox="0 0 70 98" preserveAspectRatio="none"><use href="#card-back"/></svg></div>';
  }

  function suitIcon(s, cls) { return pip(s, (cls || 'suit-ic') + ' ' + (s === 'H' || s === 'D' ? 'red' : 'black')); }

  window.MuushigCards = { face, back, suitIcon, FACE_NAME };
})();
