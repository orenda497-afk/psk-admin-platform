// SYNTHETIC DATA ONLY. Invented names, plates and amounts. Nothing here comes from the live database.
// "Now" for the harness is 2026-12-03 09:30 Africa/Nairobi (06:30 UTC).
export const NOW_ISO = '2026-12-03T09:30:00+03:00'
let n = 0
const id = (p) => `${p}-0000-4000-8000-${String(++n).padStart(12, '0')}`
const D = (s) => s // readability

export const ROLES = {
  owner:        { id: id('u'), email: 'owner@synthetic.test',   name: 'Synthetic Owner',   title: 'Owner',           role: 'owner',        branch: 'eldoret' },
  finance:      { id: id('u'), email: 'finance@synthetic.test', name: 'Synthetic Finance', title: 'Finance Manager', role: 'finance',      branch: 'eldoret' },
  ops:          { id: id('u'), email: 'ops@synthetic.test',     name: 'Synthetic Ops',     title: 'Operations',      role: 'ops',          branch: 'eldoret' },
  // Synthetic Kisumu manager: the local part mirrors the real one so the hard-coded staff-list lookup is exercised.
  manager:      { id: id('u'), email: 'faith@synthetic.test',   name: 'Synthetic Manager (Kisumu)', title: 'Kisumu Branch Manager', role: 'manager', branch: 'kisumu' },
  intern:       { id: id('u'), email: 'intern@synthetic.test',  name: 'Synthetic Intern',  title: 'Intern',          role: 'intern',       branch: 'eldoret' },
  social_media: { id: id('u'), email: 'social@synthetic.test',  name: 'Synthetic Social',  title: 'Social media',    role: 'social_media', branch: 'eldoret' },
}

