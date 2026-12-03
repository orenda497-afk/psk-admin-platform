# Standalone WhatsApp release (V2.0)
Build: `node website/integrate-whatsapp.mjs <approved-master.html> <out/index.html>`; it applies 24 exact-match edits and proves counts of images, base64 blobs, style blocks and sections are unchanged.
Test: `MASTER=<master> node --test website/whatsapp.e2e.test.mjs` (Chrome required; `SITE_FILE=` tests a built file). No network, no database.
Behaviour: all enquiry forms open `https://wa.me/254741186538?text=...`; honest "press Send" wording; payments disabled; nothing stored.
