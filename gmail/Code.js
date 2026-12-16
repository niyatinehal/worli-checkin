/**
 * Adds Airbnb bookings to the Worli Cottage dashboard from confirmation emails.
 * Runs inside the Worli Cottage Gmail (script.google.com). See gmail/README.md.
 */

/** Shows what would be imported from the last 60 days. Saves and sends nothing. */
function preview() {
  var messages = findMessages('60d');
  Logger.log(messages.length + ' emails from Airbnb in the last 60 days');
  messages.forEach(function (m) {
    var email = readMessage(m.id);
    var result = email.genuine ? parseAirbnbEmail(email.subject, email.text, email.receivedAt) : { skipped: 'not verified as sent by Airbnb' };
    if (result) Logger.log(email.subject + '\n  -> ' + JSON.stringify(result));
  });
}

/** Run once to start importing every 10 minutes. */
function start() {
  settings(); // stops here with a clear message if something isn't filled in
  stop();
  ScriptApp.newTrigger('importBookings').timeBased().everyMinutes(10).create();
  importBookings();
}

function stop() {
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
}

function importBookings() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  var config = settings();
  var store = PropertiesService.getScriptProperties();
  var done = JSON.parse(store.getProperty('DONE') || '[]');
  // Oldest first, so a change or cancellation follows its confirmation.
  findMessages('14d').reverse().forEach(function (m) {
    if (done.indexOf(m.id) >= 0) return;
    var email = readMessage(m.id);
    var result = email.genuine ? parseAirbnbEmail(email.subject, email.text, email.receivedAt) : null;
    if (result) {
      result.messageId = m.id;
      result.subject = email.subject.slice(0, 300);
      result.receivedAt = email.receivedAt.toISOString();
      var res = UrlFetchApp.fetch(config.url, {
        method: 'post', contentType: 'application/json', payload: JSON.stringify(result),
        headers: { 'x-import-secret': config.secret }, muteHttpExceptions: true,
      });
      // Throwing makes Google email the account owner; the message is tried again next time.
      if (res.getResponseCode() !== 200) throw new Error('Import failed: ' + res.getResponseCode() + ' ' + res.getContentText());
      Logger.log(result.kind + ' ' + (result.code || '') + ' -> ' + res.getContentText());
    }
    done.push(m.id);
    store.setProperty('DONE', JSON.stringify(done.slice(-400)));
  });
}

function settings() {
  var p = PropertiesService.getScriptProperties();
  var config = { url: p.getProperty('IMPORT_URL'), secret: p.getProperty('IMPORT_SECRET') };
  if (!config.url || !config.secret) throw new Error('Add IMPORT_URL and IMPORT_SECRET under Project Settings > Script Properties.');
  return config;
}

function findMessages(age) {
  var found = [], page;
  do {
    var res = Gmail.Users.Messages.list('me', { q: 'from:airbnb.com newer_than:' + age, maxResults: 100, pageToken: page });
    found = found.concat(res.messages || []);
    page = res.nextPageToken;
  } while (page && found.length < 400);
  return found;
}

function readMessage(id) {
  var m = Gmail.Users.Messages.get('me', id, { format: 'full' });
  var header = function (name) {
    var h = m.payload.headers.filter(function (x) { return x.name.toLowerCase() === name; })[0];
    return h ? h.value : '';
  };
  var plain = findPart(m.payload, 'text/plain');
  var html = plain ? '' : findPart(m.payload, 'text/html');
  return {
    subject: header('subject'),
    receivedAt: new Date(Number(m.internalDate)),
    text: plain || htmlToText(html),
    // Anyone can write "Airbnb" in the sender line. Gmail records whether it was true.
    genuine: /^mx\.google\.com;/.test(header('authentication-results')) &&
      /dmarc=pass[^;]*header\.from=([a-z0-9-]+\.)*airbnb\.com\b/i.test(header('authentication-results')),
  };
}

function findPart(part, type) {
  if (part.mimeType === type && part.body && part.body.data) {
    var data = part.body.data;
    var bytes = typeof data === 'string' ? Utilities.base64DecodeWebSafe(data) : data;
    return Utilities.newBlob(bytes).getDataAsString('UTF-8');
  }
  return (part.parts || []).reduce(function (text, p) { return text || findPart(p, type); }, '');
}

function htmlToText(html) {
  return html.replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, ' ').replace(/<(br|\/p|\/div|\/td|\/tr|\/h\d)[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/[ \t]+/g, ' ').replace(/\n\s+/g, '\n');
}
