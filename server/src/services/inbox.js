import {
  markAllRead,
  markRead,
  notificationsFor,
  unreadCount,
} from "../repositories/notifications.js";
import { notFound } from "../utils/http.js";

const view = (n) => ({
  id: String(n._id),
  category: n.category,
  title: n.title,
  body: n.body,
  link: n.link,
  read: Boolean(n.readAt),
  createdAt: n.createdAt,
});

/** The signed-in person's own notifications, newest first. */
export async function inbox(user, { status }) {
  const [items, unread] = await Promise.all([
    notificationsFor(user._id, { unreadOnly: status === "unread" }),
    unreadCount(user._id),
  ]);
  return { notifications: items.map(view), unread };
}

export async function readOne(user, id, now = new Date()) {
  const n = await markRead(user._id, id, now);
  if (!n) throw notFound();
  return { notification: view(n), unread: await unreadCount(user._id) };
}

export async function readAll(user, now = new Date()) {
  await markAllRead(user._id, now);
  return { unread: 0 };
}
