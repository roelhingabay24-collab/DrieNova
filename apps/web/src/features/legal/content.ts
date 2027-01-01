/**
 * DrieNova public policies and information pages.
 *
 * The owner publishes these policies as their own (decision 2026-12-19, without a lawyer's review). They come
 * into force automatically once every OPERATOR detail below is filled in (no "[…]" left); until then each page
 * shows a "not yet in force" notice. A lawyer can still review them later; see docs/legal/owner-checklist.md. The basis, the open questions and
 * the 2026-12-14 audit are in docs/legal/compliance-assessment.md and docs/legal/content-audit.md.
 *
 * Positioning (owner, 2026-12-19): DrieNova is an educational website for recorded video tutorials only. Do not
 * describe it as coaching or mentorship, and do not mention the member community (switched off).
 *
 * Identity rule (owner, 2026-12-19): DrieNova is the only public identity. No personal name, address,
 * location, founder names, social handles or third-party branding: the pages say "run by an individual"
 * and, once the owner sets one, give a contact email.
 *
 * Every statement about access, renewal, refunds and payments must match the database:
 * - plan periods: `plans.duration_days`; days left are always kept: a renewal starts when the current period ends, and
 *   another plan starts at once with the days left added to it (private.next_membership_period);
 * - course purchases: entitlements with no end date;
 * - checkout window: `manual_order_ttl_hours` (shown on the checkout page);
 * - refunds: admin_record_manual_refund ends the access bought with that payment (private.revoke_order).
 *
 * Fill in OPERATOR.email once; every page reads from it. Until then it shows in brackets, so it stays
 * visibly missing instead of being invented.
 */
export const OPERATOR = {
  brand: 'DrieNova',
  /** The one contact for support, refunds and privacy requests, set aside for now (owner, 2026-12-19).
   *  Put the address here when ready, e.g. 'help@example.com'; the policies then come into force. */
  email: '',
} as const;

/** True once the contact email is set: the policies are then in force. */
export const OPERATOR_COMPLETE = OPERATOR.email !== '';

/** How the pages refer to the contact email while it is not yet set. */
const contact = OPERATOR.email || 'our contact email (published here soon)';

/** Our own service promise (owner, 2026-12-19). Keep it achievable: the policies quote it. */
export const REPLY_TIME = '1 working day';

/** Each published change, newest first. Add a line whenever a policy changes in substance. */
export const LEGAL_CHANGES: { date: string; change: string }[] = [
  { date: '2027-01-02', change: 'Membership: when you move to another plan, the days you have left are added to it. Members can answer trading questions, so the privacy policy now lists those answers. Payments: plans can have a sale price that ends on a stated date.' },
  { date: '2026-12-19', change: 'DrieNova now offers recorded video tutorials only, and the policies were rewritten to match: the tutorial access agreement replaces the earlier agreement, and features that are no longer offered were removed. Reply times, a complaints path and payment records were added; the invoice wording was corrected.' },
  { date: '2026-12-14', change: 'Policies split into membership and access, payments, and refunds; educational disclaimer and intellectual property policy added.' },
];

export const LEGAL_UPDATED = '2027-01-02';

export type LegalSection = { heading: string; paragraphs?: string[]; list?: string[]; after?: string[] };
export type LegalDoc = { title: string; summary: string; draft: boolean; sections: LegalSection[] };

const o = OPERATOR;

/** Seller identity required for online sales to consumers (Internet Transactions Act, RA 11967). */
export const businessInfo: LegalSection = {
  heading: 'Who runs DrieNova',
  list: [
    `${o.brand} is run by an individual who shares trading video tutorials. It is not a company.`,
    ...(o.email ? [`Email: ${o.email}`] : []),
  ],
};

const noAdvice = `${o.brand} provides trading education through recorded video tutorials. It is not a broker, an investment company, a fund manager or a licensed investment adviser, and it does not guarantee profits or returns.`;

