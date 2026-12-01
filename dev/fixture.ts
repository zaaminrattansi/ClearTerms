/**
 * A fictional policy used by the dev harness and the eval smoke test.
 * Written for this project; not copied from any real company.
 */
export const FIXTURE_TITLE = 'Terms of Service – Driftwood Notes';
export const FIXTURE_URL = 'https://driftwood.example/terms';

export const FIXTURE_SECTIONS: [string, string[]][] = [
  [
    '1. Accepting these terms',
    [
      'By creating an account or using Driftwood Notes ("the Service") you agree to these Terms and to our Privacy Policy.',
      'We may update these Terms at any time. Changes take effect when posted, and your continued use of the Service means you accept them.',
    ],
  ],
  [
    '2. Your content',
    [
      'You keep ownership of the notes, images, and files you upload ("Your Content").',
      'You grant Driftwood a worldwide, royalty-free, perpetual, irrevocable license to use, copy, modify, and distribute Your Content for any purpose, including promoting the Service.',
      'We may use Your Content, including private notes, to train and improve our machine learning models.',
    ],
  ],
  [
    '3. Subscriptions and billing',
    [
      'Paid plans renew automatically at the end of each billing period at the then-current price until you cancel.',
      'To cancel, you must contact support by email at least 14 days before your renewal date. All fees are non-refundable, including for partial billing periods.',
    ],
  ],
  [
    '4. Privacy and data',
    [
      'We collect your name, email address, device identifiers, and usage data.',
      'We may share personal information with advertising and analytics partners, who may combine it with other information they hold about you.',
      'We do not sell your personal information for money.',
      'You may opt out of personalized advertising at any time under Settings → Privacy → Ad preferences.',
      'If you delete your account, we delete your notes within 30 days, but we may retain backups and usage data for up to 3 years.',
    ],
  ],
  [
    '5. Disputes',
    [
      'Any dispute arising from these Terms will be resolved by binding individual arbitration, and you waive any right to participate in a class action or jury trial.',
      'You may opt out of arbitration by emailing optout@driftwood.example within 30 days of first accepting these Terms.',
      'These Terms are governed by the laws of the Cayman Islands.',
    ],
  ],
  [
    '6. Termination and liability',
    [
      'We may suspend or terminate your account at any time, for any reason, without notice.',
      'To the maximum extent permitted by law, our total liability to you is limited to the greater of $10 or the amount you paid us in the past month.',
      'We use industry-standard encryption to protect your data in transit and at rest.',
    ],
  ],
];

/** What a good analysis of the fixture should flag, by category. Used by the eval smoke test. */
export const FIXTURE_EXPECTED = [
  'unilateral_changes',
  'content_license',
  'ai_training',
  'auto_renewal',
  'refunds',
  'data_sharing',
  'data_retention',
  'arbitration',
  'jurisdiction',
  'termination',
  'liability',
] as const;
