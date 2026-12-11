// The starting text of the Privacy and Cookies pages, as Sanity rich text. The site shows it
// while a page's Studio document is empty, and studio/scripts/seed-legal.js copies it into the
// Studio once, so the client edits from here. No imports: the Studio script loads this file too.
//
// What it says follows what the site does: no analytics, advertising or cookies of its own;
// the contact and newsletter fields open the visitor's own email app (header.js); a few
// sessionStorage keys for page motion (Base.astro, cover.js, mirror.js); Vimeo embedded with
// dnt=1 (lib/video.js); the mirror's camera and microphone stay in the browser (mirror.js).

export const LEGAL_UPDATED = '2026-12-10';

/** Builds blocks with stable keys. `text` is a string, or an array of strings and links. */
function blocks(prefix, rows) {
  return rows.map(([style, text], index) => {
    const key = `${prefix}${index}`;
    const parts = Array.isArray(text) ? text : [text];
    const markDefs = [];
    const children = parts.map((part, partIndex) => {
      const spanKey = `${key}s${partIndex}`;
      if (typeof part === 'string') return { _type: 'span', _key: spanKey, marks: [], text: part };
      const linkKey = `${key}l${partIndex}`;
      markDefs.push({ _type: 'link', _key: linkKey, href: part.href });
      return { _type: 'span', _key: spanKey, marks: [linkKey], text: part.text };
    });
    return { _type: 'block', _key: key, style, markDefs, children };
  });
}

const mail = (email) => ({ text: email, href: `mailto:${email}` });

/** The privacy policy. With an email, the contact line links to it. */
export function privacyContent(email) {
  return blocks('p', [
    ['normal', 'This policy explains what personal data Crystal (“we”, “us”) collects when you visit this website, why, and what your rights are. We keep it short because we collect very little.'],
    ['h2', 'Who is responsible'],
    ['normal', email
      ? ['Crystal is responsible for the personal data described here. You can reach us at ', mail(email), '.']
      : 'Crystal is responsible for the personal data described here. You can reach us through the contact details on this website.'],
    ['h2', 'What we collect'],
    ['h3', 'When you email us'],
    ['normal', 'The “Get in touch” form and the email field in the footer don’t send anything through this website. They open your own email app with a message addressed to us. If you send it, we receive your email address, your name if your email includes it, and whatever you write. We use it to reply to you, and, if you signed up through the footer, to send you occasional news from the studio. You can ask us to stop at any time.'],
    ['h3', 'When you browse'],
    ['normal', 'Like every website, ours is delivered by servers that receive technical information with each request: your IP address, your browser and device type, the page you asked for and the time. Our hosting and content providers (listed below) use it to deliver the site, keep it secure and fix problems. We don’t use it to identify you, and we don’t run analytics, advertising or tracking of any kind.'],
    ['h3', 'Camera and microphone'],
    ['normal', 'One hidden part of the site can use your camera and microphone, only after you allow it in your browser. The picture and sound are processed on your device to draw the effect on screen. They are never recorded, stored or sent to us or anyone else, and they stop when you leave that page.'],
    ['h2', 'Why we’re allowed to use it'],
    ['normal', 'We reply to your messages because you asked us to (taking steps at your request), send news only with your consent, and handle technical request data because we have a legitimate interest in running a secure, working website.'],
    ['h2', 'Who else handles it'],
    ['normal', 'We use service providers to host the website, store and deliver our images and videos, and play some of our videos. They only process data to provide those services to us. Video players are loaded with tracking turned off. Any email you send us is carried by your email provider and ours.'],
    ['normal', 'Some of these providers are based outside the UK and the European Economic Area. Where data leaves the UK or the European Economic Area, they protect it with the safeguards the law requires, such as standard contractual clauses. We don’t sell or share your data with anyone else.'],
    ['h2', 'How long we keep it'],
    ['normal', 'We keep emails for as long as we’re in conversation with you and for a reasonable time afterwards, and keep your newsletter address until you ask us to remove it. Our providers keep technical logs for a short period set by them.'],
    ['h2', 'Your rights'],
    ['normal', 'You can ask us for a copy of your data, ask us to correct or delete it, object to how we use it, or withdraw your consent to receive news. Email us and we’ll answer within one month. If you’re not happy with how we handle your data, you can also complain to the data protection authority in your country.'],
    ['h2', 'Cookies'],
    ['normal', ['Our ', { text: 'Cookies Policy', href: '/cookies' }, ' explains what this website stores in your browser.']],
    ['h2', 'Changes'],
    ['normal', 'If we change how we handle personal data, we’ll update this page and the date at the top.'],
  ]);
}

/** The cookies policy. With an email, the questions line links to it. */
export function cookiesContent(email) {
  return blocks('c', [
    ['normal', 'Cookies are small files a website saves in your browser. Many sites use them to track visitors. This one doesn’t.'],
    ['h2', 'Our cookies'],
    ['normal', 'This website sets no cookies. We don’t use analytics, advertising or social media tracking, so there’s nothing to accept or refuse, and that’s why you won’t see a cookie banner.'],
    ['h2', 'What we store in your browser'],
    ['normal', 'To make moving between pages smooth, the site keeps a few small notes in your browser’s session storage: for example whether you’ve already seen the opening animation, whether you last chose the list or the stack on the Work page, and where a project opened from so it can close back to the same place. They contain nothing about you, are never sent to us, and are deleted automatically when you close the tab.'],
    ['h2', 'Embedded videos'],
    ['normal', 'Some project videos play in an external video player. We load it with its “do not track” setting, which stops it from setting tracking cookies or collecting viewing analytics. The player may still store what it strictly needs for the player to work, under its own policy.'],
    ['h2', 'Managing storage'],
    ['normal', 'You can block or delete cookies and site data at any time in your browser’s settings. The site will keep working; only the page-to-page animations may start from the beginning.'],
    ['h2', 'Questions'],
    ['normal', email
      ? ['Email us at ', mail(email), '. Our ', { text: 'Privacy Policy', href: '/privacy' }, ' explains how we handle personal data.']
      : ['Use the contact details on this website. Our ', { text: 'Privacy Policy', href: '/privacy' }, ' explains how we handle personal data.']],
  ]);
}

/** Both pages, as their Studio documents hold them. */
export function legalDefaults(email) {
  return {
    privacy: { title: 'Privacy Policy', updated: LEGAL_UPDATED, content: privacyContent(email) },
    cookies: { title: 'Cookies Policy', updated: LEGAL_UPDATED, content: cookiesContent(email) },
  };
}
