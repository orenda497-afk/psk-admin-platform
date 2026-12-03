/* PSK public website: WhatsApp enquiry routing (standalone release; no server, no backend, no third-party service).
   Injected into the approved master by integrate-whatsapp.mjs; it changes behaviour only.
   - Every enquiry form opens a WhatsApp chat with PSK's existing number, with the customer's details already typed in.
   - The enquiry reaches PSK ONLY when the customer presses Send in WhatsApp. This script therefore never says "sent", "submitted" or "confirmed":
     it says the message is ready in WhatsApp and gives a link to open it again and a button to copy it.
   - Nothing is stored in the browser, logged, or sent anywhere except the wa.me link the customer opens. No payment is taken. */
(function () {
  'use strict'
  var NUMBER = '254741186538'
  var DISPLAY = '+254 741 186 538'
  var MAX_URL_TEXT = 1500
  var NOTE = 'Your enquiry opens in WhatsApp. PSK receives it when you press Send there.'

  function clean(v, max) { return String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').trim().slice(0, max || 400) }
  function one(v, max) { return clean(v, max).replace(/\s*\n\s*/g, ' ') }

  // rows: [[label, value, 'free'?]] -> message text, shortened (free text first) so the link stays within what WhatsApp links reliably carry
  function compose(title, rows) {
    var head = '*PSK Safaris & Car Rentals: website enquiry*\nType: ' + one(title, 80)
    var foot = '\n(Sent from the PSK website)'
    var NOTE_CUT = '\u2026 (shortened; PSK will ask for the rest)'
    function lim(s, max) { return s.length <= max ? s : s.slice(0, max).replace(/\s+\S*$/, '') + NOTE_CUT }
    var items = rows.filter(function (r) { return r[1] != null && String(r[1]).trim() !== '' }).map(function (r) { return { l: one(r[0], 60), v: r[2] ? lim(clean(r[1], 20000), 700) : lim(one(r[1], 20000), 300), free: !!r[2] } })
    function build() { return head + '\n' + items.map(function (i) { return i.l + ': ' + i.v }).join('\n') + foot }
    var t = build(), guard = 0
    while (encodeURIComponent(t).length > MAX_URL_TEXT && guard++ < 40) {
      var f = items.filter(function (i) { return i.v.length > 60 }).sort(function (a, b) { return b.v.length - a.v.length })[0]
      if (!f) break
      f.v = f.v.replace(NOTE_CUT, '').slice(0, Math.max(40, Math.floor(f.v.length * 0.7))).replace(/\s+\S*$/, '') + NOTE_CUT
      t = build()
    }
    return t
  }
  function link(text) { return 'https://wa.me/' + NUMBER + '?text=' + encodeURIComponent(text) }

  // Must be called synchronously from the customer's click/submit so browsers allow the new tab / app switch.
  function openWhatsApp(doc, url) {
    try {
      var a = doc.createElement('a')
      a.href = url; a.target = '_blank'; a.rel = 'noopener noreferrer'
      a.style.display = 'none'
      doc.body.appendChild(a); a.click(); a.remove()
    } catch (e) { /* the visible link below is the fallback */ }
  }
  function copy(doc, text, button) {
    function done(ok) { var old = button.getAttribute('data-label') || button.textContent; button.setAttribute('data-label', old); button.textContent = ok ? 'Copied' : 'Press and hold the message to copy'; setTimeout(function () { button.textContent = old }, 2500) }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(text).then(function () { done(true) }, function () { done(false) }); return }
    } catch (e) {}
    try { var t = doc.createElement('textarea'); t.value = text; t.setAttribute('readonly', ''); t.style.cssText = 'position:fixed;left:-9999px'; doc.body.appendChild(t); t.select(); var ok = doc.execCommand('copy'); t.remove(); done(ok) } catch (e) { done(false) }
  }
  // Honest result block: what happened, how to open WhatsApp again, how to copy the message, and the plain contact number.
  function actions(box, r) {
    var doc = box.ownerDocument
    box.textContent = ''
    var p = doc.createElement('p')
    p.setAttribute('data-psk-wa-note', '')
    p.textContent = 'Your message is ready in WhatsApp. Press Send there to deliver it to PSK. Until you do, PSK has not received it.'
    var a = doc.createElement('a')
    a.href = r.url; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.setAttribute('data-psk-wa-open', '')
    a.textContent = 'Open WhatsApp again →'
    a.style.cssText = 'display:inline-block;margin:4px 14px 4px 0;font-weight:700'
    var b = doc.createElement('button')
    b.type = 'button'; b.setAttribute('data-psk-wa-copy', ''); b.textContent = 'Copy message'
    b.style.cssText = 'margin:4px 0;cursor:pointer'
    b.addEventListener('click', function () { copy(doc, r.text, b) })
    var s = doc.createElement('p')
    s.style.cssText = 'font-size:13px;margin:6px 0 0'
    s.textContent = 'If WhatsApp does not open, send your message to ' + DISPLAY + '.'
    box.appendChild(p); box.appendChild(a); box.appendChild(b); box.appendChild(s)
    box.hidden = false
  }
  function route(doc, title, rows) {
    var text = compose(title, rows), url = link(text)
    openWhatsApp(doc, url)
    return { ok: true, url: url, text: text }
  }

  function statusBox(form) {
    var el = form.querySelector('[data-psk-status]')
    if (!el) {
      el = document.createElement('div')
      el.className = 'notice'; el.setAttribute('data-psk-status', ''); el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite'); el.hidden = true
      var btn = form.querySelector('button:not([type=button])')
      if (btn && btn.parentNode) btn.parentNode.insertBefore(el, btn); else form.appendChild(el)
    }
    return el
  }
  var LABELS = { destination: 'Destinations', experience: 'Experiences', accommodation: 'Accommodation', date: 'Start date', time: 'Start time', days: 'Safari days', adults: 'Adults', children: 'Children', ages: 'Children’s ages', pickup: 'Pickup point', residency: 'Residency', budget: 'Budget', flexible: 'Flexible dates', name: 'Name', email: 'Email', phone: 'Phone', wishes: 'Special wishes' }
  function rowsOf(fd, skip, free) {
    var seen = {}, rows = []
    fd.forEach(function (v, k) {
      if (skip && skip.indexOf(k) > -1) return
      if (typeof v !== 'string') return
      if (seen[k] === undefined) { seen[k] = rows.length; rows.push([LABELS[k] || k, v, free && free.indexOf(k) > -1]) }
      else if (v.trim()) rows[seen[k]][1] = (rows[seen[k]][1] ? rows[seen[k]][1] + ', ' : '') + v
    })
    return rows.map(function (r) { if (r[0] === 'Flexible dates' && r[1]) r[1] = 'Yes'; return r })
  }
  var FREE = ['Wishes', 'Requirements', 'Trip details', 'wishes', 'Special wishes', 'notes', 'requestNotes']

  var API = {
    methodEnabled: function (id) { return id === 'request' }, // online payment stays disabled in this release
    submitForm: function (form) {
      var id = form.id, title = id === 'sf' ? 'Safari enquiry' : id === 'qf' ? 'Car rental enquiry' : id === 'crossBorderForm' ? 'Cross-border travel enquiry' : 'Service enquiry'
      if (id === 'serviceForm') { var t = document.getElementById('serviceTitle'); if (t && t.textContent.trim()) title = clean(t.textContent, 80) + ' enquiry' }
      var rows = rowsOf(new FormData(form), ['psk_website'], FREE)
      if (id === 'serviceForm') {
        form.querySelectorAll('#serviceFields input').forEach(function (i) { if (i.value.trim() && !rows.some(function (r) { return r[0] === i.name })) rows.push([i.name, i.value]) })
      }
      var r = route(document, title, rows), box = statusBox(form)
      actions(box, r)
    },
    submitMoving: function (form) {
      var rows = []
      // The customer's choices, labelled exactly as the page labels them (read from the page's own fields).
      document.querySelectorAll('#moving .fields label').forEach(function (l) {
        var c = l.querySelector('select,input'); if (!c) return
        var v = c.tagName === 'SELECT' ? (c.options[c.selectedIndex] ? c.options[c.selectedIndex].text : '') : c.value
        rows.push([l.childNodes[0] ? l.childNodes[0].textContent : 'Detail', v])
      })
      var inputs = form.querySelectorAll('input:not([type=checkbox])'), area = form.querySelector('textarea')
      rows.push(['Name', inputs[0] && inputs[0].value]); rows.push(['Email', inputs[1] && inputs[1].value]); rows.push(['Phone', inputs[2] && inputs[2].value])
      rows.push(['Additional requirements', area && area.value, true])
      var r = route(document, 'Movers enquiry', rows)
      actions(document.getElementById('mqActions'), r)
      document.getElementById('mqGrid').hidden = true
      document.getElementById('mqSuccess').hidden = false
    },
    // From inside the Safari Journey Builder iframe (same origin). Returns {ok,url,text}; the frame shows its own honest dialog.
    submitSafariFrame: function (journey, contact) {
      var rows = rowsOf(new FormData(journey), [], []).concat(rowsOf(new FormData(contact), [], ['wishes']))
      return route(document, 'Safari Journey Builder enquiry', rows)
    },
    actions: actions,
    submitCheckout: function (form, ctx) {
      var f = new FormData(form), status = form.querySelector('#bwSubmitStatus')
      if (f.get('method') !== 'request') { if (status) status.textContent = 'Online payment is not available. Please choose “Send reservation request”.'; return }
      var d = ctx.details || {}, v = ctx.vehicle || []
      var rows = [['Vehicle', v[0]], ['Hire days', ctx.days], ['Pickup', d.pickup], ['Drop-off', d.drop], ['Pickup date and time', [d.start, d.st].filter(Boolean).join(' ')], ['Drop-off date and time', [d.end, d.et].filter(Boolean).join(' ')], ['Passengers', d.pass], ['Hire type', d.hire],
        ['Name', f.get('name')], ['Phone', f.get('phone')], ['Email', f.get('email')], ['Notes', f.get('notes'), true], ['Request notes', f.get('requestNotes'), true]]
      var r = route(document, 'Car rental reservation request', rows)
      if (status) {
        status.textContent = ''
        var box = document.createElement('div'); status.appendChild(box); actions(box, r)
      }
    },
    consentText: NOTE
  }
  window.PSKWA = Object.freeze(API)

  // Same honest sentence on every enquiry form that has no consent tick-box of its own.
  function decorate() {
    ;['sf', 'qf', 'crossBorderForm', 'serviceForm'].forEach(function (id) {
      var form = document.getElementById(id)
      if (!form || form.querySelector('[data-psk-consent]')) return
      if (form.querySelector('.notice') || form.querySelector('input[type=checkbox][required]')) { if (!form.querySelector('.notice')) return }
      if (form.querySelector('.notice')) return // the page's own notice (reworded by the integrator) already says it
      var p = document.createElement('div')
      p.className = 'notice'; p.setAttribute('data-psk-consent', ''); p.textContent = NOTE + ' This is an enquiry, not a booking.'
      var btn = form.querySelector('button:not([type=button])')
      if (btn && btn.parentNode) btn.parentNode.insertBefore(p, btn); else form.appendChild(p)
    })
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', decorate); else decorate()
})()
