import { Announcement } from "../models/messages.js";

export function announcementById(id) {
  return Announcement.findById(id).lean();
}
export function insertAnnouncement(doc, session) {
  return Announcement.create([doc], { session }).then(([a]) => a);
}
export function findAnnouncements(filter, limit = 50) {
  return Announcement.find(filter)
    .sort({ createdAt: -1 })
    .limit(limit)
    .populate("classId", "grade section academicYear")
    .populate("teacherUserId", "name")
    .lean();
}
