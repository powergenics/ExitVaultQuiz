const express = require('express');
const cors = require('cors');
const { Resend } = require('resend');

const app = express();
const PORT = process.env.PORT || 8080;
const RESEND_API_KEY = process.env.RESEND_API_KEY;
const ADVISOR_EMAIL = process.env.ADVISOR_EMAIL || 'thomas@addisonsa.com';
const FROM_EMAIL = process.env.FROM_EMAIL || 'noreply@exitvault.addisonsa.com';

// Booking link used in emails. Update here if the calendar changes.
const CALENDAR_URL = 'https://calendar.app.google/aEGL7BzgQApZxAh78';

// In-memory code store — { email: { code, expires, attempts } }
// Note: resets on every deploy; in-flight codes become invalid. Acceptable at this volume.
const codeStore = new Map();

app.use(cors({
  origin: [
    // Addison Advisory (current)
    'https://addisonadviso1.wpenginepowered.com',
    'https://addisonsa.com',
    'https://www.addisonsa.com',
    // Legacy properties (keep functional during transition / internal use)
    'https://exitvault.addisonsa.com',
    'https://exitvault.app',
    'https://addisonos.com',
    'https://www.addisonos.com',
    // Local development
    'http://localhost:3000',
    'http://127.0.0.1:5500'
  ]
}));
app.use(express.json());

// ── SHARED EMAIL PIECES (Addison Advisory brand: midnight / azure) ──
const BRAND = {
  midnight: '#000B26',
  navy: '#16304F',
  azure: '#008EC4',
  azureTint: '#9BD6EE',
  paper: '#F8FAFC',
  text: '#26303B',
  steel: '#59687A'
};

const emailFooter = `
  <tr><td style="padding:20px 32px;border-top:1px solid #dddddd;text-align:center;background:#f5f5f5;">
    <p style="margin:0 0 4px;font-family:Arial,sans-serif;font-size:12px;font-weight:700;color:${BRAND.navy};">Thomas Addison &nbsp;&middot;&nbsp; CEPA &nbsp;&middot;&nbsp; Duke MBA</p>
    <p style="margin:0 0 4px;font-family:Arial,sans-serif;font-size:11px;color:#777777;">
      <a href="https://addisonsa.com" style="color:${BRAND.navy};text-decoration:underline;">addisonsa.com</a>
      &nbsp;&middot;&nbsp; 804-248-1010
    </p>
    <p style="margin:8px 0 0;font-family:Arial,sans-serif;font-size:10px;color:#aaaaaa;">
      Addison Advisory LLC &nbsp;&middot;&nbsp; Richmond, Virginia<br>
      You received this because you completed the Addison Advisory operations assessment.<br>
      To unsubscribe reply with "unsubscribe" in the subject line.
    </p>
  </td></tr>`;

const headerBar = (subtitle) => `
  <tr><td style="background:${BRAND.midnight};padding:22px 32px;">
    <p style="margin:0;font-family:Arial,sans-serif;font-size:19px;font-weight:800;letter-spacing:0.08em;color:#ffffff;">
      ADDISON <span style="color:${BRAND.azure};">ADVISORY</span>
    </p>
    <p style="margin:5px 0 0;font-family:Arial,sans-serif;font-size:10px;letter-spacing:0.2em;text-transform:uppercase;color:${BRAND.azureTint};">${subtitle}</p>
  </td></tr>
  <tr><td style="background:${BRAND.azure};height:3px;font-size:0;line-height:0;">&nbsp;</td></tr>`;

// ── HEALTH CHECK ──────────────────────
app.get('/', (req, res) => {
  res.json({ status: 'Addison Advisory API running', timestamp: new Date().toISOString() });
});

