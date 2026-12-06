/**
 * DrieNova legal documents, shown at /legal/:doc.
 *
 * DRAFTS: written 2026-12-06 from the owner's operating model and policy text. They are not legal
 * advice, and are not in force until a Philippine lawyer has reviewed them and `draft` is removed.
 * The basis and the open questions are in docs/legal/compliance-assessment.md.
 *
 * Fill in OPERATOR once; every document reads from it. Bracketed values show on the page as they are.
 */
export const OPERATOR = {
  /** The individual who runs DrieNova, as on their government ID and BIR registration. */
  name: '[Owner’s full legal name]',
  /** Brand. If this differs from the owner's true name, register it with DTI as a business name. */
  brand: 'DrieNova',
  /** Business address on the BIR Certificate of Registration and mayor's permit. */
  address: '[Business address], Philippines',
  /** Support and refund requests, privacy requests (until a separate address is set up). */
  email: '[support email address]',
  /** Data Protection Officer: the owner may designate themself. */
  dpo: '[Name of Data Protection Officer]',
  /** City whose courts the terms name, if the lawyer keeps a venue clause. */
  venue: '[City]',
} as const;

export const LEGAL_UPDATED = '2026-12-06';

export type LegalSection = { heading: string; paragraphs?: string[]; list?: string[]; after?: string[] };
export type LegalDoc = { title: string; summary: string; draft: boolean; sections: LegalSection[] };

const o = OPERATOR;
const operatorLine = `${o.brand} is operated by ${o.name}, an individual based in the Philippines (“we”, “us”), at ${o.address}. Contact: ${o.email}.`;

