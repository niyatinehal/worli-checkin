# Airbnb emails → bookings

A Google Apps Script in the Worli Cottage Gmail reads Airbnb's booking emails every 10 minutes and adds them to the dashboard. It can read mail but not send, change or delete it, and it passes on booking details only.

The files in `samples/` are made up. Run `preview` on real emails before relying on this.

## Set up
1. Signed in as the Worli Cottage Gmail, open https://script.google.com and choose **New project**.
2. In **Project Settings**, tick **Show "appsscript.json" manifest file in editor**.
3. In the editor, replace the contents of `appsscript.json` and `Code.gs` with `appsscript.json` and `Code.js` from this folder. Add a script file named `parse` and paste in `parse.js`.
4. Save, choose **preview** in the toolbar and press **Run**. Google asks for permission; because this is your own script it warns that the app isn't verified: **Advanced → Go to project**.
5. Read the log. Each booking email should show the right name, code, dates and guests. Nothing is saved yet.
6. Only once that is right: **Project Settings → Script Properties**, add
   - `IMPORT_URL` = `https://<project-ref>.supabase.co/functions/v1/import-booking`
   - `IMPORT_SECRET` = the value in `supabase/functions/.env`
7. Choose **start** and press **Run**. To pause, run **stop**.

If an email can't be read, the dashboard says so. If the import itself fails, Google emails the account.

Test the reader: `node gmail/test.js`