// ── SEND VERIFICATION CODE ──────────────────────
app.post('/api/send-code', async (req, res) => {
  const { firstName, lastName, email, phone } = req.body;

  if (!email || !firstName) {
    return res.status(400).json({ error: 'Name and email are required.' });
  }

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }

  // Rate limiting — max 3 codes per email per hour
  const existing = codeStore.get(email.toLowerCase());
  if (existing && existing.attempts >= 3 && Date.now() < existing.expires) {
    return res.status(429).json({ error: 'Too many attempts. Please try again in an hour.' });
  }

  const code = Math.floor(100000 + Math.random() * 900000).toString();
  const expires = Date.now() + (15 * 60 * 1000); // 15 minutes

  codeStore.set(email.toLowerCase(), {
    code,
    expires,
    attempts: (existing?.attempts || 0) + 1,
    firstName,
    lastName,
    phone
  });

  try {
    const resend = new Resend(RESEND_API_KEY);

    await resend.emails.send({
      from: `Thomas Addison <${FROM_EMAIL}>`,
      to: email,
      subject: 'Your Addison Advisory verification code',
      html: `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:${BRAND.paper};font-family:Arial,sans-serif;">
<table width="100%" cellpadding="0" cellspacing="0" style="background:${BRAND.paper};padding:32px 16px;">
<tr><td align="center">
<table width="560" cellpadding="0" cellspacing="0" style="background:#ffffff;border:1px solid #dde3e8;">
  ${headerBar('Free Operations Assessment')}
  <tr><td style="padding:28px 32px 8px;">
    <p style="margin:0 0 14px;font-family:Arial,sans-serif;font-size:16px;color:${BRAND.text};">Hello ${firstName},</p>
    <p style="margin:0 0 24px;font-family:Arial,sans-serif;font-size:14px;color:${BRAND.steel};line-height:1.7;">
      Here is your verification code for the operations assessment. It expires in 15 minutes.
    </p>
  </td></tr>
  <tr><td style="padding:0 32px 28px;" align="center">
    <table width="100%" cellpadding="0" cellspacing="0">
      <tr><td align="center" style="background:${BRAND.paper};border:1px solid ${BRAND.azure};padding:24px;">
        <p style="margin:0 0 10px;font-family:Arial,sans-serif;font-size:10px;letter-spacing:0.22em;text-transform:uppercase;color:${BRAND.steel};">Your verification code</p>
        <p style="margin:0;font-family:'Courier New',monospace;font-size:40px;font-weight:700;color:${BRAND.navy};letter-spacing:0.25em;">${code}</p>
      </td></tr>
    </table>
  </td></tr>
  <tr><td style="padding:0 32px 28px;">
    <p style="margin:0;font-family:Arial,sans-serif;font-size:12px;font-style:italic;color:#999999;line-height:1.6;">
      If you did not request this code, you can safely ignore this email — someone may have entered your address by mistake.
    </p>
  </td></tr>
  ${emailFooter}
</table>
</td></tr>
</table>
</body></html>`
    });

    res.json({ success: true, message: 'Verification code sent.' });

  } catch (err) {
    console.error('Send code error:', err);
    res.status(500).json({ error: 'Failed to send verification email. Please try again.' });
  }
});

// ── VERIFY CODE ──────────────────────
app.post('/api/verify-code', (req, res) => {
  const { email, code } = req.body;

  if (!email || !code) {
    return res.status(400).json({ error: 'Email and code are required.' });
  }

  const stored = codeStore.get(email.toLowerCase());

  if (!stored) {
    return res.status(400).json({ error: 'No verification code found. Please request a new one.' });
  }

  if (Date.now() > stored.expires) {
    codeStore.delete(email.toLowerCase());
    return res.status(400).json({ error: 'Verification code has expired. Please request a new one.' });
  }

  if (stored.code !== code.trim()) {
    return res.status(400).json({ error: 'Incorrect code. Please check your email and try again.' });
  }

  stored.verified = true;
  codeStore.set(email.toLowerCase(), stored);

  res.json({ success: true, message: 'Email verified.' });
});

