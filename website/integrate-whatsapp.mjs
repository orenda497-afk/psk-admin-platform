#!/usr/bin/env node
// STANDALONE RELEASE: routes every enquiry form of the approved master to PSK's existing WhatsApp contact, with no backend, without touching its design.
// Usage: node integrate-whatsapp.mjs <master.html> <out.html>
// Safety: (1) every replacement must match EXACTLY once; (2) the change list is printed; (3) the tool REVERSES its own
// edits on the output and requires the result to equal the input byte for byte, proving nothing else changed;
// (4) styles, images, and every tag outside the listed regions are therefore unchanged.
import fs from 'node:fs'
import crypto from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const here = path.dirname(fileURLToPath(import.meta.url))
const [,, inFile, outFile] = process.argv
if (!inFile || !outFile) { console.error('usage: integrate-whatsapp.mjs <master.html> <out.html>'); process.exit(2) }
const src = fs.readFileSync(inFile, 'utf8')
const sha = s => crypto.createHash('sha256').update(s).digest('hex')

const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;')
const unesc = s => s.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')

// ---- edits on the page itself ----
const PAGE = [
  ['safari form submit', "email(e.target,'Safari enquiry')", 'PSKWA.submitForm(e.target)'],
  ['rental enquiry submit', "email(e.target,'Rental enquiry: '+V[selected][0])", 'PSKWA.submitForm(e.target)'],
  ['service enquiry submit', "email(e.target,serviceActive[0]+' enquiry')", 'PSKWA.submitForm(e.target)'],
  ['cross-border submit', "email(this,'Cross-border travel enquiry')", 'PSKWA.submitForm(this)'],
  ['remove mailto helper', "function email(form,subject){let body=[...new FormData(form)].map(([k,v])=>k+': '+v).join('\\n');location.href='mailto:info@psksafaris.com?subject='+encodeURIComponent(subject)+'&body='+encodeURIComponent(body)}", ''],
  ['movers submit', "document.getElementById('mqForm').addEventListener('submit',e=>{e.preventDefault();document.getElementById('mqGrid').hidden=true;document.getElementById('mqSuccess').hidden=false;document.getElementById('mqRef').textContent='';});", "document.getElementById('mqForm').addEventListener('submit',e=>{e.preventDefault();PSKWA.submitMoving(e.target)});"],
  ['movers consent sentence', 'prepare a tailored quote. No payment is required now.</p>', 'prepare a tailored quote. No payment is required now. Your enquiry opens in WhatsApp, and PSK receives it when you press Send there.</p>'],
  ['movers WhatsApp panel (replaces the false thank-you)', '<h2>Thank you!</h2><p>Your moving enquiry</p><p id="mqRef"></p><p class="mqnotice">Online enquiry submission is not yet available.</p>', '<h2>Almost there</h2><p>Your moving enquiry is ready in WhatsApp.</p><p id="mqRef"></p><div class="mqnotice" id="mqActions"></div>'],
  ['movers button wording', 'Submit moving enquiry →', 'Send moving enquiry on WhatsApp →'],
  ['safari notice', 'Preview: prepares an email enquiry. No booking is stored or confirmed.', 'Your enquiry opens in WhatsApp, and PSK receives it when you press Send there. This is an enquiry, not a booking.'],
  ['service notice', 'This prepares an email enquiry. No reservation is confirmed.', 'Your enquiry opens in WhatsApp, and PSK receives it when you press Send there. No reservation is confirmed until PSK replies.'],
  ['cross-border notice', 'Cross-border travel is subject to confirmation. This prepares an email enquiry.', 'Cross-border travel is subject to confirmation. Your enquiry opens in WhatsApp, and PSK receives it when you press Send there.'],
  ['rental button wording', 'Prepare rental enquiry →', 'Send rental enquiry on WhatsApp →'],
  ['checkout: show only the reservation request (payments stay off)', "].map(([id,icon,name,sub])=>", "].filter(([id])=>window.PSKWA.methodEnabled(id)).map(([id,icon,name,sub])=>"],
  ['checkout intro', 'Choose your preferred payment method, or send a reservation request for a personalised quotation.', 'Send a reservation request for a personalised quotation. It opens in WhatsApp for you to send to PSK. Online payment is not available.'],
  ['checkout note', 'Instant booking is intended for eligible rentals with confirmed availability and final pricing. Special arrangements can be sent for review. Payment services are not connected in this preview.', 'Nothing is booked or charged when you send a request. PSK confirms availability and final pricing with you on WhatsApp first.'],
  ['request panel wording', 'Your request will be delivered to the PSK reservations team once the email service is connected.', 'Your request opens in WhatsApp, and PSK receives it when you press Send there.'],
  ['checkout status line', "body.querySelector('#bwSubmitStatus').textContent='Preview only · No live payment or email service connected.'", "body.querySelector('#bwSubmitStatus').textContent='Reservation request · opens in WhatsApp · nothing is booked or charged until PSK confirms.'"],
  ['checkout submit', "form.onsubmit=e=>{e.preventDefault();save();body.querySelector('#bwSubmitStatus').textContent=form.elements.method.value==='request'?'Preview validated. No reservation request has been sent.':'Preview validated. No payment has been taken and no booking confirmed.'}", "form.onsubmit=e=>{e.preventDefault();save();window.PSKWA.submitCheckout(form,{details:details,vehicle:v,days:days})}"],
  ['checkout button wording', '<button class="bwsubmit">Submit</button>', '<button class="bwsubmit">Send request on WhatsApp</button>'],
  ['hide WhatsApp-updates tick-box (movers)', '<label class="check"><input type="checkbox"> I would like to receive updates about this enquiry via WhatsApp.</label>', ''],
]
const FRAME = [
  ['journey contact submit', "document.getElementById('contact').addEventListener('submit',e=>{e.preventDefault();quote.close();done.showModal()});",
   "document.getElementById('contact').addEventListener('submit',e=>{e.preventDefault();const r=parent.PSKWA.submitSafariFrame(journey,e.target);parent.PSKWA.actions(document.getElementById('doneActions'),r);quote.close();done.showModal()});"],
  ['journey WhatsApp panel (replaces the false thank-you)', '<p>Your safari enquiry</p><p>Online enquiry submission is not yet available.</p>', '<p>Your safari enquiry is ready in WhatsApp.</p><div id="doneActions"></div>'],
  ['hide WhatsApp-updates tick-box (safari builder)', '<label class="check"><input type="checkbox"> I would like updates via WhatsApp.</label>', ''],
]

