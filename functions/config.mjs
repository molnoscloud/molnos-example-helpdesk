export const config = {
  tables: {
    tickets: 'helpdesk-tickets',
    replies: 'helpdesk-replies',
    activity: 'helpdesk-activity',
    meta: 'helpdesk-meta',
    index: 'helpdesk-idx',
    canned: 'helpdesk-canned',
    audit: 'helpdesk-audit'
  },
  attachmentBucket: 'helpdesk-attachments',
  events: {
    created: 'helpdesk.ticket.created',
    replied: 'helpdesk.ticket.replied',
    updated: 'helpdesk.ticket.updated'
  },
  // Ticket numbers start at 1001 so they read like a real tracker.
  firstTicketNumber: 1001,
  maxAttachmentBytes: 2 * 1024 * 1024, // 2MB — funneled base64 through a function
  pageSizes: {
    list: 200
  },
  // Base URL of the MolnOS Core API this app talks to. Functions receive
  // the caller's token on FunctionContext.request.headers, so identity is
  // verified server-side against /identity/whoami — never trust a
  // client-supplied email. The artifact cannot read env vars (the
  // invocation environment is scratch), so this value is baked in at
  // build time — change it to match your MolnOS instance, then
  // `npm run build && npm run deploy`.
  //
  // NOTE: the Mikro lane's fetch is http:// only (HTTPS rides an explicit
  // MIKRO_HTTPS_MAP). For local development against http://localhost:3310
  // or similar this works unchanged on both lanes. For a production HTTPS
  // API on the Mikro lane, either point this at a local HTTPS-terminating
  // proxy, or deploy the functions on the Node lane, or configure
  // MIKRO_HTTPS_MAP on the host.
  apiBaseUrl: 'http://127.0.0.1:3310'
};
