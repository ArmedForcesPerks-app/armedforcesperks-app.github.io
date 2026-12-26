// Applies the visitor's saved look (color scheme, and Light or Dark) before the page is drawn, so
// there is never a flash of the wrong colors. A blocking script in every page's <head>.
//
// The choice is kept only in this browser (localStorage), never sent anywhere, and no cookie is
// set. assets/site.js draws the Appearance box that changes it. Keep SCHEMES in step with the looks
// in style.css and with site.js; tools/site-look/test.mjs checks that they agree.
(function () {
  // Tells the stylesheet that scripts run here (style.css keeps a page's footer out of sight while a script is still building the page).
  document.documentElement.classList.add('js');
  var SCHEMES = ['colorful', 'navy', 'bright']; // the first is the default and sets no attribute
  try {
    var saved = JSON.parse(localStorage.getItem('afp.look.v1') || 'null');
    if (!saved) return;
    var root = document.documentElement;
    if (SCHEMES.indexOf(saved.scheme) > 0) root.setAttribute('data-scheme', saved.scheme);
    if (saved.mode === 'light' || saved.mode === 'dark') root.setAttribute('data-mode', saved.mode);
  } catch (e) {
    // Storage is blocked or the saved text is damaged: the page keeps the default look.
  }
})();
