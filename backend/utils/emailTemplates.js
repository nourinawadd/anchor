// The HTML of the emails people get from Anchor. mailer.js sends them.
//
// Emails are not web pages, so this file keeps to what mail apps support:
// - The day look is inline on every element, because some apps drop <style>.
//   <style> only adds the gradient, the night look and the small-phone sizes.
// - Pictures are PNGs from backend/public/email, served by app.js at /email.
//   Mail apps can't show SVGs or files from the app bundle.
// - Mail apps keep copies of pictures. To change one, save it under a new name.

const PUBLIC_URL = (process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || 'https://focus-ecosystem.onrender.com').replace(/\/+$/, '');
const pic = (name) => `${PUBLIC_URL}/email/${name}.png`;

const FONT = "Rubik,-apple-system,'Segoe UI',Roboto,Arial,sans-serif";

const NIGHT = `
    .back { background-color: #1E2639 !important; }
    .page { background-color: #222B43 !important; background-image: radial-gradient(420px 380px at 100% 0%, #415176, rgba(65,81,118,0) 76%), radial-gradient(420px 420px at 0% 90%, #3A3B5E, rgba(58,59,94,0) 76%), linear-gradient(#263049, #1E2639) !important; }
    .card { background-color: #2C364F !important; border-color: #BCC7DC !important; }
    .ink { color: #EDF0F7 !important; }
    .muted { color: #C6CDDC !important; }
    .link { color: #C3D3F2 !important; }
    .digit { background-color: #37435F !important; border-color: #BCC7DC !important; color: #EDF0F7 !important; box-shadow: 2px 2px 0 rgba(139,160,200,.38) !important; }
    .button { background-color: #AFC4EA !important; border-color: #BCC7DC !important; color: #1C2030 !important; box-shadow: 3px 3px 0 rgba(139,160,200,.38) !important; }
    .day { display: none !important; }
    .night { display: inline-block !important; }
    .night-wide { display: block !important; }`;