export const legalDocs: Record<string, LegalDoc> = {
  terms: {
    title: 'Terms and conditions',
    summary: 'The agreement between you and DrieNova when you activate an account, join or pay for access.',
    draft: !OPERATOR_COMPLETE,
    sections: [
      { heading: 'About these terms', paragraphs: [
        `These terms are an agreement between you and ${o.brand} (“we”, “us”). ${noAdvice}`,
        'By creating an account or paying for access, you also agree to the policies these terms refer to: membership and access, payments, refunds and cancellation, the tutorial access agreement, privacy, intellectual property, the trading risk disclosure and the educational disclaimer. If you do not agree, do not use DrieNova.',
      ] },
      businessInfo,
      { heading: 'Who may join', list: [
        'You are at least 18 years old and able to enter into a binding contract.',
        'You created your account with your own email address and confirmed it, or DrieNova set the account up for you.',
        'You give accurate information and keep it up to date.',
        'You use the account yourself. One person per account; do not share your sign-in details.',
      ] },
      { heading: 'Education, not investment advice', paragraphs: [
        'Everything on DrieNova is general education and the sharing of trading experience. It does not consider your objectives, finances or needs, and it is not a recommendation to buy or sell anything. See the trading risk disclosure and the educational disclaimer.',
        'We never ask you to send us money to trade or invest for you, we do not manage accounts or funds, and we never ask for your broker or exchange password. Anyone who claims otherwise in our name is not acting for us. Please report it.',
      ] },
      { heading: 'Purchases and access', paragraphs: [
        'The price, what is included and how long access lasts are shown before you pay. Access starts when we verify your payment. Memberships last for the number of days shown and never renew automatically. Courses bought on their own have no end date. The details are in the membership and access policy, the payment policy and the refund and cancellation policy.',
      ] },
      { heading: 'Your account', list: [
        'Keep your Google Account and any two-step verification device secure.',
        'Tell us at once if you think someone else has used your account.',
        'You are responsible for what is done through your account.',
      ] },
      { heading: 'Content', paragraphs: [
        'Our materials are protected and licensed to you for personal study only; see the intellectual property policy.',
      ] },
      { heading: 'Suspension and termination', paragraphs: [
        'We may suspend or end access for a serious or repeated breach of these terms, such as sharing paid content or account details, or misusing DrieNova to solicit money from others. If we end access without a breach by you, the refund and cancellation policy and applicable law decide any refund.',
      ] },
      { heading: 'Changes to the service', paragraphs: [
        'We may update, replace or retire lessons, videos and features to keep the material accurate. If we stop offering something you have paid for, or close DrieNova, we will tell you in advance and provide any remedy the refund and cancellation policy or the law requires.',
      ] },
      { heading: 'Availability', paragraphs: [
        'We aim to keep DrieNova available, but it may be interrupted for maintenance, provider outages or events outside our control. If a problem caused by us prevents access and cannot reasonably be fixed, see the refund and cancellation policy.',
      ] },
      { heading: 'Liability', paragraphs: [
        'You make your own trading decisions and are responsible for their results. To the extent the law allows, we are not liable for trading losses or for indirect or consequential loss. Nothing in these terms limits liability for fraud, bad faith or gross negligence, or any right you have under Philippine consumer law that cannot be waived.',
      ] },
      { heading: 'Changes to these terms', paragraphs: [
        'We may update these terms. We will post the new version here with its date and tell members about material changes before they take effect. A change does not reduce access you have already paid for, unless the law requires it.',
      ] },
      { heading: 'Law and disputes', paragraphs: [
        `These terms are governed by the laws of the Philippines. Please contact us first so we can try to resolve any concern; we reply within ${REPLY_TIME}. If you are not satisfied, you may complain to the Department of Trade and Industry (consumer matters) or the National Privacy Commission (personal data). Otherwise, disputes go to the proper courts of the Philippines.`,
      ] },
    ],
  },

  membership: {
    title: 'Membership and access policy',
    summary: 'How accounts, memberships, access periods, renewals and expiry work.',
    draft: !OPERATOR_COMPLETE,
    sections: [
      { heading: 'Your account', paragraphs: [
        'You sign in with your Google Account. Your DrieNova account is created the first time you do. An account is for one person and cannot be sold or transferred.',
      ] },
      { heading: 'What you can buy', list: [
        'A membership plan: access to membership video tutorials, the chart library, the trading questions and any courses the plan lists, for the number of days shown on the plan.',
        'A course on its own: the course’s lessons, with no end date.',
      ], after: ['What each plan or course includes is shown on its page and at checkout before you pay.'] },
      { heading: 'When access starts', paragraphs: [
        'Access starts when we verify your payment, not when you send it. Payments are checked by hand, so allow time for review. You can see the status of each payment in your account.',
      ] },
      { heading: 'Membership period and renewal', list: [
        'A membership lasts for the number of days shown on the plan, counted from the moment your payment is verified.',
        'Memberships never renew automatically and nothing is deducted from your account. To continue, make a new payment.',
        'If you renew while your membership is still active, the new period starts when the current one ends, so no days are lost.',
        'If you move to another plan while your membership is still active, the new plan starts when your payment is verified and the days you have left are added to it.',
      ] },
      { heading: 'When a membership ends', paragraphs: [
        'When the period ends, the membership features lock: membership videos, the chart library, the trading questions and courses included only through the plan. Your account stays open, courses you bought separately stay available, and you can renew at any time. Your account shows when your membership ends.',
      ] },
      { heading: 'Courses you buy', paragraphs: [
        'A course bought on its own has no end date. It stays available while DrieNova offers it; if we ever retire it, the terms explain how we tell you and what remedy applies.',
      ] },
      { heading: 'Account rules', list: [
        'One person per account. Sharing an account or its content can lead to suspension.',
        'We may suspend access for a serious or repeated breach of the terms.',
        'Promotional codes apply only as stated, and only when entered before payment.',
      ] },
      { heading: 'Cancelling', paragraphs: [
        'You do not need to cancel anything: simply do not renew, and your membership ends when its period ends. Refunds are covered by the refund and cancellation policy.',
      ] },
    ],
  },

  payments: {
    title: 'Payment policy',
    summary: 'How to pay for DrieNova and how payments are verified.',
    draft: !OPERATOR_COMPLETE,
    sections: [
      { heading: 'Payment method', paragraphs: [
        `All purchases are paid only by direct bank or e-wallet transfer to ${o.brand}’s official accounts, using the account details or the official QR code shown on the checkout page in DrieNova.`,
        'You start every payment yourself from your own banking or e-wallet app. We do not use a payment gateway, do not handle card details, do not deduct funds automatically and do not charge recurring payments.',
      ] },
      { heading: 'Pay only through your checkout page', paragraphs: [
        'Pay only to the accounts shown on your DrieNova checkout page. We will never ask you to pay to an account sent by chat, email or social media. If that happens, do not pay; report it to us.',
      ] },
      { heading: 'Prices', paragraphs: [
        'Prices are in Philippine pesos and shown before you pay, including any promotional discount. The amount to send is the total on your checkout page. You pay any fee your bank or e-wallet charges for the transfer.',
      ] },
      { heading: 'Payment confirmation', paragraphs: [
        'After paying, upload your receipt (PNG, JPG, WebP or PDF, up to 1 MB) and reference number on the checkout page. Every payment is checked by hand against our account records, and access starts once it is confirmed. Your account keeps a record of each verified payment: the amount, the date and what it paid for.',
        'A checkout stays open for the time shown on the checkout page. If it expires, start a new checkout; do not pay against an expired one.',
      ] },
      { heading: 'If a payment cannot be confirmed', paragraphs: [
        'If the receipt does not match a payment we received, your checkout page shows it as not verified, with the reason, so you can send a clearer proof or contact us. Keep your payment code and transaction reference until access opens.',
      ] },
      { heading: 'Before you pay', paragraphs: [
        'Check the plan or course, how long access lasts, the total amount, the account details and these policies. Refunds are covered by the refund and cancellation policy.',
      ] },
    ],
  },

  refunds: {
    title: 'Refund and cancellation policy',
    summary: 'When a payment can be refunded, how to cancel, and how to ask for a refund.',
    draft: !OPERATOR_COMPLETE,
    sections: [
      { heading: 'Before you pay', paragraphs: [
        'You can leave a checkout at any time before paying. An unpaid checkout simply expires; nothing is charged.',
      ] },
      { heading: 'After you pay, before it is verified', paragraphs: [
        `If you paid by mistake, or paid twice, email ${contact} with your payment code before access opens. If we received the money, it is handled as a refund below.`,
      ] },
      { heading: 'Cancelling a membership', paragraphs: [
        'Memberships never renew automatically, so there is nothing to cancel: your access ends when the period you paid for ends.',
      ] },
      { heading: 'No refunds for change of mind', paragraphs: [
        'Once a payment is verified and the course or membership is available as described, it is not refundable for reasons such as:',
      ], list: [
        'Change of mind after purchase.',
        'Not using the courses or membership benefits.',
        'Personal circumstances or scheduling conflicts.',
        'Dissatisfaction with personal trading results.',
        'Not finishing lessons before a membership period ends.',
      ] },
      { heading: 'When a refund or other remedy applies', paragraphs: ['A refund, or another fair remedy such as extended access, applies to:'], list: [
        'Duplicate or erroneous payments.',
        'Failure to provide what you paid for.',
        'Material differences between what was described and what was delivered.',
        'Technical problems caused by us that prevent access and cannot reasonably be fixed.',
        'Unauthorized transactions, after investigation and as the law provides.',
        'Any other case where the law requires a remedy.',
      ] },
      { heading: 'How to ask for a refund', paragraphs: [
        `Email ${contact} with your payment code or transaction reference and the reason. We reply within ${REPLY_TIME}, and our decision says when an approved refund will be sent. Approved refunds are sent by bank or e-wallet transfer, normally to the account the payment came from.`,
      ] },
      { heading: 'What a refund changes', paragraphs: [
        'When a refund is approved, the access bought with that payment ends. A refund of a membership renewal ends only that renewal’s period.',
      ] },
      { heading: 'Your consumer rights', paragraphs: [
        'Nothing in this policy excludes, restricts or waives any mandatory consumer right or remedy under Philippine law.',
      ] },
    ],
  },

  access: {
    title: 'Tutorial access agreement',
    summary: 'What is and is not included when you pay for a DrieNova plan or course.',
    draft: !OPERATOR_COMPLETE,
    sections: [
      { heading: 'The parties', paragraphs: [
        `This agreement is between you (the member) and ${o.brand}. It applies to each plan or course you pay for, together with the terms and conditions.`,
      ] },
      { heading: 'What is included', paragraphs: ['Depending on the plan or course, as described on its page:'], list: [
        'Recorded video tutorials and lessons.',
        'The chart library: annotated charts from the lessons.',
      ], after: ['Only what is listed above is included. There are no live or one-to-one sessions.'] },
      { heading: 'What is not included', list: [
        'Personal guidance on, or reviews of, your own trades.',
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
        'Follow the terms and conditions.',
      ] },
      { heading: 'Independence and disclosures', paragraphs: [
        `${o.brand} acts independently, not as an employee or agent of any broker, exchange or platform. If ${o.brand} has a referral, affiliate or other paid relationship with a platform mentioned in the content, it is disclosed where it is mentioned.`,
        'DrieNova’s instructor may hold or trade instruments discussed in the content. Lessons may use trades the instructor has taken as examples.',
      ] },
      { heading: 'Confidentiality', paragraphs: [
        'Keep course material within DrieNova. Do not share it, or your sign-in details, with anyone else.',
      ] },
      { heading: 'Ending the agreement', paragraphs: [
        'You may stop at any time by not renewing; access continues until your period ends. We may end it for a serious breach, as set out in the terms. Anything that by its nature should continue, such as confidentiality and content ownership, continues after it ends.',
      ] },
    ],
  },

  privacy: {
    title: 'Privacy policy',
    summary: 'What personal information DrieNova collects, why, who processes it, and your rights under the Data Privacy Act of 2012.',
    draft: !OPERATOR_COMPLETE,
    sections: [
      { heading: 'Who is responsible', paragraphs: [
        `${o.brand} is run by an individual, who is responsible for your personal information (the personal information controller) and handles privacy requests. Contact: ${contact}.`,
      ] },
      { heading: 'What we collect', list: [
        'Invitation requests, if you sent one before the request form closed: your name, email and the details you give about your experience.',
        'Account: the name, email address, profile picture link and account identifier Google sends us when you sign in, your display name and, if you turn it on, your two-step verification factor. We never receive your Google password. Accounts made before Google sign-in may also have a username and a password, stored only in hashed form by our authentication provider.',
        'Membership: your orders, payments, access periods, lesson and video progress, and certificates.',
        'Questions: the answers you choose in the trading questions, so you can see your results. We also count how many people answered each question correctly.',
        'Payment proof: the receipt image or PDF you upload, the reference number, amount, date paid and the account you paid to. Receipts can show your name and part of your account number.',
        'Comments: any comments, replies or reports you posted while DrieNova’s member comments were available. The feature is switched off; existing comments are kept as described below.',
        'Technical: sign-in records, and security and error logs kept by our hosting providers.',
      ] },
      { heading: 'Cookies and local storage', paragraphs: [
        'We do not use advertising, analytics or tracking cookies. Your browser’s local storage keeps your sign-in session and your light or dark theme choice so the site works. Clearing your browser data signs you out and resets the theme.',
      ] },
      { heading: 'Why we use it', list: [
        'To provide the service you paid for: accounts, access and lessons (performance of a contract).',
        'To review invitation requests already sent to us (steps you ask for before entering a contract).',
        'To verify payments and keep the records that tax and accounting law require (legal obligation).',
        'To keep the service secure and prevent fraud and abuse (legitimate interests).',
        'To send service messages about your account, orders and changes to these policies.',
      ], after: ['We do not sell your personal information, and we do not use it for marketing without your consent.'] },
      { heading: 'Who processes it for us', paragraphs: [
        'We use providers that process data on our behalf under their own security and data-processing terms. Some of them store or process data outside the Philippines:',
      ], list: [
        'Supabase: database, sign-in and file storage, including uploaded receipts.',
        'Cloudflare: delivering the website.',
      ], after: ['We share information with authorities only when the law requires it.'] },
      { heading: 'Who can see it', list: [
        'Your receipts and payment details: only you and DrieNova staff who verify payments.',
        'Your display name: shown only inside your own account.',
        'Staff access requires two-step verification, and staff actions are logged.',
      ] },
      { heading: 'How long we keep it', list: [
        'Account data and any past comments: while your account is open, and for a reasonable period after it closes to handle disputes, unless you ask us to delete it sooner where the law allows.',
        'Orders and payment proofs: for the period tax and accounting law requires.',
        'Declined invitation requests: only as long as needed to review them.',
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
      ], after: [`To use these rights, email ${contact}. We reply within ${REPLY_TIME}; we may need to confirm your identity first.`] },
      { heading: 'Security', paragraphs: [
        'Data is encrypted in transit. Database access is restricted by row-level rules, receipts and lesson media are stored privately, and staff must use two-step verification. No system is perfectly secure. If a breach affects you, we will notify you and the National Privacy Commission where the law requires.',
      ] },
      { heading: 'Age', paragraphs: ['DrieNova is for people aged 18 and over. We do not knowingly collect information from minors.'] },
      { heading: 'Changes', paragraphs: ['We will post any update here with its date, and tell members about material changes.'] },
    ],
  },

  ip: {
    title: 'Intellectual property policy',
    summary: 'Who owns DrieNova’s content, what you may do with it, and how to report misuse.',
    draft: !OPERATOR_COMPLETE,
    sections: [
      { heading: 'Our content', paragraphs: [
        `Courses, videos, charts, the chart library, certificates, text, design and the ${o.brand} name and logo belong to ${o.brand} or its licensors and are protected by the Intellectual Property Code of the Philippines.`,
      ] },
      { heading: 'What you may do', paragraphs: [
        'While you have access, you may view the content and download charts offered for download, for your own personal study.',
      ] },
      { heading: 'What you may not do', list: [
        'Record, copy, share, resell, publish or stream the content, in whole or in part.',
        'Remove or crop the DrieNova watermark from charts or other materials.',
        'Repost lesson examples or charts as your own calls or signals.',
        'Use the DrieNova name or logo in a way that suggests we endorse you or your service.',
      ] },
      { heading: 'Reporting misuse', paragraphs: [
        `If you see DrieNova content shared outside the platform, or believe something on DrieNova infringes your rights, email ${contact} with the link and details. Sharing paid content can lead to suspension under the terms.`,
      ] },
    ],
  },

  risk: {
    title: 'Trading risk disclosure',
    summary: 'Please read this before joining, paying, or acting on anything you learn here.',
    draft: !OPERATOR_COMPLETE,
    sections: [
      { heading: 'Trading can lose you money', paragraphs: [
        'Trading forex, contracts for difference, futures, options, crypto-assets, stocks and other instruments carries a high risk of loss. Leveraged products can lose you more than you put in, and quickly. Trading is not suitable for everyone.',
      ] },
      { heading: 'No guarantees', list: [
        'No result is promised or guaranteed.',
        'Past examples or results do not predict future results.',
        'Examples and charts may be simplified or chosen to teach a point.',
        'Markets can gap, move fast or be unavailable, so stops and plans may not work as expected.',
      ] },
      { heading: 'Examples in lessons', paragraphs: [
        'Examples in lessons show the instructor’s own analysis at the time. They are for learning, may be wrong or out of date when you watch them, and are not instructions or signals to copy.',
      ] },
      { heading: 'Your broker and platform', paragraphs: [
        'We do not hold your money and do not choose your broker. Some platforms are not authorized to offer services in the Philippines; the Securities and Exchange Commission publishes advisories about them. Check a platform’s status before you use it.',
      ] },
      { heading: 'Your decisions', paragraphs: ['Every trade you make is your own decision and your own responsibility. Only risk money you can afford to lose. See also the educational disclaimer.'] },
    ],
  },

  disclaimer: {
    title: 'Educational disclaimer',
    summary: 'What DrieNova’s video tutorials and charts are, and what they are not.',
    draft: !OPERATOR_COMPLETE,
    sections: [
      { heading: 'Education only', paragraphs: [
        `${noAdvice} Video tutorials, lessons and charts are general education and the sharing of experience.`,
      ] },
      { heading: 'Not personal advice', paragraphs: [
        'Nothing on DrieNova considers your objectives, finances or needs, and nothing is a recommendation to buy, sell or hold any instrument. Consider getting advice from a licensed professional before you invest or trade.',
      ] },
      { heading: 'No promised results', paragraphs: [
        'We do not promise income, profits or a particular level of skill. How much you learn, and any trading result, depends on you and on the market.',
      ] },
      { heading: 'Illustrations and samples', paragraphs: [
        'Charts, prices and product screens shown in marketing are labelled as illustrations or sample content. They are not live trades or results.',
      ] },
      { heading: 'Accuracy', paragraphs: [
        'We work to keep the material accurate, but markets and rules change. Information may be incomplete or out of date when you read it.',
      ] },
    ],
  },
};