// ── SUBMIT RESULTS ──────────────────────
app.post('/api/submit-results', async (req, res) => {
  const {
    firstName, lastName, email, phone,
    personalScore, financialScore, quadrant,
    situationalAnswers, openText
  } = req.body;

  // Verify email was confirmed
  const stored = codeStore.get(email?.toLowerCase());
  if (!stored?.verified) {
    return res.status(403).json({ error: 'Email not verified.' });
  }

  // Tier mapping — the trades assessment sends Q1/Q2/Q4
  const tierNames = {
    Q1: 'Running on Memory',
    Q2: 'Outgrowing the Tools',
    Q3: 'In Transition',
    Q4: 'Platform-Ready'
  };

  const tierDescriptions = {
    Q1: 'Your results show a business running on talent, hustle, and tribal knowledge — and it works, until it doesn\'t. The ceiling you\'re feeling is a systems problem, and systems problems are solvable. The highest-impact next step is getting the truth about the business out of spreadsheets and people\'s heads and into one operating platform.',
    Q2: 'Your results show a real business with real momentum — and systems that didn\'t keep up. Processes that worked at half this size are straining, and the owner is still the final word on too much. You\'re two or three gaps away from an operation that runs like a machine, and closing them before the next busy season is the play.',
    Q3: 'Your results show a business in transition — partial systems, partial documentation, and an owner still carrying more than they should. The path forward is connecting what exists into one platform the whole company trusts.',
    Q4: 'Your results show strong operational muscle — the business can run without you for stretches and your team has systems to work from. The remaining upside is connection and automation: one integrated platform, follow-up and matching that run themselves, and an operation documented as the asset it is.'
  };

  const tierName = tierNames[quadrant] || quadrant;
  const fullName = `${firstName} ${lastName}`.trim();
  const phoneDisplay = phone || 'Not provided';
  const details = Array.isArray(situationalAnswers) ? situationalAnswers : [];

  const scoreBoxes = `
    <table width="100%" cellpadding="0" cellspacing="0">
      <tr>
        <td width="48%" style="background:#f5f7f9;border:1px solid #dde3e8;padding:12px;text-align:center;">
          <p style="margin:0 0 4px;font-family:Arial,sans-serif;font-size:10px;color:${BRAND.steel};text-transform:uppercase;letter-spacing:0.1em;">Operations Readiness</p>
          <p style="margin:0;font-family:Arial,sans-serif;font-size:28px;font-weight:700;color:${BRAND.navy};">${personalScore}<span style="font-size:14px;color:#999999;">/18</span></p>
          <p style="margin:4px 0 0;font-family:Arial,sans-serif;font-size:10px;color:#999999;">People &amp; Leadership + Systems &amp; Technology</p>
        </td>
        <td width="4%">&nbsp;</td>
        <td width="48%" style="background:#f5f7f9;border:1px solid #dde3e8;padding:12px;text-align:center;">
          <p style="margin:0 0 4px;font-family:Arial,sans-serif;font-size:10px;color:${BRAND.steel};text-transform:uppercase;letter-spacing:0.1em;">Money &amp; Growth</p>
          <p style="margin:0;font-family:Arial,sans-serif;font-size:28px;font-weight:700;color:${BRAND.navy};">${financialScore}<span style="font-size:14px;color:#999999;">/6</span></p>
          <p style="margin:4px 0 0;font-family:Arial,sans-serif;font-size:10px;color:#999999;">Matching, visibility &amp; forecasting</p>
        </td>
      </tr>
    </table>`;

  try {
    const resend = new Resend(RESEND_API_KEY);

    // ── EMAIL 1: Lead notification to advisor ──
    await resend.emails.send({
      from: `Thomas Addison <${FROM_EMAIL}>`,
      to: ADVISOR_EMAIL,
      subject: `New Assessment Lead — ${fullName} — ${tierName}`,
      html: `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#ffffff;font-family:Arial,sans-serif;color:${BRAND.text};">
<table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff;border:1px solid #dde3e8;margin:20px auto;">
  ${headerBar('New Lead — Operations Assessment')}
  <tr><td style="background:${BRAND.navy};padding:12px 32px;">
    <p style="margin:0;font-family:Arial,sans-serif;font-size:11px;font-weight:700;letter-spacing:0.15em;text-transform:uppercase;color:#ffffff;">Tier: ${tierName}</p>
  </td></tr>
  <tr><td style="padding:24px 32px;border-bottom:1px solid #eeeeee;">
    <p style="margin:0 0 4px;font-family:Arial,sans-serif;font-size:10px;letter-spacing:0.15em;text-transform:uppercase;color:#999999;">Contact</p>
    <p style="margin:0 0 4px;font-family:Arial,sans-serif;font-size:18px;font-weight:700;">${fullName}</p>
    <p style="margin:0 0 4px;font-family:Arial,sans-serif;font-size:14px;color:${BRAND.navy};">${email}</p>
    <p style="margin:0;font-family:Arial,sans-serif;font-size:14px;color:#555555;">${phoneDisplay}</p>
  </td></tr>
  <tr><td style="padding:24px 32px;border-bottom:1px solid #eeeeee;">
    <p style="margin:0 0 12px;font-family:Arial,sans-serif;font-size:10px;letter-spacing:0.15em;text-transform:uppercase;color:#999999;">Scores</p>
    ${scoreBoxes}
  </td></tr>
  <tr><td style="padding:24px 32px;border-bottom:1px solid #eeeeee;">
    <p style="margin:0 0 12px;font-family:Arial,sans-serif;font-size:10px;letter-spacing:0.15em;text-transform:uppercase;color:#999999;">Assessment Details</p>
    ${details.map(item => `<p style="margin:0 0 8px;font-family:Arial,sans-serif;font-size:14px;color:#333333;">${item || ''}</p>`).join('')}
    ${openText ? `<p style="margin:8px 0 0;font-family:Arial,sans-serif;font-size:14px;color:#333333;">${openText}</p>` : ''}
  </td></tr>
  <tr><td style="padding:24px 32px;text-align:center;background:#f9f9f9;">
    <p style="margin:0 0 12px;font-family:Arial,sans-serif;font-size:14px;color:#333333;">Follow up with ${firstName}:</p>
    <p style="margin:0 0 8px;font-size:15px;font-weight:700;">
      <a href="${CALENDAR_URL}" style="color:${BRAND.navy};text-decoration:underline;font-family:Arial,sans-serif;">Open the calendar</a>
    </p>
    <p style="margin:0;font-family:Arial,sans-serif;font-size:12px;color:#777777;">Or reply to this email — it goes directly to ${email}</p>
  </td></tr>
  <tr><td style="padding:14px 32px;background:#f5f5f5;border-top:1px solid #dddddd;text-align:center;">
    <p style="margin:0;font-family:Arial,sans-serif;font-size:11px;color:#999999;">Addison Advisory &nbsp;&middot;&nbsp; addisonsa.com</p>
  </td></tr>
</table>
</td></tr></table>
</body></html>`
    });

    // ── EMAIL 2: Results to the owner ──
    await resend.emails.send({
      from: `Thomas Addison <${FROM_EMAIL}>`,
      to: email,
      replyTo: ADVISOR_EMAIL,
      subject: `Your Operations Assessment Results — ${tierName}`,
      html: `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#ffffff;font-family:Arial,sans-serif;color:${BRAND.text};">
<table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff;border:1px solid #dde3e8;margin:20px auto;">
  ${headerBar('Your Operations Assessment Results')}
  <tr><td style="background:${BRAND.navy};padding:12px 32px;">
    <p style="margin:0;font-family:Arial,sans-serif;font-size:11px;font-weight:700;letter-spacing:0.15em;text-transform:uppercase;color:#ffffff;">Your result: ${tierName}</p>
  </td></tr>
  <tr><td style="padding:24px 32px;border-bottom:1px solid #eeeeee;">
    <p style="margin:0 0 8px;font-family:Arial,sans-serif;font-size:16px;">Hello ${firstName},</p>
    <p style="margin:0;font-family:Arial,sans-serif;font-size:14px;color:#444444;line-height:1.7;">${tierDescriptions[quadrant] || ''}</p>
  </td></tr>
  <tr><td style="padding:24px 32px;border-bottom:1px solid #eeeeee;">
    <p style="margin:0 0 12px;font-family:Arial,sans-serif;font-size:10px;letter-spacing:0.15em;text-transform:uppercase;color:#999999;">Your Scores</p>
    ${scoreBoxes}
  </td></tr>
  <tr><td style="padding:24px 32px;border-bottom:1px solid #eeeeee;background:#f9f9f9;">
    <p style="margin:0 0 8px;font-family:Arial,sans-serif;font-size:10px;letter-spacing:0.15em;text-transform:uppercase;color:#999999;">Your Next Step</p>
    <p style="margin:0 0 16px;font-family:Arial,sans-serif;font-size:14px;color:#333333;line-height:1.7;">
      A free, no-obligation 30-minute call with Thomas Addison to talk through what your results mean and what to fix first. An honest read — and if we're not a fit, I'll tell you.
    </p>
    <p style="margin:0 0 12px;font-family:Arial,sans-serif;font-size:15px;">
      <a href="${CALENDAR_URL}" target="_blank" style="color:${BRAND.navy};font-weight:700;text-decoration:underline;">Book your free 30-minute call</a>
    </p>
    <p style="margin:0;font-family:Arial,sans-serif;font-size:12px;color:#777777;">Or simply reply to this email and I will be in touch.</p>
  </td></tr>
  ${emailFooter}
</table>
</td></tr></table>
</body></html>`
    });

    // Clean up verified code
    codeStore.delete(email.toLowerCase());

    res.json({ success: true, message: 'Results submitted and emails sent.' });

  } catch (err) {
    console.error('Submit results error:', err);
    res.status(500).json({ error: 'Failed to send results emails. Please try again.' });
  }
});

// ── START ──────────────────────────────
app.listen(PORT, () => {
  console.log(`Addison Advisory API running on port ${PORT}`);
});
