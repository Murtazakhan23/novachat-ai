import nodemailer from 'nodemailer'

const port = Number(process.env.SMTP_PORT || 587)
const transport = process.env.SMTP_HOST
  ? nodemailer.createTransport({ host: process.env.SMTP_HOST, port, secure: port === 465, auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } })
  : null

// Without SMTP settings the email is printed in the server console (handy for local development).
export async function sendMail(to, subject, text) {
  if (!transport) { console.log(`\n[mail - SMTP not configured]\nTo: ${to}\nSubject: ${subject}\n${text}\n`); return }
  await transport.sendMail({ from: process.env.MAIL_FROM || process.env.SMTP_USER, to, subject, text })
}
