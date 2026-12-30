import { createMailTransport } from "../server/email.mjs";

if (!process.env.SMTP_HOST) {
  console.error(
    "SMTP is not configured. Add the SMTP settings described in docs/email-setup.md.",
  );
  process.exitCode = 1;
} else {
  const transport = createMailTransport();
  try {
    await transport.verify();
    console.log(
      "SMTP connection and authentication verified. No email was sent. Test delivery by requesting a sign-in code in the app.",
    );
  } catch (error) {
    console.error(
      "SMTP verification failed:",
      error.code || "CONNECTION_ERROR",
      error.responseCode || "",
    );
    console.error(
      error.code === "EAUTH"
        ? "Check the sender address and app password. A normal Gmail password will not work."
        : "Check the SMTP host, port, TLS setting, and server network access.",
    );
    process.exitCode = 1;
  } finally {
    transport.close();
  }
}
