/**
 * Reads an Airbnb booking email. No Google services used here, so it can be
 * tested on any computer: node gmail/test.js
 *
 * Returns null for emails that aren't about a booking, otherwise
 * { kind: 'confirmed' | 'changed' | 'cancelled', code, ... } or { kind: 'unreadable', reason }.
 */
function parseAirbnbEmail(subject, text, receivedAt) {
  var kind =
    /(reservation|booking)\b.*\bcancel+ed|cancel+ed\b.*\b(reservation|booking)/i.test(subject) ? 'cancelled'
    : /(reservation|booking|trip)\b.*\b(updated|changed|altered)/i.test(subject) ? 'changed'
    : /(reservation|booking) confirmed/i.test(subject) ? 'confirmed'
    : null;
  if (!kind) return null;

  var body = text.replace(/[   ]/g, ' ').replace(/[​-‍͏﻿]/g, '');
  var code = (body.match(/\bHM[A-Z0-9]{8}\b/) || subject.match(/\bHM[A-Z0-9]{8}\b/) || [])[0];
  if (!code) return { kind: 'unreadable', reason: 'No confirmation code found in the email.' };
  if (kind === 'cancelled') return { kind: kind, code: code };

  var found = { kind: kind, code: code };
  var name = subject.match(/(?:confirmed|updated|changed|altered)\s*[-–—:!.]+\s*(.+?)\s+(?:arrives|is arriving|arriving)\b/i);
  var words = name ? name[1].trim().split(/\s+/) : [];
  // Only a full name will do: the guest has to type it exactly.
  if (words.length > 1) found.fullName = words.join(' ');

  var checkIn = dateAfter(body, /check[\s-]?in/i, receivedAt);
  var checkOut = dateAfter(body, /check[\s-]?out/i, receivedAt);
  // Side-by-side headings put both labels before both dates, so the second date is check-out.
  if (checkIn && checkOut && checkIn.start === checkOut.start) checkOut = nextDate(body, checkIn.end, 120, receivedAt);
  if (checkIn) found.checkIn = checkIn.iso;
  if (checkOut) found.checkOut = checkOut.iso;
  if (found.checkIn && found.checkOut && found.checkOut <= found.checkIn) {
    return { kind: 'unreadable', reason: 'Booking ' + code + ': the dates did not make sense. Check it by hand.' };
  }

  var adults = body.match(/(\d+)\s+adults?\b/i);
  var children = body.match(/(\d+)\s+child(?:ren)?\b/i);
  var infants = body.match(/(\d+)\s+infants?\b/i);
  var total = body.match(/(\d+)\s+guests?\b/i);
  // With only a total, count everyone as an adult: asking for one ID too many is easy to fix.
  if (adults || total) found.adults = Number((adults || total)[1]);
  if (adults) found.children = Number(children ? children[1] : 0) + Number(infants ? infants[1] : 0);

  if (kind === 'confirmed') {
    var missing = [];
    if (!found.fullName) missing.push("the guest's full name");
    if (!found.checkIn) missing.push('the check-in date');
    if (!found.checkOut) missing.push('the check-out date');
    if (!found.adults) missing.push('the number of guests');
    if (missing.length) return { kind: 'unreadable', reason: 'Booking ' + code + ': could not find ' + missing.join(', ') + '. Add it by hand.' };
  }
  return found;
}

/** The first date within a few lines of a label. */
function dateAfter(body, label, receivedAt) {
  var from = 0, at;
  while ((at = body.slice(from).search(label)) >= 0) {
    from += at + 5;
    var found = nextDate(body, from, 120, receivedAt);
    if (found) return found;
  }
  return null;
}

/** The next date in the text: { iso: 'YYYY-MM-DD', start, end }. */
function nextDate(body, from, reach, receivedAt) {
  var months = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
  var word = '(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?';
  var dayFirst = new RegExp('\\b(\\d{1,2})\\s+' + word + '(?:,?\\s+(20\\d\\d))?', 'i');
  var monthFirst = new RegExp('\\b' + word + '\\s+(\\d{1,2})\\b(?!:)(?:,?\\s+(20\\d\\d))?', 'i');
  var near = body.slice(from, from + reach);
  var a = near.match(dayFirst), b = near.match(monthFirst);
  if (a && b) { if (a.index <= b.index) b = null; else a = null; }
  if (!a && !b) return null;
  var day = Number(a ? a[1] : b[2]);
  var month = months.indexOf((a ? a[2] : b[1]).slice(0, 3).toLowerCase());
  var year = Number((a || b)[3]);
  if (!year) {
    // Bookings are for the future, so a date without a year means the next such date.
    year = receivedAt.getUTCFullYear();
    if (Date.UTC(year, month, day) < receivedAt.getTime() - 2 * 86400000) year++;
  }
  var date = new Date(Date.UTC(year, month, day));
  if (date.getUTCMonth() !== month) return null;
  var start = from + (a || b).index;
  return { iso: date.toISOString().slice(0, 10), start: start, end: start + (a || b)[0].length };
}

if (typeof module !== 'undefined') module.exports = { parseAirbnbEmail: parseAirbnbEmail };
