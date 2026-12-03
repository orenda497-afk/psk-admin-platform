/* PSK public website: PSK Studio gallery sync. Injected after the approved vision-board script by integrate-studio.mjs; it changes content only.
   - Reads the list of PUBLISHED photographs from one public, read-only database function (no secrets: the anonymous key is public by design).
   - Fills the board's seven photo slots in order; any slot without a published photograph keeps its built-in image. If anything fails
     (no configuration, network error, empty list, a photograph that will not load) the page stays exactly as approved.
   - Captions are inserted as plain text. Nothing is stored in the browser and nothing about the visitor is sent. */
(function () {
  'use strict'
  var cfg = window.PSK_STUDIO || {}
  var BASE = typeof cfg.url === 'string' ? cfg.url.replace(/\/+$/, '') : ''
  var KEY = typeof cfg.anonKey === 'string' ? cfg.anonKey : ''
  if (!/^https:\/\/[a-z0-9.-]+$/.test(BASE) || !KEY) return
  var host = document.getElementById('psk-vision-board')
  var root = host && host.shadowRoot
  if (!root) return
  var slots = Array.prototype.slice.call(root.querySelectorAll('.photo'))
  if (!slots.length) return
  var FILE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|mp4|webm)$/
  function text(v, n) { return typeof v === 'string' ? v.slice(0, n) : '' }
  function apply(slot, item) {
    var url = BASE + '/storage/v1/object/public/studio-public/' + encodeURIComponent(item.file_name)
    var probe = new Image()
    probe.onload = function () {            // swap only once the new photograph has really loaded
      var img = slot.querySelector('img'), cap = slot.querySelector('span')
      var caption = text(item.caption, 300), alt = text(item.alt_text, 300) || caption
      img.src = url; img.alt = alt
      if (cap) cap.textContent = caption
      slot.setAttribute('aria-label', 'Enlarge: ' + (caption || alt || 'photograph'))
    }
    probe.src = url
  }
  // Published videos: a small strip is added under the board ONLY when at least one video is published. preload="none" means a visitor
  // downloads nothing until they press play (videos are served from storage and count against its bandwidth allowance).
  function videos(list) {
    if (!list.length || document.getElementById('psk-studio-videos')) return
    var sec = document.createElement('section'); sec.id = 'psk-studio-videos'; sec.setAttribute('aria-label', 'Videos')
    sec.style.cssText = 'max-width:1100px;margin:24px auto;padding:0 16px;display:grid;gap:16px;grid-template-columns:repeat(auto-fit,minmax(280px,1fr))'
    list.forEach(function (it) {
      var fig = document.createElement('figure'); fig.style.cssText = 'margin:0'
      var v = document.createElement('video'); v.controls = true; v.preload = 'none'; v.playsInline = true
      v.style.cssText = 'width:100%;border-radius:12px;background:#0B392F'
      v.src = BASE + '/storage/v1/object/public/studio-public/' + encodeURIComponent(it.file_name)
      v.setAttribute('aria-label', text(it.alt_text, 300) || text(it.caption, 300) || 'Video')
      fig.appendChild(v)
      var c = text(it.caption, 300)
      if (c) { var cap = document.createElement('figcaption'); cap.textContent = c; cap.style.cssText = 'font:14px/1.4 system-ui,sans-serif;margin-top:6px'; fig.appendChild(cap) }
      sec.appendChild(fig)
    })
    host.parentNode.insertBefore(sec, host.nextSibling)
  }
  var ctl = typeof AbortController === 'function' ? new AbortController() : null
  var timer = setTimeout(function () { if (ctl) ctl.abort() }, 8000)
  fetch(BASE + '/rest/v1/rpc/studio_published', {
    method: 'POST', cache: 'no-store', credentials: 'omit', signal: ctl ? ctl.signal : undefined,
    headers: { 'Content-Type': 'application/json', apikey: KEY, Authorization: 'Bearer ' + KEY }, body: '{}'
  }).then(function (r) { clearTimeout(timer); return r.ok ? r.json() : [] })
    .then(function (rows) {
      if (!Array.isArray(rows)) return
      var ok = rows.filter(function (x) { return x && typeof x.file_name === 'string' && FILE.test(x.file_name) })
      var isVideo = function (x) { return x.media_type === 'video' && /\.(mp4|webm)$/.test(x.file_name) }
      var photos = ok.filter(function (x) { return !isVideo(x) && /\.(jpg|png|webp)$/.test(x.file_name) }).slice(0, slots.length)
      photos.forEach(function (it, i) { apply(slots[i], it) })
      videos(ok.filter(isVideo).slice(0, 6))
    })
    .catch(function () { /* keep the approved built-in gallery */ })
})()
