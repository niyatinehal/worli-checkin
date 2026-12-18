// node gmail/test.js
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { parseAirbnbEmail: parse } = require('./parse.js');
const at = new Date('2026-12-10T06:00:00Z');
const sample = (name) => {
  const [first, ...rest] = readFileSync(`${__dirname}/samples/${name}.txt`, 'utf8').split('\n');
  return parse(first.replace('Subject: ', ''), rest.join('\n'), at);
};
const full = { kind: 'confirmed', code: 'HMABC12345', fullName: 'Riya Mehta', checkIn: '2026-12-19', checkOut: '2026-12-22', adults: 4, children: 3 };
assert.deepEqual(sample('confirmed'), full);
assert.deepEqual(sample('changed'), { ...full, kind: 'changed', checkIn: '2026-12-20', checkOut: '2026-12-23', adults: 3, children: 0 });
assert.deepEqual(sample('cancelled'), { kind: 'cancelled', code: 'HMABC12345' });
// American dates, a stay over New Year, a total only, and a longer name.
assert.deepEqual(parse('Reservation confirmed - Ana Da Silva arrives Dec 30', 'Check-in\nWed, Dec 30\n1:00 PM\nCheckout\nSat, Jan 2\n2 guests\nHMZZZ99999', at),
  { kind: 'confirmed', code: 'HMZZZ99999', fullName: 'Ana Da Silva', checkIn: '2026-12-30', checkOut: '2027-01-02', adults: 2 });
assert.match(parse('Reservation confirmed - Riya arrives 19 Dec', 'HMABC12345 Check-in 19 Dec Check-out 22 Dec 2 adults', at).reason, /full name/);
assert.equal(parse('Reservation confirmed', 'nothing useful', at).kind, 'unreadable');
for (const s of ['Riya left a 5-star review', 'Update to our cancellation policy', 'Your payout was sent']) assert.equal(parse(s, 'HMABC12345', at), null);
console.log('email reading tests passed');
