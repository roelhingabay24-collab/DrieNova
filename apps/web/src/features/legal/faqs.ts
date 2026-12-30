/**
 * Frequently asked questions, shared by the landing page (the `landing` items) and /faq (all items).
 * Keep every answer consistent with the policies in ./content.ts and with how the app works.
 */
export type Faq = { q: string; a: string; link?: { to: string; label: string }; /** The short version on the landing page. */ landing?: { q: string; a: string }; pricing?: boolean };

export const FAQS: Faq[] = [
  { landing: { q: 'Who is it for?', a: 'Traders in the Philippines who want to understand price action and risk properly.' }, q: 'Who is DrieNova for?', a: 'Traders in the Philippines who want to understand price action and risk properly, from beginners with the basics to traders who want a structured way to study.' },
  { landing: { q: 'Why by invitation?', a: 'An administrator sets up your account. Use the temporary password they give you to sign in and choose your own password.' }, q: 'Why is membership by invitation?', a: 'An administrator sets up your account. Use the temporary password they give you to sign in and choose your own password.' },
  { landing: { q: 'Is this a signal service?', a: 'No. DrieNova is education. We do not manage money or promise returns.' }, q: 'Is this financial advice or a signal service?', a: 'No. DrieNova is education. Video tutorials show the instructor’s reasoning for learning, not instructions to copy. We do not manage money, hold funds, or promise returns.', link: { to: '/legal/disclaimer', label: 'Educational disclaimer' } },
  { pricing: true, q: 'How do I pay?', a: 'By direct bank or e-wallet transfer to the accounts shown on your checkout page, including their QR codes. You upload your receipt, and access opens once the payment is verified. Nothing is charged automatically.', link: { to: '/legal/payments', label: 'Payment policy' } },
  { pricing: true, q: 'How long does verification take?', a: 'Payments are checked by hand against our account records, so allow some time. Your checkout page shows the status, and the reason if a receipt could not be verified.' },
  { pricing: true, q: 'How long does a membership last?', a: 'For the number of days shown on the plan, counted from when your payment is verified. Your account shows the end date.', link: { to: '/legal/membership', label: 'Membership and access policy' } },
  { pricing: true, q: 'Does my membership renew automatically?', a: 'No. Nothing renews or is deducted automatically. To continue, make a new payment. If you renew early, the new period starts when the current one ends, so no days are lost.' },
  { pricing: true, q: 'What happens when my membership ends?', a: 'Membership videos, the chart library and plan courses lock. Your account stays open, courses you bought separately stay available, and you can renew at any time.' },
  { q: 'Do courses expire?', a: 'A course bought on its own has no end date. Courses included in a membership are available while the membership is active.' },
  { pricing: true, q: 'Can I get a refund?', a: 'Payments are not refundable for change of mind once access is given. Refunds or other remedies apply in cases such as duplicate payments or services not delivered.', link: { to: '/legal/refunds', label: 'Refund and cancellation policy' } },
  { pricing: true, q: 'How do I cancel?', a: 'There is nothing to cancel: memberships do not renew, so access simply ends when the period you paid for ends.' },
  { q: 'Can I share my account?', a: 'No. Accounts are for one person, and sharing an account or paid content can lead to suspension.' },
  { q: 'Do you recommend brokers?', a: 'No. You choose your own broker and should check that it is allowed to operate where you live. Any paid relationship with a platform is disclosed where it is mentioned.' },
  { q: 'How do I contact support?', a: 'Email us with your payment code or username. Never send your password.', link: { to: '/contact', label: 'Contact and support' } },
];