export const legalDocs: Record<string, LegalDoc> = {
  terms: {
    title: 'Terms of service',
    summary: 'The rules for using DrieNova, a private, invitation-only trading mentorship and education community.',
    draft: true,
    sections: [
      { heading: 'Who we are', paragraphs: [
        operatorLine,
        `${o.brand} is a private mentorship and educational community. We share knowledge, tutorials, our own trading journal and market observations, and run community discussions. We are not a broker, an investment company, a fund manager or a licensed investment adviser.`,
      ] },
      { heading: 'Agreement', paragraphs: [
        'By creating an account or paying for access, you agree to these terms and to the documents they refer to: the mentorship agreement, the payment and refund policy, the privacy policy, the trading risk disclosure and the community guidelines. If you do not agree, do not use DrieNova.',
      ] },
      { heading: 'Invitation-only membership', paragraphs: [
        'Membership is by invitation. We may decline or withdraw an invitation, or decline an application, before you have paid. An invitation is personal and may not be sold or transferred.',
      ] },
      { heading: 'Who may join', list: [
        'You are at least 18 years old and able to enter into a binding contract.',
        'You give accurate information and keep it up to date.',
        'You use the account yourself. One person per account; do not share your login.',
      ] },
      { heading: 'Education, not investment advice', paragraphs: [
        'Everything on DrieNova is general education and the sharing of personal experience. It does not take into account your objectives, finances or needs, and it is not a recommendation to buy or sell anything.',
        'We never ask you to send us money to trade or invest for you, we do not manage accounts or funds, we do not ask for your broker or exchange login, and we do not promise or guarantee any return. Anyone who claims otherwise in our name is not acting for us. Report it to us.',
      ] },
      { heading: 'Fees and access', paragraphs: [
        'The price, what is included and the access period are shown before you pay. Access starts when we verify your payment and ends when the access period ends. Nothing renews automatically. Payments and refunds are covered by the payment and refund policy.',
      ] },
      { heading: 'Your account', list: [
        'Keep your password and any two-step verification device secure.',
        'Tell us at once if you think someone else has used your account.',
        'You are responsible for what is done through your account.',
      ] },
      { heading: 'Our content', paragraphs: [
        'Courses, videos, journal posts, charts and other materials belong to us or our licensors and are protected by the Intellectual Property Code of the Philippines. You may view them for your own learning while you have access.',
      ], list: [
        'Do not record, download, copy, share, resell or publish them, in whole or in part.',
        'Do not repost journal entries or market observations as your own calls or signals.',
      ] },
      { heading: 'Community', paragraphs: [
        'Your posts must follow the community guidelines. You keep ownership of what you post, and you allow us to display it to members and to moderate it.',
      ] },
      { heading: 'Suspension and termination', paragraphs: [
        'We may suspend or end access for a serious or repeated breach of these terms or the community guidelines, such as sharing paid content, harassment, or soliciting investments from members. Where we end access without a breach by you, the payment and refund policy and applicable law decide any refund.',
      ] },
      { heading: 'Availability', paragraphs: [
        'We aim to keep DrieNova available, but it may be interrupted for maintenance, provider outages or events outside our control. If an issue caused by us prevents access and cannot reasonably be fixed, see the payment and refund policy.',
      ] },
      { heading: 'Liability', paragraphs: [
        'You make your own trading decisions and are responsible for their results. To the extent the law allows, we are not liable for trading losses or for indirect or consequential loss. Nothing in these terms limits liability for fraud, bad faith or gross negligence, or any right you have under Philippine consumer law that cannot be waived.',
      ] },
      { heading: 'Changes', paragraphs: [
        'We may update these terms. We will post the new version here with its date, and tell members of material changes before they take effect. A change does not affect access you have already paid for, unless the law requires it.',
      ] },
      { heading: 'Law and disputes', paragraphs: [
        `These terms are governed by the laws of the Philippines. Please contact us first so we can try to resolve any concern. Otherwise, disputes go to the proper courts of ${o.venue}, without prejudice to any right you have to bring a complaint before a government agency.`,
      ] },
    ],
  },

  mentorship: {
    title: 'Mentorship agreement',
    summary: 'What you receive when you pay for a mentorship plan or course, and what is not included.',
    draft: true,
    sections: [
      { heading: 'The parties', paragraphs: [
        `This agreement is between you (the member) and ${o.name}, who runs ${o.brand} as an independent mentor (the mentor). It applies to each mentorship plan or course you pay for, together with the terms of service.`,
      ] },
      { heading: 'What is included', paragraphs: ['Depending on the plan or course you choose, as described on its page:'], list: [
        'Courses and video tutorials for the access period.',
        'The mentor’s trading journal and market observations, posted for learning.',
        'Private community discussions.',
        'Mentorship or coaching, where the plan says so, in the format and amount it describes.',
      ] },
      { heading: 'What is not included', list: [
        'Managing your money, account or portfolio, or trading for you.',
        'Holding or pooling member funds, or any investment scheme.',
        'Personalised recommendations on what you should buy or sell.',
        'Copy-trading or trade signals meant to be followed without your own analysis.',
        'Guaranteed profits, income or results of any kind.',
        'Tax, legal or financial-planning advice.',
      ] },
      { heading: 'Your responsibilities', list: [
        'Make your own decisions, and only risk money you can afford to lose.',
        'Choose your broker or platform yourself, and check that it is allowed to operate where you live.',
        'Never share your trading-account passwords with anyone, including us.',
        'Follow the terms of service and community guidelines.',
      ] },
      { heading: 'Fees and access period', paragraphs: [
        'The fee and the access period are shown before you pay. Your access period starts when your payment is verified. Access does not renew automatically: to continue, make a new payment. Payments and refunds follow the payment and refund policy.',
      ] },
      { heading: 'Independence and disclosures', paragraphs: [
        'The mentor acts independently, not as an employee or agent of any broker, exchange or platform. If the mentor has a referral, affiliate or other paid relationship with a platform mentioned in the content, it will be disclosed where it is mentioned.',
        'The mentor may hold or trade instruments discussed in the content. The journal shows the mentor’s own reasoning and may include trades the mentor has taken.',
      ] },
      { heading: 'Confidentiality', paragraphs: [
        'Keep course material and community discussions within DrieNova. Do not share other members’ names, posts, screenshots or personal details outside the community.',
      ] },
      { heading: 'Ending the agreement', paragraphs: [
        'You may stop at any time by not renewing; access continues until your period ends. The mentor may end it for a serious breach, as set out in the terms of service. Anything that by its nature should continue, such as confidentiality and content ownership, continues after it ends.',
      ] },
    ],
  },

  payments: {
    title: 'Payment and refund policy',
    summary: 'How to pay, how payments are verified, and when refunds or other remedies apply.',
    draft: true,
    sections: [
      { heading: 'Payment method', paragraphs: [
        `All purchases and memberships are paid only by direct bank or e-wallet transfer to ${o.brand}’s official accounts, using the account details or the official QR code shown on the checkout page in DrieNova.`,
        'You start every payment yourself from your own banking or e-wallet app. We do not use a payment gateway, do not store card details, do not deduct funds automatically and do not charge recurring payments.',
        'Pay only to accounts shown on your DrieNova checkout page. We will never ask you to pay to an account sent by chat, email or social media. If that happens, do not pay; report it to us.',
      ] },
      { heading: 'Payment confirmation', paragraphs: [
        'Every payment is checked by hand against our account records. After paying, upload your receipt and reference number on the checkout page. Access to the course or membership starts once the payment is confirmed. We issue an invoice for each verified payment.',
        'A pending order stays open for the time shown on the checkout page. If it expires, start a new order; do not pay against an expired order.',
      ] },
      { heading: 'Membership renewal', paragraphs: [
        'Memberships do not renew automatically. To extend, make a new payment. Access remains available until the end of the period you paid for, unless it is ended lawfully, for example for a serious breach of the terms of service.',
      ] },
      { heading: 'Customer responsibility', paragraphs: [
        'Before paying, check the course or membership, its duration, the total amount, the payment details and these policies.',
      ] },
      { heading: 'Change of mind', paragraphs: [
        'Once a payment has been verified and the purchased content or membership has been made available as described, payments are not refundable for reasons such as:',
      ], list: [
        'Change of mind after purchase.',
        'Not using available courses or membership benefits.',
        'Personal circumstances or scheduling conflicts.',
        'Dissatisfaction with personal trading results.',
        'Not completing lessons before the disclosed access period ends.',
      ] },
      { heading: 'When a refund or other remedy applies', paragraphs: ['A refund or another appropriate remedy, such as extended access, may be provided for:'], list: [
        'Duplicate or erroneous payments.',
        'Failure to provide the purchased service.',
        'Material differences between what was advertised and what was delivered.',
        'Technical issues caused by us that prevent access and cannot reasonably be resolved.',
        'Unauthorized transactions, subject to investigation and applicable law.',
        'Any other case where a remedy is required by law.',
      ] },
      { heading: 'How to request a refund', paragraphs: [
        `Email ${o.email} with your payment code or transaction reference and the reason for the request. We will reply within a reasonable time. Approved refunds are sent back by bank or e-wallet transfer, normally to the account the payment came from. If a refund is approved, access bought with that payment ends.`,
      ] },
      { heading: 'Your consumer rights', paragraphs: [
        'Nothing in this policy excludes, restricts or waives any mandatory consumer right or remedy under Philippine law.',
      ] },
    ],
  },

  privacy: {
    title: 'Privacy policy',
    summary: 'What personal information DrieNova collects, why, who processes it, and your rights under the Data Privacy Act of 2012.',
    draft: true,
    sections: [
      { heading: 'Who is responsible', paragraphs: [
        `${o.name}, operating ${o.brand}, is the personal information controller for this service. Data Protection Officer: ${o.dpo}, ${o.email}.`,
      ] },
      { heading: 'What we collect', list: [
        'Account: email address, display name, password (stored only in hashed form by our authentication provider) and, if you turn it on, your two-step verification factor.',
        'Membership: your orders, payments, access periods and lesson progress.',
        'Payment proof: the receipt image or PDF you upload, the reference number, amount, date paid and the account you paid to. Receipts can show your name and part of your account number.',
        'Community: your posts, comments, reactions, reports and blocks.',
        'Technical: sign-in records, and security and error logs kept by our hosting providers.',
      ], after: ['We do not use advertising or analytics trackers. Your browser stores your sign-in session and your light or dark theme choice.'] },
      { heading: 'Why we use it', list: [
        'To provide the service you paid for: accounts, access, lessons and the community (performance of a contract).',
        'To verify payments, issue invoices and keep records required by tax law (legal obligation).',
        'To keep the service secure, prevent fraud and abuse, and moderate the community (legitimate interests).',
        'To send service messages about your account, orders and changes to these policies.',
      ], after: ['We do not sell your personal information, and we do not use it for marketing without your consent.'] },
      { heading: 'Who processes it for us', paragraphs: [
        'We use providers that process data on our behalf under their own security and data-processing terms. Some of them store or process data outside the Philippines:',
      ], list: [
        'Supabase: database, sign-in and file storage, including uploaded receipts.',
        'Cloudflare: delivering the website.',
      ], after: ['We share information with authorities only when the law requires it.'] },
      { heading: 'Who can see it', list: [
        'Your receipts and payment details: only you and DrieNova admins who verify payments.',
        'Your display name, posts and comments: other members.',
        'Admin access requires two-step verification, and admin actions are logged.',
      ] },
      { heading: 'How long we keep it', list: [
        'Account and community data: while your account is open, and for a reasonable period after it closes to handle disputes, unless you ask us to delete it sooner where the law allows.',
        'Orders, payment proofs and invoices: for the period tax and accounting law requires.',
        'Security logs: for the period our hosting providers keep them.',
      ] },
      { heading: 'Your rights', paragraphs: ['Under the Data Privacy Act of 2012 (Republic Act No. 10173), you have the right to:'], list: [
        'Be informed about how your personal information is processed.',
        'Access your personal information.',
        'Object to processing, where the law allows.',
        'Have inaccurate information corrected.',
        'Have your information erased or blocked, where the law allows.',
        'Data portability.',
        'Claim damages, and file a complaint with the National Privacy Commission.',
      ], after: [`To use these rights, email ${o.email}. We may need to confirm your identity first.`] },
      { heading: 'Security', paragraphs: [
        'Data is encrypted in transit. Database access is restricted by row-level rules, receipts and lesson media are stored privately, and admins must use two-step verification. No system is perfectly secure. If a breach affects you, we will notify you and the National Privacy Commission where the law requires.',
      ] },
      { heading: 'Age', paragraphs: ['DrieNova is for people aged 18 and over. We do not knowingly collect information from minors.'] },
      { heading: 'Changes', paragraphs: ['We will post any update here with its date, and tell members about material changes.'] },
    ],
  },

  risk: {
    title: 'Trading risk disclosure',
    summary: 'Please read this before joining, paying, or acting on anything you learn here.',
    draft: true,
    sections: [
      { heading: 'Trading can lose you money', paragraphs: [
        'Trading forex, contracts for difference, futures, options, crypto-assets, stocks and other instruments carries a high risk of loss. Leveraged products can lose you more than you put in, and quickly. Trading is not suitable for everyone.',
      ] },
      { heading: 'Education only', paragraphs: [
        `${o.brand} provides general education and shares one trader’s personal experience. It is not investment, financial, tax or legal advice, and it does not consider your situation. Do your own research, and consider getting advice from a licensed professional.`,
      ] },
      { heading: 'No guarantees', list: [
        'No result is promised or guaranteed.',
        'Past journal entries, results or testimonials do not predict future results.',
        'Examples and charts may be simplified or chosen to teach a point.',
        'Markets can gap, move fast or be unavailable, so stops and plans may not work as expected.',
      ] },
      { heading: 'Journal and market observations', paragraphs: [
        'Journal posts show the mentor’s own analysis at the time of writing. They may be late, wrong or out of date when you read them, and the mentor may already have entered, changed or closed a position. They are not instructions or signals to copy.',
      ] },
      { heading: 'Your broker and platform', paragraphs: [
        'We do not hold your money and do not choose your broker. Some platforms are not authorized to offer services in the Philippines; the Securities and Exchange Commission publishes advisories about them. Check a platform’s status before you use it.',
      ] },
      { heading: 'Your decisions', paragraphs: ['Every trade you make is your own decision and your own responsibility. Only risk money you can afford to lose.'] },
    ],
  },

  community: {
    title: 'Community guidelines',
    summary: 'How members are expected to behave in DrieNova’s private community.',
    draft: true,
    sections: [
      { heading: 'Be respectful', list: [
        'No harassment, threats, hate speech, or personal attacks.',
        'Disagree with ideas, not people.',
        'No sexual, violent or illegal content.',
      ] },
      { heading: 'Keep money out of the community', list: [
        'Do not offer to trade, invest or manage money for other members, or ask them to send you funds.',
        'Do not promote investment schemes, pooled funds, “guaranteed” returns or recruitment programs.',
        'Do not sell signals, accounts, courses or services, or post referral links, without our written permission.',
        'Never ask for, or share, trading-account or wallet passwords and recovery phrases.',
      ] },
      { heading: 'Share honestly', list: [
        'Present your trades and results honestly. Do not exaggerate or fake results.',
        'Say clearly when something is your opinion. Do not tell others what they “should” buy or sell.',
        'Disclose any interest you have in an instrument, platform or service you mention.',
      ] },
      { heading: 'Protect privacy and content', list: [
        'Do not share other members’ personal information, posts or screenshots outside DrieNova.',
        'Do not post your own sensitive data, such as full account numbers or ID documents.',
        'Do not record, copy or redistribute paid content.',
      ] },
      { heading: 'Reports and moderation', paragraphs: [
        'Use the report button for posts that break these rules. Admins may hide or remove content, issue warnings, or suspend or end access for serious or repeated breaches. Admin actions are logged.',
      ] },
    ],
  },
};

/** Older links (/legal/refunds) open the combined payment and refund policy. */
export const legalAliases: Record<string, string> = { refunds: 'payments' };

export const legalNav: { doc: string; label: string }[] = [
  { doc: 'terms', label: 'Terms' },
  { doc: 'mentorship', label: 'Mentorship agreement' },
  { doc: 'payments', label: 'Payments and refunds' },
  { doc: 'privacy', label: 'Privacy' },
  { doc: 'risk', label: 'Risk disclosure' },
  { doc: 'community', label: 'Community guidelines' },
];
