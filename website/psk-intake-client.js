/* PSK public website: secure enquiry submission. Injected into the approved master by integrate.mjs; it changes behaviour only.
   - Every form posts JSON to ONE server endpoint (configured below); nothing is emailed from the visitor's own mail program.
   - Each submission carries an idempotency key that is reused on retry, so a double click or a retry never creates two enquiries.
   - A hidden honeypot, a fill-time stamp and (when configured) a server-verified bot challenge accompany every submission.
   - Success is announced ONLY after the server confirms and returns a reference; any failure leaves the form filled in and says so.
   - No personal data is stored in the browser, written to the console or put in a URL. */
(function () {
  'use strict'
  var cfg = window.PSK_INTAKE || {}
  var ENDPOINT = typeof cfg.endpoint === 'string' ? cfg.endpoint : ''
  var CONSENT_VERSION = cfg.consentVersion || 'web-v1'
  var CAPTCHA = cfg.captcha && cfg.captcha.provider === 'turnstile' && cfg.captcha.siteKey ? cfg.captcha : null
  var PAY = cfg.payments || {}
  var CONSENT_TEXT = 'By sending this enquiry you agree that PSK Safaris & Car Rentals may contact you about it.'
  var CONTACT_HELP = 'Please try again, or contact us on WhatsApp +254 741 186 538.'
  var pageStart = Date.now()
  var sending = new WeakSet()

  function newKey() {
    var a = new Uint8Array(16)
    crypto.getRandomValues(a)
    return Array.prototype.map.call(a, function (b) { return ('0' + b.toString(16)).slice(-2) }).join('')
  }
  function clean(v, max) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max || 500) }
  function text(v, max) { return String(v == null ? '' : v).replace(/\r\n?/g, '\n').trim().slice(0, max || 4000) }

  // ---- bot challenge (Cloudflare Turnstile, loaded only when configured) ----
  var tsLoading = null
  function loadTurnstile() {
    if (window.turnstile) return Promise.resolve()
    if (tsLoading) return tsLoading
    tsLoading = new Promise(function (resolve, reject) {
      var s = document.createElement('script')
      s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
      s.async = true
      s.onload = function () { resolve() }
      s.onerror = function () { tsLoading = null; reject(new Error('challenge_unavailable')) }
      document.head.appendChild(s)
    })
    return tsLoading
  }
  function challengeToken(host) {
    if (!CAPTCHA) return Promise.resolve(null)
    return loadTurnstile().then(function () {
      return new Promise(function (resolve, reject) {
        var box = document.createElement('div')
        host.appendChild(box)
        var id
        function done(fn, v) { try { window.turnstile.remove(id) } catch (e) {} box.remove(); fn(v) }
        id = window.turnstile.render(box, {
          sitekey: CAPTCHA.siteKey, execution: 'execute', appearance: 'interaction-only',
          callback: function (t) { done(resolve, t) },
          'error-callback': function () { done(reject, new Error('challenge_failed')) },
          'timeout-callback': function () { done(reject, new Error('challenge_failed')) }
        })
        window.turnstile.execute(id)
      })
    })
  }

  // ---- status line (reuses the page's own .notice style; no new CSS) ----
  function statusEl(form) {
    var el = form.querySelector('[data-psk-status]')
    if (!el) {
      el = document.createElement('div')
      el.className = 'notice'
      el.setAttribute('data-psk-status', '')
      el.setAttribute('role', 'status')
      el.setAttribute('aria-live', 'polite')
      el.hidden = true
      var btn = form.querySelector('button:not([type=button])')
      if (btn && btn.parentNode) btn.parentNode.insertBefore(el, btn); else form.appendChild(el)
    }
    return el
  }
  function say(form, msg, bad) {
    var el = statusEl(form)
    el.textContent = msg
    el.hidden = !msg
    el.setAttribute('role', bad ? 'alert' : 'status')
  }
  function friendly(r) {
    if (r.network) return 'We could not reach the server. ' + CONTACT_HELP
    if (r.status === 429) return 'Too many requests from this connection. Please wait a while, or contact us on WhatsApp +254 741 186 538.'
    if (r.status === 422) return r.data && r.data.error === 'consent_required' ? 'Please confirm that PSK may contact you about this enquiry.' : 'Please check your details and try again.'
    if (r.status === 400) return 'We could not send this enquiry. ' + CONTACT_HELP
    return 'Sending is temporarily unavailable. ' + CONTACT_HELP
  }

  // ---- transport ----
  function post(body) {
    if (!ENDPOINT) return Promise.resolve({ ok: false, status: 0, network: true })
    return fetch(ENDPOINT, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' })
      .then(function (res) { return res.json().catch(function () { return null }).then(function (data) { return { ok: res.status === 200 && !!data && data.ok === true && typeof data.reference === 'string', status: res.status, data: data } }) })
      .catch(function () { return { ok: false, status: 0, network: true } })
  }
  function honeypot(form) {
    var h = form.querySelector('input[data-psk-hp]')
    if (!h) {
      h = document.createElement('input')
      h.type = 'text'; h.name = 'psk_website'; h.tabIndex = -1; h.autocomplete = 'off'
      h.setAttribute('aria-hidden', 'true'); h.setAttribute('data-psk-hp', '')
      h.style.cssText = 'position:absolute;left:-10000px;width:1px;height:1px;opacity:0;pointer-events:none'
      form.appendChild(h)
    }
    return h
  }
  // The single entry point. `build` returns {kind,name,email,phone,message,payload,whatsapp,consent}; returns a promise of {ok,reference,message}.
  function send(host, build, challengeHost) {
    if (sending.has(host)) return Promise.resolve({ ok: false, message: 'Your enquiry is already being sent.' })
    var b
    try { b = build() } catch (e) { return Promise.resolve({ ok: false, message: 'Please check your details and try again.' }) }
    if (!b.consent) return Promise.resolve({ ok: false, message: 'Please confirm that PSK may contact you about this enquiry.' })
    if (!host.__pskKey) host.__pskKey = newKey()
    sending.add(host)
    return challengeToken(challengeHost || host).then(function (token) {
      return post({
        key: host.__pskKey, kind: b.kind, name: clean(b.name, 120), email: b.email || undefined, phone: b.phone || undefined,
        message: b.message ? text(b.message) : undefined, payload: b.payload || {}, consent: true, whatsapp: b.whatsapp === true,
        consentVersion: CONSENT_VERSION, hp: honeypot(host.tagName === 'FORM' ? host : host.querySelector('form') || host).value,
        startedAt: pageStart, captchaToken: token || undefined
      })
    }, function () { return { ok: false, status: 400 } }).then(function (r) {
      sending.delete(host)
      if (r.ok) { host.__pskKey = null; return { ok: true, reference: r.data.reference } }
      return { ok: false, message: friendly(r) }
    }, function () { sending.delete(host); return { ok: false, message: friendly({ network: true }) } })
  }
  function contactOf(raw) {
    var v = clean(raw, 254)
    return v.indexOf('@') > -1 ? { email: v } : { phone: v }
  }
  function put(obj, key, v, max) { var s = clean(v, max); if (s) obj[key] = s }
  function finishInline(form, button, r, label) {
    if (r.ok) {
      say(form, 'Thank you. Your enquiry has been sent. Reference: ' + r.reference + '. A confirmation will be sent to you if you gave an email address. This is an enquiry, not a booking: nothing is confirmed until PSK replies.', false)
      form.reset()
      if (button) { button.disabled = true; button.textContent = 'Enquiry sent' }
      setTimeout(function () { if (button) { button.disabled = false; button.textContent = label } }, 4000)
    } else { say(form, r.message, true); if (button) button.disabled = false }
  }

  // ---- the five enquiry forms ----
  var API = {
    methodEnabled: function (id) { return id === 'request' || (PAY.enabled === true && Array.isArray(PAY.methods) && PAY.methods.indexOf(id) > -1) },
    submitForm: function (form) {
      var f = new FormData(form), id = form.id, btn = form.querySelector('button:not([type=button])'), label = btn ? btn.textContent : ''
      if (btn) btn.disabled = true
      say(form, 'Sending…', false)
      send(form, function () {
        var p = {}, kind, c = {}
        if (id === 'sf') {
          kind = 'safari'
          var d = f.getAll('Destination'); if (d.length) p.destinations = d.map(function (x) { return clean(x, 80) })
          put(p, 'start_date', f.get('Start date')); put(p, 'start_time', f.get('Start time')); p.flexible = f.get('Flexible dates') ? 'yes' : 'no'
          put(p, 'days', f.get('Safari days')); put(p, 'adults', f.get('Adults')); put(p, 'children', f.get('Children')); put(p, 'children_ages', f.get('Children’s ages'))
          put(p, 'pickup', f.get('Pickup point')); put(p, 'accommodation', f.get('Accommodation')); put(p, 'residency', f.get('Residency')); put(p, 'budget', f.get('Budget'))
          c = { email: clean(f.get('Email'), 254), phone: clean(f.get('Phone'), 30) }
        } else if (id === 'qf') {
          kind = 'car_rental'; put(p, 'vehicle', f.get('Vehicle')); c = contactOf(f.get('Contact'))
        } else if (id === 'crossBorderForm') {
          kind = 'cross_border'; put(p, 'destination', f.get('Destination')); put(p, 'departure', f.get('Departure')); put(p, 'return', f.get('Return')); put(p, 'vehicle', f.get('Vehicle')); put(p, 'travellers', f.get('Travellers'))
          c = { email: clean(f.get('Email'), 254), phone: clean(f.get('Phone'), 30) }
        } else if (id === 'serviceForm') {
          kind = 'service'
          var title = document.getElementById('serviceTitle'); put(p, 'service', title ? title.textContent : '', 120); put(p, 'preferred_date', f.get('Date'))
          var extra = []
          form.querySelectorAll('#serviceFields input').forEach(function (i) { if (i.value.trim()) extra.push(clean(i.name, 60) + ': ' + clean(i.value, 120)) })
          if (extra.length) p.details = extra.join('; ').slice(0, 1000)
          c = { email: clean(f.get('Email'), 254), phone: clean(f.get('Phone'), 30) }
        } else throw new Error('unknown form')
        var msg = f.get('Wishes') || f.get('Requirements') || f.get('Trip details') || ''
        return { kind: kind, name: f.get('Name') || f.get('name'), email: c.email, phone: c.phone, message: msg, payload: p, whatsapp: false, consent: true }
      }).then(function (r) { finishInline(form, btn, r, label) })
    },
    submitMoving: function (form) {
      var vals = Array.prototype.map.call(document.querySelectorAll('#moving .fields input,#moving .fields select'), function (el) { return el.value })
      var inputs = form.querySelectorAll('input'), area = form.querySelector('textarea'), boxes = form.querySelectorAll('input[type=checkbox]')
      var btn = form.querySelector('button:not([type=button])'), ref = document.getElementById('mqRef'), ok = document.getElementById('mqSuccess'), grid = document.getElementById('mqGrid')
      if (btn) btn.disabled = true
      say(form, 'Sending…', false)
      send(form, function () {
        var p = {}; put(p, 'from', vals[0]); put(p, 'to', vals[1]); put(p, 'moving_date', vals[2]); put(p, 'move_type', vals[3]); put(p, 'property_size', vals[4]); put(p, 'extra_services', vals[5])
        return { kind: 'movers', name: inputs[0].value, email: clean(inputs[1].value, 254), phone: clean(inputs[2].value, 30), message: area ? area.value : '', payload: p, whatsapp: !!(boxes[0] && boxes[0].checked), consent: true }
      }).then(function (r) {
        if (btn) btn.disabled = false
        if (r.ok) { if (ref) ref.textContent = 'Reference: ' + r.reference; if (grid) grid.hidden = true; if (ok) ok.hidden = false; say(form, '', false) }
        else say(form, r.message, true)
      })
    },
    // From inside the Safari Journey Builder iframe (same origin, so it can call its parent directly).
    submitSafariFrame: function (journey, contact) {
      var j = new FormData(journey), c = new FormData(contact), boxes = contact.querySelectorAll('input[type=checkbox]')
      return send(contact, function () {
        var p = {}, d = j.getAll('destination'); if (d.length) p.destinations = d.map(function (x) { return clean(x, 80) })
        var ex = j.getAll('experience'); if (ex.length) p.experiences = ex.map(function (x) { return clean(x, 80) })
        put(p, 'accommodation', j.get('accommodation')); put(p, 'start_date', j.get('date')); put(p, 'start_time', j.get('time')); put(p, 'days', j.get('days'))
        put(p, 'adults', j.get('adults')); put(p, 'children', j.get('children')); put(p, 'children_ages', j.get('ages')); put(p, 'pickup', j.get('pickup'))
        put(p, 'residency', j.get('residency')); put(p, 'budget', j.get('budget')); p.flexible = j.get('flexible') ? 'yes' : 'no'
        return { kind: 'safari', name: c.get('name'), email: clean(c.get('email'), 254), phone: clean(c.get('phone'), 30), message: c.get('wishes') || '', payload: p, whatsapp: !!(boxes[1] && boxes[1].checked), consent: !!(boxes[0] && boxes[0].checked) }
      }, document.body)
    },
    submitCheckout: function (form, ctx) {
      var f = new FormData(form), btn = form.querySelector('.bwsubmit'), status = form.querySelector('#bwSubmitStatus')
      if (f.get('method') !== 'request') { if (status) status.textContent = 'Online payment is not available yet. Please choose “Send reservation request”.'; return }
      if (btn) btn.disabled = true
      if (status) status.textContent = 'Sending…'
      var d = ctx.details, v = ctx.vehicle
      send(form, function () {
        var p = {}; put(p, 'vehicle', v[0]); put(p, 'pickup', d.pickup); put(p, 'drop', d.drop); put(p, 'start', d.start); put(p, 'start_time', d.st); put(p, 'end', d.end); put(p, 'end_time', d.et)
        put(p, 'passengers', d.pass); put(p, 'hire_type', d.hire); p.payment_choice = 'request'
        put(p, 'estimated_total', 'KES ' + Math.round(ctx.days * v[1] * 1.16).toLocaleString('en-KE') + ' (indicative, including illustrative 16% VAT, not a quotation)')
        var extra = f.get('requestNotes'), note = [f.get('notes'), extra].filter(Boolean).join('\n')
        return { kind: 'car_rental', name: f.get('name'), email: clean(f.get('email'), 254), phone: clean(f.get('phone'), 30), message: note, payload: p, whatsapp: false, consent: !!form.querySelector('.bwconsent input[type=checkbox]:checked') }
      }).then(function (r) {
        if (btn) btn.disabled = false
        if (status) status.textContent = r.ok ? 'Thank you. Your reservation request has been sent. Reference: ' + r.reference + '. PSK will reply with a personalised quotation. Nothing is booked or charged yet.' : r.message
        if (r.ok && btn) { btn.disabled = true; btn.textContent = 'Request sent' }
      })
    },
    consentText: CONSENT_TEXT
  }
  window.PSKIntake = Object.freeze(API)

  // Add the consent sentence (same wording on every enquiry form without its own consent checkbox) and the honeypot.
  function decorate() {
    ;['sf', 'qf', 'crossBorderForm', 'serviceForm'].forEach(function (id) {
      var form = document.getElementById(id)
      if (!form || form.querySelector('[data-psk-consent]')) return
      honeypot(form)
      if (form.querySelector('input[type=checkbox][required]')) return // the form already carries its own consent tick-box
      var p = document.createElement('div')
      p.className = 'notice'; p.setAttribute('data-psk-consent', ''); p.textContent = CONSENT_TEXT
      var btn = form.querySelector('button:not([type=button])')
      if (btn && btn.parentNode) btn.parentNode.insertBefore(p, btn); else form.appendChild(p)
    })
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', decorate); else decorate()
})()
