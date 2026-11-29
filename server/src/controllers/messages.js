import { listAnnouncements, postAnnouncement } from "../services/messages.js";
import { announcementInput } from "../validators/messages.js";
import { validate } from "../validators/account.js";
import { HttpError } from "../utils/http.js";

export const messagesController = (email) => ({
  list: async (req, res) =>
    res.json({ announcements: await listAnnouncements(req.account) }),
  create: async (req, res) => {
    if (req.account.role !== "teacher") throw new HttpError(403, "forbidden");
    const announcement = await postAnnouncement(
      req.account,
      validate(announcementInput, req.body),
    );
    res.status(201).json({
      announcement,
      // Tell the teacher honestly whether important messages can be emailed.
      emailDelivery: email.state(),
    });
  },
  // Teachers only: sender health and counts, never addresses or content.
  emailStatus: async (req, res) => {
    if (req.account.role !== "teacher") throw new HttpError(403, "forbidden");
    const status = await email.status();
    delete status.missing;
    res.json({ email: status });
  },
});
