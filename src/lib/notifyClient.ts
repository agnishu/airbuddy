/** Asks the server to send any alerts the last action created. Fire and forget. */
export function flushNotifications() {
  fetch("/api/notifications/flush", { method: "POST", keepalive: true }).catch(() => {});
}
