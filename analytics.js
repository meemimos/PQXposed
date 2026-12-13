// Vercel Web Analytics queue stub, kept in a file so the CSP needs no 'unsafe-inline'.
// Deferred scripts run in order, so this still runs before /_vercel/insights/script.js.
window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };
// Share links keep the address in the URL fragment (#btc:<address>). Vercel reports location.href, fragment included,
// so strip it from every event before it is sent. This is queued first and replayed before the first page view.
window.va('beforeSend', e => (e && typeof e.url === 'string' ? { ...e, url: e.url.split('#')[0] } : e));
