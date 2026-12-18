// Weergave (licht/donker/automatisch) vóór het tekenen toepassen, zodat het scherm niet even flitst
(function () {
  var t = null;
  try { t = localStorage.getItem('r1-thema'); } catch (e) { /* */ }
  if (t === 'licht' || t === 'donker') document.documentElement.setAttribute('data-thema', t);
})();