/** Older links keep working. */
export const legalAliases: Record<string, string> = { 'refund-policy': 'refunds', cookies: 'privacy', disclaimers: 'disclaimer', mentorship: 'access', community: 'terms' };

export const legalNav: { doc: string; label: string }[] = [
  { doc: 'terms', label: 'Terms' },
  { doc: 'membership', label: 'Membership and access' },
  { doc: 'payments', label: 'Payments' },
  { doc: 'refunds', label: 'Refunds and cancellation' },
  { doc: 'access', label: 'Tutorial access agreement' },
  { doc: 'privacy', label: 'Privacy' },
  { doc: 'ip', label: 'Intellectual property' },
  { doc: 'risk', label: 'Risk disclosure' },
  { doc: 'disclaimer', label: 'Educational disclaimer' },
];

/* ------------------------------------------------------------------ information pages */

export const infoDocs: Record<'about' | 'contact', LegalDoc> = {
  about: {
    title: 'About DrieNova',
    summary: 'Trading education through recorded video tutorials.',
    draft: false,
    sections: [
      { heading: 'What DrieNova is', paragraphs: [
        'DrieNova teaches price action, market structure and risk through short recorded video tutorials and a chart library of annotated examples.',
      ] },
      { heading: 'What DrieNova is not', paragraphs: [
        `${noAdvice} We do not manage money, sell signals or ask members for their account passwords.`,
      ] },
      { heading: 'How we teach', list: [
        'Risk first: every idea starts with where it is wrong, and what that would cost.',
        'Honest examples: lessons show losing trades as well as winning ones.',
        'Learn to read the market yourself: there is nothing to copy and no promised return.',
      ] },
      { heading: 'How joining works', paragraphs: [
        'Sign in with your Google account; your DrieNova account is created the first time. You choose a course or a membership and pay by bank or e-wallet transfer; access opens once the payment is verified. Nothing renews automatically.',
      ] },
    ],
  },
  contact: {
    title: 'Contact and support',
    summary: 'How to reach DrieNova about your account, a payment, a refund or your personal data.',
    draft: false,
    sections: [
      { heading: 'Email', paragraphs: [
        `Write to ${contact}. We reply within ${REPLY_TIME}, in order of receipt.`,
      ] },
      { heading: 'Help us help you faster', list: [
        'Payments and refunds: include your payment code or transaction reference. You can find it on your checkout page and in your account.',
        'Account or sign-in problems: include your username or email address. Never send your password.',
        'Privacy requests: say which right you want to use; we may need to confirm your identity first.',
      ] },
      { heading: 'If you are not satisfied', paragraphs: [
        'Reply to our answer and say what is still wrong; we review it again. You can also complain to the Department of Trade and Industry about a purchase, or to the National Privacy Commission about your personal data.',
      ] },
      { heading: 'Protect yourself from scams', paragraphs: [
        'DrieNova will never ask you to pay to an account sent by chat, email or social media, to send money for trading, or to share a password or recovery phrase. If someone does, do not pay or reply; report it to us.',
      ] },
      businessInfo,
    ],
  },
};

export const companyNav: { to: string; label: string }[] = [
  { to: '/about', label: 'About' },
  { to: '/faq', label: 'FAQ' },
  { to: '/contact', label: 'Contact and support' },
];
