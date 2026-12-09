# Connect the temporary Gmail sender

The dashboard already supports guest lists, selection, custom messages, previews, and Gmail drafts. Direct sending is deliberately disabled until the owner authorizes this Google sender. No Gmail password is collected by the app.

1. Sign into `mrtequilashotofficial@gmail.com` at Google, then open https://script.new.
2. Name the project **Rimari Email Sender**. Replace the contents of `Code.gs` with this folder's `Code.gs`.
3. In **Project Settings**, add Script Properties named `EMAIL_FROM` (the Gmail address) and `BRIDGE_SECRET` (the private key from the handoff file; do not paste it into a chat or commit it).
4. Show the manifest in Project Settings and use this folder's `appsscript.json`. It requests outbound email and the executing user's email address; it does not request access to read the inbox.
5. Run `authorizeSender` from the editor. Review Google's permissions and authorize as the sender account. This checks the account and remaining quota; it sends no email.
6. Choose **Deploy → New Deployment → Web App**. Execute as **Me**, with access **Anyone**. The public endpoint still requires the private bridge secret for every send request. Copy its `/exec` URL.
7. In the Rimari Cloudflare Pages production project, set encrypted `EMAIL_BRIDGE_URL` to that URL, `EMAIL_BRIDGE_SECRET` to the same private key, and `EMAIL_FROM` to the Gmail address. Redeploy from main.
8. The dashboard changes from **Gmail Draft Mode** to **Dashboard Sending**. Review and explicitly send an email only after choosing the intended real recipients. Do not use real event guests for testing.

Google applies recipient quotas; the platform sends batches of ten and pauses when the account's remaining quota is exhausted. Campaigns retain the original message and recipients for resume. Duplicate confirmations reuse delivery IDs. An uncertain Google delivery is marked for review rather than blindly resent. No campaign resumes automatically, and drafts prepared for Gmail are never marked as sent by the dashboard.

Every directly sent message has an individual unsubscribe link. Future-update campaigns require recorded opt-in; older contacts are not assumed to have consented. Event thank-you campaigns use selected survey guests. Unsubscribed guests are excluded from both.

To switch to Rimari's own email later, deploy the same sender under their Google account, generate a new bridge key, and update the Cloudflare sender URL/key/address. The sender must match the executing Google account; changing only the display name cannot change the real From address.

References:
- https://developers.google.com/apps-script/reference/mail/mail-app
- https://developers.google.com/apps-script/guides/services/quotas
- https://developers.google.com/apps-script/guides/web
