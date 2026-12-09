/* Lyrics: Meta Pixel com aviso de cookies (LGPD).
   O pixel só carrega depois que o visitante aceita. */
(function () {
  var PIXEL_ID = '2382273985853173';
  var KEY = 'lyrics_cookies';

  function lerEscolha() {
    try { return localStorage.getItem(KEY); } catch (e) { return null; }
  }
  function guardarEscolha(v) {
    try { localStorage.setItem(KEY, v); } catch (e) {}
  }

  function carregarPixel() {
    if (window.fbq) return;
    !function (f, b, e, v, n, t, s) {
      if (f.fbq) return; n = f.fbq = function () {
        n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments);
      };
      if (!f._fbq) f._fbq = n; n.push = n; n.loaded = !0; n.version = '2.0'; n.queue = [];
      t = b.createElement(e); t.async = !0; t.src = v;
      s = b.getElementsByTagName(e)[0]; s.parentNode.insertBefore(t, s);
    }(window, document, 'script', 'https://connect.facebook.net/en_US/fbevents.js');
    window.fbq('init', PIXEL_ID);
    window.fbq('track', 'PageView');
  }

  // Clique em qualquer botão de WhatsApp = contato
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!a || !window.fbq) return;
    if (/wa\.me|api\.whatsapp\.com/.test(a.href)) window.fbq('track', 'Contact');
  });

  function mostrarAviso() {
    var box = document.createElement('div');
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', 'Aviso de cookies');
    box.style.cssText = 'position:fixed;left:16px;right:16px;bottom:16px;max-width:520px;z-index:99999;' +
      'background:#140A1E;color:#fff;border:1px solid rgba(255,255,255,.14);' +
      'border-radius:18px 18px 18px 40px;padding:18px 20px 18px 22px;' +
      'font:400 14px/1.5 "Space Grotesk",system-ui,sans-serif;box-shadow:0 18px 50px rgba(0,0,0,.45)';
    var p = document.createElement('p');
    p.style.cssText = 'margin:0 0 14px';
    p.textContent = 'Usamos cookies para medir os anúncios e melhorar o site. Você pode aceitar ou recusar.';
    var linha = document.createElement('div');
    linha.style.cssText = 'display:flex;gap:10px;flex-wrap:wrap';

    function botao(texto, principal) {
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = texto;
      b.style.cssText = 'cursor:pointer;font:600 14px "Space Grotesk",system-ui,sans-serif;' +
        'padding:11px 20px;border-radius:12px 12px 12px 22px;' +
        (principal
          ? 'border:0;background:linear-gradient(90deg,#E3B26B,#CE9650);color:#1A0F08'
          : 'border:1px solid rgba(255,255,255,.35);background:transparent;color:#fff');
      return b;
    }
    var aceitar = botao('Aceitar', true);
    var recusar = botao('Recusar', false);
    aceitar.onclick = function () { guardarEscolha('sim'); box.remove(); carregarPixel(); };
    recusar.onclick = function () { guardarEscolha('nao'); box.remove(); };
    linha.appendChild(aceitar); linha.appendChild(recusar);
    box.appendChild(p); box.appendChild(linha);
    document.body.appendChild(box);
  }

  function iniciar() {
    var escolha = lerEscolha();
    if (escolha === 'sim') carregarPixel();
    else if (!escolha) mostrarAviso();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})();
