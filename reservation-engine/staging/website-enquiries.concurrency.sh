#!/bin/bash
# (1) Twelve simultaneous submissions with the SAME idempotency key (each from its own source and contact, so the abuse limits cannot interfere) create exactly one enquiry and all get its reference.
# (2) Thirty simultaneous submissions with DIFFERENT keys get thirty distinct, gap-free sequential references.
# Needs PG* env vars and a fresh database with the chain applied through website-enquiries.sql.
set -u
rm -rf /tmp/enq_same /tmp/enq_diff; mkdir /tmp/enq_same /tmp/enq_diff
sub() { # key ip-number contact-number
 psql -tA -c "select reservation_private.enquiry_submit('$1','contact','Race $3','race$3@example.invalid',null,null,'{}'::jsonb,true,false,'v1',lpad('$2',64,'0'),null)->>'reference'"
}
# Client errors are kept and printed (a missing answer is never silent).
for i in $(seq 1 12); do sub same-key-0000000001 $i $i > /tmp/enq_same/$i.txt 2>/tmp/enq_same/$i.err & done
wait
for i in $(seq 1 12); do
 if ! grep -q . /tmp/enq_same/$i.txt; then
  echo "client $i failed:"; cat /tmp/enq_same/$i.err
 fi
done
rows=$(psql -tA -c "select count(*) from reservation_private.enquiries where idempotency_key='same-key-0000000001'")
refs=$(cat /tmp/enq_same/*.txt | grep . | sort -u | wc -l)
answers=$(cat /tmp/enq_same/*.txt | grep -c .)
echo "same-key: rows=$rows distinct_refs=$refs answers=$answers"
test "$rows" -eq 1 && test "$refs" -eq 1 && test "$answers" -eq 12 || { echo "FAIL: one key must create exactly one enquiry"; exit 1; }
for i in $(seq 1 30); do sub "diff-key-$(printf %011d $i)" $((100+i)) $((100+i)) > /tmp/enq_diff/$i.txt 2>/tmp/enq_diff/$i.err & done
wait
for i in $(seq 1 30); do
 if ! grep -q . /tmp/enq_diff/$i.txt; then
  echo "client $i failed:"; cat /tmp/enq_diff/$i.err
 fi
done
got=$(cat /tmp/enq_diff/*.txt | grep -c .)
distinct=$(cat /tmp/enq_diff/*.txt | grep . | sort -u | wc -l)
total=$(psql -tA -c "select count(*) from reservation_private.enquiries")
maxseq=$(psql -tA -c "select max(substr(reference,10)::int) from reservation_private.enquiries")
minseq=$(psql -tA -c "select min(substr(reference,10)::int) from reservation_private.enquiries")
echo "diff-keys: answers=$got distinct=$distinct total_rows=$total seq=$minseq..$maxseq"
test "$got" -eq 30 && test "$distinct" -eq 30 && test "$total" -eq 31 && test "$minseq" -eq 1 && test "$maxseq" -eq 31 || { echo "FAIL: references must be distinct and gap-free"; exit 1; }
echo "ENQUIRY CONCURRENCY PASS"
