/**
 * Runs the email pipeline on timers: outbox → delivery queue → Gmail, plus the
 * reminder scan. Leases make it safe to run in several processes at once.
 */
export function startEmailWorker(
  service,
  config,
  log = console,
  google = null,
) {
  let busy = false;
  let stopped = false;
  async function cycle() {
    if (busy || stopped) return;
    busy = true;
    try {
      // Clear a backlog in one go (each job is quick); email itself is still
      // limited by EMAIL_BATCH_SIZE and the send gap.
      await service.dispatchOutbox(200);
      await service.processQueue();
      if (google?.available) await google.processPending();
    } catch {
      log.error("Email worker cycle failed; it will try again.");
    } finally {
      busy = false;
    }
  }
  async function reminders() {
    if (stopped) return;
    try {
      await service.scanReminders();
    } catch {
      log.error("Reminder scan failed; it will try again.");
    }
  }
  async function pollGoogle() {
    if (stopped || !google?.available) return;
    try {
      await google.pollTasks();
    } catch {
      log.error("Google Tasks check failed; it will try again.");
    }
  }
  const timers = [
    setInterval(cycle, config.EMAIL_WORKER_INTERVAL_SECONDS * 1000),
    setInterval(reminders, config.REMINDER_SCAN_MINUTES * 60 * 1000),
    setInterval(pollGoogle, config.GOOGLE_TASKS_POLL_MINUTES * 60 * 1000),
  ];
  for (const t of timers) t.unref?.();
  const first = setTimeout(() => reminders().then(cycle), 2000);
  first.unref?.();
  return {
    cycle,
    async stop() {
      stopped = true;
      clearTimeout(first);
      timers.forEach(clearInterval);
      while (busy) await new Promise((r) => setTimeout(r, 100));
      service.close();
    },
  };
}

/** One line for the startup log; never prints credentials. */
export function describeEmail(service, settingsMissing = [], provider) {
  const state = service.state();
  if (state === "ready")
    return provider === "brevo"
      ? "Email delivery: Brevo API configured."
      : "Email delivery: Gmail SMTP configured.";
  if (state === "disabled")
    return "Email delivery is disabled (SMTP_ENABLED is not true). The app works without it.";
  return (
    "Email delivery is unavailable: missing " +
    (settingsMissing.join(", ") || "SMTP transport") +
    ". The app works without it."
  );
}
