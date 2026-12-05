/**
 * Rate limit thresholds, kept together so they can be reviewed as a policy
 * rather than hunted for across route files.
 *
 * These are deliberately forgiving. The threat being addressed is automated
 * abuse — flooding someone's inbox, exhausting the mail quota, or grinding
 * passwords — not a person clicking twice. A limiter that locks out real users
 * is worse than the problem it solves, so every limit here allows a normal
 * person several honest attempts, including mistakes.
 */

export const MINUTE = 60_000
export const HOUR = 60 * MINUTE

export const LIMITS = {
  /**
   * Sends mail to an address the caller does not have to own, so it is
   * limited twice: by caller, and by the address being targeted. The
   * per-address limit is the one that actually protects someone's inbox — an
   * attacker with many source addresses defeats the per-IP limit alone.
   */
  forgotPassword: {
    perIp: { limit: 5, windowMs: 15 * MINUTE },
    perEmail: { limit: 3, windowMs: HOUR },
  },

  /** Also sends mail, same reasoning. */
  resendVerification: {
    perIp: { limit: 5, windowMs: 15 * MINUTE },
    perEmail: { limit: 3, windowMs: HOUR },
  },

  /** Account creation: generous, since a household or campus shares an address. */
  register: {
    perIp: { limit: 10, windowMs: HOUR },
  },

  /**
   * Password guessing. Counted per source, and per account from each source,
   * so one address cannot spend its guesses on a single account.
   *
   * The account count was once global, so ten wrong guesses from anywhere
   * locked the real owner out for the window, and repeating them kept the
   * account shut indefinitely. Keyed by source as well, a stranger's guesses
   * only ever block the stranger.
   */
  login: {
    perIp: { limit: 20, windowMs: 15 * MINUTE },
    perAccountPerIp: { limit: 10, windowMs: 15 * MINUTE },
  },

  /**
   * Changing a password while signed in, which is gated on the current one.
   *
   * That gate is what stops somebody who has borrowed a session — a shared
   * laptop, a stolen token — from turning temporary access into permanent
   * control of the account, and unlimited guesses defeat it. Each attempt also
   * costs two bcrypt operations at cost 12, so a loop here is enough to starve
   * a single-process server of CPU.
   */
  passwordChange: {
    perUser: { limit: 10, windowMs: HOUR },
  },

  /**
   * Asking to change the account's email from Settings. It sends two messages,
   * one to an address the caller does not have to own, so it is limited by
   * account and by the address being written to. The password it also checks
   * is counted against passwordChange, so the two forms share one guess budget.
   */
  emailChange: {
    perUser: { limit: 5, windowMs: HOUR },
    perEmail: { limit: 3, windowMs: HOUR },
  },

  /**
   * Pressing Confirm on an email-change link. The token is signed, so this is
   * not what protects the account; like passwordReset, it keeps an
   * unauthenticated endpoint from being hammered for free lookups.
   */
  emailChangeConfirm: {
    perIp: { limit: 10, windowMs: 15 * MINUTE },
  },

  /**
   * Spending a reset token. The token is 256 bits of randomness, so this is
   * not what stands between an attacker and an account; it is here so an
   * unauthenticated endpoint cannot be hammered for free database lookups.
   * Set well above someone mistyping a new password a few times.
   */
  passwordReset: {
    perIp: { limit: 10, windowMs: 15 * MINUTE },
  },

  /**
   * The export. Unauthenticated, and the heaviest thing here per request.
   *
   * This used to be the capacity control, which is why it was 40: a handful of
   * concurrent callers could saturate the box, and a rate was the only thing
   * standing in the way. It is not the capacity control any more. The route
   * holds a two-slot semaphore around the render and refuses past a queue of
   * eight, so what is in flight is bounded by something that actually measures
   * it, and a request now costs a fraction of what it did — the encoder no
   * longer runs mozjpeg, the source is held in memory between clicks, and the
   * resolution control asks for nothing at all.
   *
   * So this goes back to being an abuse control, and is sized against use
   * rather than against the machine. The dialog renders once per option
   * changed: six looks, six sizes, an orientation and a handful of toggles is
   * around twenty for one photograph, and forty meant a second photograph in
   * the same five minutes started failing — with the Save button failing
   * alongside the previews, which is the worst moment to be refused.
   */
  watermark: {
    perIp: { limit: 120, windowMs: 5 * MINUTE },
    /**
     * A caller who is signed in, counted as themselves rather than as an
     * address.
     *
     * Batch export is one request per photograph, so sixty frames is sixty
     * requests on top of whatever previews went into choosing the look — about
     * eighty for one press, and two presses would have run into a limit sized
     * for somebody exporting a photograph at a time. That is the limit working
     * exactly as intended against the wrong person.
     *
     * Higher because an account is attributable and can be suspended, while an
     * address is neither — and because the thing this used to stand in for is
     * now measured directly: the render semaphore bounds what is in flight, so
     * an allowance no longer has to guess at the machine. Set to clear several
     * full batches in a window with room to spare.
     *
     * Keyed on the user, so two people behind one connection no longer share
     * an allowance, and a batch no longer spends the budget of everybody else
     * on that address.
     */
    perUser: { limit: 600, windowMs: 5 * MINUTE },
  },

  /**
   * Uploads are one request per file, and someone may bring a whole archive
   * in one sitting: thousands of scans, a few seconds each. So the hourly
   * allowance is sized for that pace sustained, not for a roll, and the daily
   * one for a long session of it.
   *
   * What this guards is a loop, not cost. Processing is bounded by the render
   * slots, which say no on their own terms. There is no per-account storage
   * limit, so this is the only bound on how much one account can store in a
   * day. Per account rather than per address, so two people on one connection
   * do not share an allowance.
   */
  upload: {
    perUser: { limit: 6000, windowMs: HOUR },
    perUserDaily: { limit: 20000, windowMs: 24 * HOUR },
  },

  /**
   * Calls the import page makes: registering files (up to 25 a call), signing
   * their parts and completing them. About two calls a file, so this lets one
   * account bring in a few thousand files an hour and still stops a loop.
   */
  import: {
    perUser: { limit: 8000, windowMs: HOUR },
  },

  /**
   * Replacing a profile picture. Each call decodes up to MAX_IMAGE_SIZE_MB of
   * arbitrary image bytes through sharp and writes a permanent object to the
   * bucket, which is the same cost as an upload; unlimited, it was the cheapest
   * way to spend the box's memory and fill the bucket. An avatar is changed a
   * handful of times a year, so this only stops a loop.
   */
  avatar: {
    perUser: { limit: 10, windowMs: HOUR },
  },

  /**
   * Everything a signed-in person writes that another person reads: comments,
   * community notes, and the edits that enter the moderation queue. Loose
   * enough to be invisible in conversation, tight enough that a script cannot
   * fill a page with text faster than a moderator can read it.
   */
  contentWrite: {
    perUser: { limit: 30, windowMs: 5 * MINUTE },
  },

  /**
   * Likes, follows and note votes. Higher because these are single clicks and
   * a person catching up on a feed legitimately produces a burst of them; the
   * limit exists to stop notification floods, not enthusiasm.
   */
  reaction: {
    perUser: { limit: 120, windowMs: 5 * MINUTE },
  },

  /**
   * Finding photos by what they show, on /search. Each one is a text encoding
   * on the vision worker, which is real CPU, and the page had no limit of its
   * own. Past it the page still answers, with caption matches only.
   */
  contentSearch: {
    perIp: { limit: 30, windowMs: MINUTE },
  },

  /**
   * The footer's report form, which is open to signed-out visitors on purpose:
   * somebody who cannot register or log in is exactly who most needs to reach
   * us, and an account requirement would silence them.
   *
   * That openness is also why it is limited by address as well as by account.
   * Sized for a person having a bad afternoon and reporting several genuine
   * faults in a row, not for a script.
   */
  feedback: {
    perIp: { limit: 10, windowMs: HOUR },
    perUser: { limit: 20, windowMs: HOUR },
  },

  /**
   * A follow-up in an existing thread, posted from the status page.
   *
   * Authenticated by the reference rather than by an account, so it is bounded
   * by address. Higher than the limit on new feedback because a back-and-forth
   * about one fault is a normal conversation, not a flood.
   */
  feedbackReply: {
    perIp: { limit: 30, windowMs: HOUR },
  },

  /**
   * Reminders from the status page.
   *
   * Sends mail to an address the caller does not control, so it is bounded by
   * source on top of the per-thread cooldown that does the real work. Low,
   * because one person legitimately chasing several threads in an hour is not
   * a thing that happens.
   */
  feedbackNudge: {
    perIp: { limit: 5, windowMs: HOUR },
  },

  /**
   * Looking up a status page by reference. The reference is fifty random bits,
   * so this is not what stands between an attacker and someone's report; it is
   * here so the endpoint cannot be ground for free database lookups.
   */
  feedbackLookup: {
    perIp: { limit: 60, windowMs: 15 * MINUTE },
  },

  /**
   * Adding a camera or a film stock to the catalog.
   *
   * The only write path in the app that had no limit at all, and the most
   * consequential one to leave open: each call creates a row every reader
   * sees, allocates a slug, and can carry an image that is processed through
   * sharp and written to the bucket. The duplicate check that runs
   * immediately before it was already limited, so the expensive half was
   * guarded and the permanent half was not.
   *
   * Set alongside duplicateCheck, since the two are made by the same act.
   * Someone cataloging a shelf of bodies in one sitting stays inside it.
   */
  catalogCreate: {
    perUser: { limit: 30, windowMs: HOUR },
  },

  /**
   * The duplicate check behind the add-film and add-camera dialogs.
   *
   * It reads the entire film stock or camera table and scores every row
   * against the submitted name, so its cost is the size of the catalog on
   * every call. It ran unauthenticated and unlimited. Adding a piece of gear
   * is a rare, deliberate act — someone naming a few stocks in a sitting is
   * comfortably inside this.
   */
  duplicateCheck: {
    perUser: { limit: 30, windowMs: 5 * MINUTE },
  },
} as const

/**
 * Namespaced bucket key.
 *
 * The namespace matters: without it a single address hitting its login limit
 * would also be blocked from requesting a password reset, since both would
 * share one counter.
 */
export function limitKey(namespace: string, value: string): string {
  return `${namespace}:${value.toLowerCase()}`
}