const owners = [
  { id: id('o'), name: 'Synthetic Owner One', phone: '0700000001', email: 'o1@synthetic.test', branch: 'eldoret', mpesa_number: '0700000001' },
  { id: id('o'), name: 'Synthetic Owner Two', phone: '0700000002', email: 'o2@synthetic.test', branch: 'kisumu' },
]
const veh = (reg, make, model, status, branch, owner) => ({ id: id('v'), reg, make, model, year: 2020, colour: 'White', seats: 7, fuel_type: 'Diesel', transmission: 'Automatic', drive_type: '4WD', vehicle_class: 'SUV', branch, owner_id: owner, status, odometer: 80000, next_service_km: 85000, insurance_expiry: '2027-01-15', inspection_expiry: '2026-12-20', road_licence_expiry: '2027-03-01', psv_expiry: '2027-02-01', condition_notes: null })
const vehicles = [
  veh('KSY 001A', 'Toyota', 'Land Cruiser', 'available', 'eldoret', owners[0].id),
  veh('KSY 002B', 'Toyota', 'Prado', 'available', 'eldoret', owners[0].id),
  veh('KSY 003C', 'Toyota', 'Hiace', 'chauffeured', 'eldoret', null),
  veh('KSY 004D', 'Toyota', 'Land Cruiser', 'safari', 'eldoret', null),
  veh('KSY 005E', 'Nissan', 'X-Trail', 'self-drive', 'kisumu', owners[1].id),
  veh('KSY 006F', 'Toyota', 'RAV4', 'service', 'kisumu', null),
  veh('KSY 007G', 'Toyota', 'Hilux', 'overdue', 'eldoret', null),
  veh('KSY 008H', 'Suzuki', 'Vitara', 'available', 'kisumu', null),
]
const clients = ['individual', 'corporate', 'agency', 'government', 'individual', 'corporate'].map((type, i) => ({ id: id('c'), type, name: `Synthetic Client ${i + 1}`, phone: `07100000${i}0`, email: `c${i + 1}@synthetic.test`, id_type: 'National ID', id_number: `1000000${i}`, address: 'Synthetic Street', city: i % 2 ? 'Kisumu' : 'Eldoret', kra_pin: `A00000000${i}Z`, contact_person: 'Synthetic Contact', credit_limit: 0, payment_terms: 0, branch: i % 2 ? 'kisumu' : 'eldoret', notes: null }))
const drivers = [0, 1, 2].map(i => ({ id: id('d'), name: `Synthetic Driver ${i + 1}`, phone: `07200000${i}0`, email: null, branch: i === 2 ? 'kisumu' : 'eldoret', national_id: `2000000${i}`, licence_number: `DL${i}`, licence_class: 'B', licence_expiry: '2027-05-01', psv_badge_number: `PSV${i}`, psv_expiry: '2026-12-30', good_conduct_expiry: '2027-02-02', medical_expiry: '2027-03-03', status: 'available' }))
// Bookings chosen around "today" (2026-12-03, Nairobi) so badge logic can be tested later. Stored as wall-clock values, as the app writes them.
const bk = (ref, branch, v, c, pick, ret, status, amount, paid) => ({ id: id('b'), booking_ref: ref, branch, client_id: clients[c].id, vehicle_id: vehicles[v].id, driver_id: drivers[0].id, trip_type: 'chauffeured', pickup_date: pick, return_date: ret, pickup_location: 'Synthetic Pickup', dropoff_location: 'Synthetic Dropoff', status, amount, amount_paid: paid, notes: null, distance_band: null, overnight: false })
const bookings = [
  bk('SYN-001', 'eldoret', 0, 0, '2026-12-03T08:00:00+00:00', '2026-12-05T17:00:00+00:00', 'confirmed', 30000, 10000), // pickup today
  bk('SYN-002', 'eldoret', 2, 1, '2026-12-01T08:00:00+00:00', '2026-12-03T17:00:00+00:00', 'active', 45000, 45000),   // return today
  bk('SYN-003', 'eldoret', 6, 2, '2026-11-28T08:00:00+00:00', '2026-12-01T17:00:00+00:00', 'active', 52000, 20000),   // overdue return
  bk('SYN-004', 'kisumu', 4, 3, '2026-12-03T10:00:00+00:00', '2026-12-04T10:00:00+00:00', 'confirmed', 18000, 0),     // pickup today (Kisumu)
  bk('SYN-005', 'kisumu', 5, 4, '2026-11-20T08:00:00+00:00', '2026-11-22T08:00:00+00:00', 'completed', 22000, 22000),
  bk('SYN-006', 'eldoret', 1, 5, '2026-12-10T08:00:00+00:00', '2026-12-12T08:00:00+00:00', 'confirmed', 26000, 0),
  bk('SYN-007', 'eldoret', 3, 0, '2026-12-02T23:30:00+00:00', '2026-12-03T22:30:00+00:00', 'active', 60000, 30000),   // near Nairobi midnight edge
  bk('SYN-008', 'kisumu', 7, 1, '2026-12-02T08:00:00+00:00', '2026-12-02T18:00:00+00:00', 'cancelled', 9000, 0),
]
const rem = (title, due, branch, resolved = false, priority = 'amber', category = 'manual') => ({ id: id('r'), title, detail: 'Synthetic reminder', due_date: due, branch, priority, type: 'manual', category, resolved, entity_type: null, entity_id: null })
const reminders = [rem('Synthetic due today', '2026-12-03', 'eldoret'), rem('Synthetic overdue', '2026-12-01', 'kisumu', false, 'red', 'overdue'), rem('Synthetic future', '2026-12-20', 'eldoret'), rem('Synthetic resolved', '2026-11-30', 'eldoret', true)]
const li = (d, q, p) => ({ description: d, qty: q, unitPrice: p })
const doc = (ref, type, branch, total, paid, status) => ({ id: id('x'), doc_ref: ref, doc_type: type, branch, client_id: clients[0].id, client_name: 'Synthetic Client 1', client_phone: '0710000000', client_email: 'c1@synthetic.test', client_address: 'Synthetic Street', booking_ref: 'SYN-001', issue_date: '2026-12-01', due_date: '2026-12-15', valid_until: '2026-12-15', line_items: [li('Synthetic vehicle hire', 2, total / 2)], subtotal: total, vat_rate: 0, vat_amount: 0, total, amount_paid: paid, balance: total - paid, notes: 'Synthetic document', status, linked_doc_ref: null, trip_purpose: 'Synthetic trip', rec_received_from: 'Synthetic Client 1', rec_payment_for: 'Synthetic hire', rec_payment_method: 'M-Pesa', rec_mpesa_ref: 'SYNMPESA1' })
const psk_documents = [
  doc('SYN-QUO-001', 'quotation', 'eldoret', 30000, 0, 'draft'), doc('SYN-INV-001', 'invoice', 'eldoret', 30000, 10000, 'partial'), doc('SYN-REC-001', 'receipt', 'eldoret', 10000, 10000, 'paid'),
  doc('SYN-CRN-001', 'credit_note', 'kisumu', 2000, 0, 'issued'), doc('SYN-DBN-001', 'debit_note', 'kisumu', 1500, 0, 'issued'), doc('SYN-INV-002', 'invoice', 'kisumu', 18000, 0, 'unpaid'),
]
const expenses = [{ id: id('e'), date: '2026-12-02', category: 'Fuel', description: 'Synthetic fuel', amount: 5000, vehicle_id: vehicles[0].id, branch: 'eldoret', status: 'approved', logged_by: 'Synthetic Staff', submitted_by: 'Synthetic Staff' }, { id: id('e'), date: '2026-12-01', category: 'Repairs', description: 'Synthetic repair', amount: 12000, vehicle_id: vehicles[5].id, branch: 'kisumu', status: 'pending', logged_by: 'Synthetic Staff', submitted_by: 'Synthetic Staff' }]
const mpesa_transactions = [{ id: id('m'), date: '2026-12-02', mpesa_ref: 'SYNM001', type: 'Paybill', amount: 10000, phone: '0710000000', name: 'Synthetic Payer', matched: false, invoice_ref: null, booking_ref: null, branch: 'eldoret', notes: null, receipt_sent: false }, { id: id('m'), date: '2026-12-01', mpesa_ref: 'SYNM002', type: 'Paybill', amount: 45000, phone: '0710000001', name: 'Synthetic Payer 2', matched: true, invoice_ref: 'SYN-INV-001', booking_ref: 'SYN-002', branch: 'eldoret', notes: null, receipt_sent: true }]
const owner_payouts = [{ id: id('p'), owner_id: owners[0].id, owner_name: owners[0].name, vehicle_id: vehicles[0].id, period: '2026-11', gross_revenue: 100000, expenses: 10000, net_revenue: 90000, owner_share: 63000, psk_share: 27000, paid: false, paid_date: null, method: null, notes: null }]
const rental_agreements = [{ id: id('a'), agreement_ref: 'SYN-AGR-001', booking_id: bookings[0].id, branch: 'eldoret', client_name: 'Synthetic Client 1', client_id_number: '10000000', client_phone: '0710000000', vehicle_reg: 'KSY 001A', vehicle_make: 'Toyota', vehicle_model: 'Land Cruiser', pickup_date: '2026-12-03', return_date: '2026-12-05', pickup_location: 'Synthetic Pickup', dropoff_location: 'Synthetic Dropoff', daily_rate: 15000, total_amount: 30000, deposit_amount: 10000, trip_type: 'chauffeured', special_conditions: null, status: 'draft', client_signed: false, staff_signed: false }]
const maintenance_logs = [{ id: id('l'), vehicle_id: vehicles[5].id, service_type: 'Full service', service_date: '2026-11-30', odometer_at_service: 79000, vendor: 'Synthetic Garage', next_service_km: 84000, notes: null, receipt_url: null }]
const fuel_logs = [{ id: id('f'), vehicle_id: vehicles[0].id, date: '2026-12-02', litres: 40, cost: 6000, odometer: 80000, station: 'Synthetic Station' }]
const handover_checklists = [{ id: id('h'), created_at: '2026-12-01T08:00:00+00:00', branch: 'eldoret', booking_ref: 'SYN-002', client_name: 'Synthetic Client 2', vehicle_reg: 'KSY 003C', type: 'pickup', fuel_level: 'Full', odometer: 80000, notes: 'Synthetic', damage_notes: null }]
const audit_log = [{ id: 1, created_at: '2026-12-02T09:00:00+00:00', user_email: 'owner@synthetic.test', user_name: 'Synthetic Owner', role: 'owner', action: 'Signed in', detail: null, entity: 'auth', entity_id: null, branch: 'eldoret', icon: '🔑' }]
const profiles = Object.values(ROLES).map(r => ({ id: r.id, email: r.email, name: r.name, title: r.title, role: r.role, branch: r.branch, active: true, must_change_pw: false, finance_pin_hash: null, pin_attempts: 0, pin_locked_until: null, backup_email: null }))

export const TABLES = { profiles, vehicles, vehicle_owners: owners, clients, drivers, bookings, reminders, psk_documents, expenses, mpesa_transactions, owner_payouts, rental_agreements, maintenance_logs, fuel_logs, handover_checklists, audit_log }
export const FINANCE_ONLY = ['expenses', 'mpesa_transactions']
export const OWNER_ONLY = ['owner_payouts']