// Everything around the words: the page, the logo, the card and the water.
function layout({ title, align, body }) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light dark">
  <meta name="supported-color-schemes" content="light dark">
  <meta name="format-detection" content="telephone=no, date=no, address=no, email=no">
  <title>${title}</title>
  <!--[if !mso]><!-->
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Rubik:wght@300;400;500&amp;display=swap">
  <!--<![endif]-->
  <style>
    .page { background-image: radial-gradient(420px 380px at 100% 0%, #CBBDF7, rgba(203,189,247,0) 76%), radial-gradient(420px 420px at 0% 70%, #A9C7FC, rgba(169,199,252,0) 76%), linear-gradient(#E2EBFE, #E8E6FC); }
    @media (max-width: 349px) {
      .digit { width: 36px !important; margin-right: 4px !important; }
      .digit-last { margin-right: 0 !important; }
    }
    @media (prefers-color-scheme: dark) {${NIGHT}
    }
  </style>
</head>
<body class="back" style="margin:0;padding:0;background-color:#E5ECFD;">
<table role="presentation" class="page" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#E5ECFD" style="width:100%;background-color:#E5ECFD;">
<tr><td align="center" style="padding:26px 16px 30px;font-family:${FONT};">
  <div style="margin:0 0 18px;font-size:20px;line-height:34px;text-align:center;">
    <img class="day" src="${pic('logo-day')}" width="34" height="34" alt="" style="display:inline-block;width:34px;height:34px;border:0;vertical-align:middle;"><!--[if !mso]><!--><img class="night" src="${pic('logo-night')}" width="34" height="34" alt="" style="display:none;width:34px;height:34px;border:0;vertical-align:middle;"><!--<![endif]--><span class="ink" style="padding-left:9px;font-size:20px;line-height:34px;color:#1C2030;vertical-align:middle;">Anchor</span>
  </div>
  <!--[if mso]><table role="presentation" width="420" align="center" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
  <div class="card" style="max-width:420px;margin:0 auto;border:1px solid #1C2030;border-radius:20px;background-color:#FFFFFF;overflow:hidden;">
    <div style="padding:28px 0 0;text-align:${align};">${body}
    </div>
    <img class="day" src="${pic('bottle-day')}" width="420" alt="" style="display:block;width:100%;height:auto;min-height:40px;margin:4px 0 0;border:0;border-radius:0 0 19px 19px;">
    <!--[if !mso]><!--><img class="night-wide" src="${pic('bottle-night')}" width="420" alt="" style="display:none;width:100%;height:auto;min-height:40px;margin:4px 0 0;border:0;border-radius:0 0 19px 19px;"><!--<![endif]-->
  </div>
  <!--[if mso]></td></tr></table><![endif]-->
</td></tr>
</table>
</body>
</html>`;
}

const heading = (text) => `
      <h1 class="ink" style="margin:0 24px;font-family:${FONT};font-size:26px;line-height:32px;font-weight:300;letter-spacing:-.02em;color:#1C2030;">${text}</h1>`;

const text = (html, { top = 12, size = 15, line = 23, cls = 'muted', color = '#434A5E', weight = 400 } = {}) => `
      <p class="${cls}" style="margin:${top}px 24px 0;font-family:${FONT};font-size:${size}px;line-height:${line}px;font-weight:${weight};color:${color};">${html}</p>`;

// One box per digit. The boxes stay on one line with no spaces between them,
// so holding down on the code still copies it as one number.
function codeBoxes(code) {
  const digits = [...String(code)];
  const boxes = digits.map((d, i) => {
    const last = i === digits.length - 1;
    return `<span class="ink digit${last ? ' digit-last' : ''}" style="display:inline-block;width:42px;box-sizing:border-box;margin:0 ${last ? 0 : 6}px 0 0;border:1px solid #1C2030;border-radius:14px;background-color:#F1F6FF;box-shadow:2px 2px 0 rgba(28,32,48,.28);font-size:24px;line-height:48px;font-weight:300;text-align:center;color:#1C2030;">${d}</span>`;
  }).join('');
  return `
      <div style="margin:20px 0 0;font-family:${FONT};font-size:24px;line-height:50px;text-align:center;white-space:nowrap;">${boxes}</div>`;
}

const codeEmail = ({ title, intro, code, note }) => layout({
  title,
  align: 'center',
  body: heading(title)
    + text(intro, { top: 8, line: 22 })
    + codeBoxes(code)
    + text(note, { top: 18, size: 13, line: 19 }),
});

/** The 6-digit code for a new account. */
export const verificationEmailHtml = (code) => codeEmail({
  title: 'Verify your email',
  intro: 'Enter this code in the Anchor app to activate your account:',
  code,
  note:  "The code expires in 10 minutes. If you didn't create an Anchor account, ignore this email.",
});

/** The 6-digit code for a new password. */
export const passwordResetEmailHtml = (code) => codeEmail({
  title: 'Reset your password',
  intro: 'Enter this code in the Anchor app to set a new password:',
  code,
  note:  "The code expires in 10 minutes. If you didn't request a password reset, ignore this email. Your password won't change.",
});

/** The reply to someone who used the contact form. `greeting` must already be free of HTML. */
export const contactAckEmailHtml = ({ greeting, appStoreUrl, contactTo }) => layout({
  title: 'Thanks for getting in touch.',
  align: 'left',
  body: heading('Thanks for getting in touch.')
    + text(greeting, { top: 14 })
    + text('We have your message and someone on the team will get back to you soon. If you need to add anything, just reply to this email and it reaches us directly.')
    + text('While you wait, Anchor is on the App Store if you would like to try it:')
    + `
      <div style="margin:20px 24px 0;"><a class="button" href="${appStoreUrl}" style="display:inline-block;padding:13px 22px;border:1px solid #1C2030;border-radius:16px;background-color:#3461C9;box-shadow:3px 3px 0 rgba(28,32,48,.28);font-family:${FONT};font-size:15px;line-height:20px;font-weight:500;color:#FFFFFF;text-decoration:none;">Download on the App Store</a></div>`
    + text('Talk soon,', { top: 24, line: 22 })
    + text('The Anchor team', { top: 0, line: 22, cls: 'ink', color: '#1C2030', weight: 500 })
    + text(`You're getting this because you contacted us through the Anchor site. Questions? <a class="link" href="mailto:${contactTo}" style="color:#23489A;">${contactTo}</a>`, { top: 20, size: 12, line: 18 }),
});
