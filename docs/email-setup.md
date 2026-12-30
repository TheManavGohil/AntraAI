# Gmail SMTP for local testing

The AI provider and SMTP are independent. These steps activate delivery of this app's sign-in codes.

1. Choose the Gmail account that will send the codes. It may be your existing Gmail account or a separate test sender.
2. Enable **2-Step Verification** for that account in [Google Account security settings](https://myaccount.google.com/security).
3. Open [App passwords](https://myaccount.google.com/apppasswords), create one named **AntraAI local**, and copy the generated app password. Google requires 2-Step Verification for this option; some managed accounts or protection settings restrict its availability. See [Google's instructions](https://support.google.com/accounts/answer/185833?hl=en).
4. Update the existing SMTP fields in the project's private `.env` file. Replace every placeholder below. `SMTP_PASS` is the generated app password with display spaces removed, and `SMTP_FROM` should use that same sender address.

```dotenv
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_SECURE=true
SMTP_USER=your-sender@gmail.com
SMTP_PASS=your-generated-app-password
SMTP_FROM="AntraAI <your-sender@gmail.com>"
```

These settings use Gmail's authenticated SMTP service over SSL. Port 587 is also supported with `SMTP_SECURE=false` for STARTTLS. [Google SMTP settings](https://knowledge.workspace.google.com/admin/gmail/send-email-from-a-printer-scanner-or-app)

5. Run the connection check from the project directory:

```bash
npm run check:smtp
```

It verifies connection/TLS/authentication and sends no message. Keep the app password in `.env`, not in chat.

6. Restart the running Node server (`Ctrl+C`, then `npm run dev`). Open [the local app](http://localhost:3000), sign out if needed, and request a code for an email address you control. Confirm delivery in Inbox or Spam and finish signing in.

Once SMTP is enabled, sign-in codes are sent by email instead of printed in the terminal. A successful connection check alone does not confirm inbox delivery.

If verification reports `EAUTH`/535, confirm the full sender address and regenerate an app password if necessary. For connection errors, recheck the host, the port/TLS pairing, and network access. The app uses Nodemailer's normal certificate verification.