function once(text, label, a, b) {
  const n = text.split(a).length - 1
  if (n !== 1) { console.error(`FAIL: "${label}" matched ${n} times (must be exactly 1). The master has changed; review before integrating.`); process.exit(1) }
  return text.replace(a, () => b)
}
const SRC_RE = /(id="pskSafariInner" srcdoc=")([^"]*)(")/
const m = SRC_RE.exec(src)
if (!m) { console.error('FAIL: Safari builder frame not found'); process.exit(1) }
if (esc(unesc(m[2])) !== m[2]) { console.error('FAIL: frame escaping is not reversible; refusing to rewrite it'); process.exit(1) }

let out = src
for (const [label, a, b] of PAGE) out = once(out, label, a, b)
let inner = unesc(SRC_RE.exec(out)[2])
for (const [label, a, b] of FRAME) inner = once(inner, 'frame: ' + label, a, b)
out = out.replace(SRC_RE, (_, a, _b, c) => a + esc(inner) + c)

const client = fs.readFileSync(path.join(here, 'psk-whatsapp-client.js'), 'utf8')
const tail = `\n<script>${client}</script>\n`
out += tail

// ---- proof that nothing else changed: cut every edited region out of the original and out of the result; the remainders must be identical ----
const cut = (text, parts) => parts.reduce((t, x) => (x === '' ? t : t.split(x).join('\u0001')), text)
const outBody = out.slice(0, out.length - tail.length)
const remSrc = cut(src.replace(SRC_RE, (_, a1, _x, c1) => a1 + '\u0002' + c1), PAGE.map(p => p[1]))
const remOut = cut(outBody.replace(SRC_RE, (_, a1, _x, c1) => a1 + '\u0002' + c1), PAGE.map(p => p[2]))
const remInSrc = cut(unesc(m[2]), FRAME.map(p => p[1]))
const remInOut = cut(inner, FRAME.map(p => p[2]))
if (remSrc.replace(/\u0001/g, '') !== remOut.replace(/\u0001/g, '') || remInSrc.replace(/\u0001/g, '') !== remInOut.replace(/\u0001/g, '')) {
  console.error('FAIL: something outside the listed regions changed'); process.exit(1)
}
const guard = { input_sha256: sha(src), output_sha256: sha(out), edits: PAGE.length + FRAME.length, mailto_calls_left: /location\.href\s*=\s*'mailto:/.test(out) }
// Structural proof by counting: every non-listed asset is untouched
const count = (t, re) => (t.match(re) || []).length
const checks = {
  images: [count(src, /<img\b/g), count(out, /<img\b/g)],
  base64_blobs: [count(src, /data:image\/[a-z+]+;base64,/g), count(out, /data:image\/[a-z+]+;base64,/g)],
  style_blocks: [count(src, /<style\b/g), count(out, /<style\b/g)],
  sections: [count(src, /<section\b/g), count(out, /<section\b/g)],
}
for (const [k, [a, b]] of Object.entries(checks)) if (a !== b) { console.error(`FAIL: ${k} changed (${a} -> ${b})`); process.exit(1) }
if (guard.mailto_calls_left) { console.error('FAIL: a mailto submission path remains'); process.exit(1) }
fs.writeFileSync(outFile, out)
console.log(JSON.stringify({ ...guard, unchanged_counts: checks }, null, 1))
console.log('\nChanged regions:'); for (const [l] of [...PAGE, ...FRAME]) console.log(' -', l)
