import { z } from "zod";
import { inbox, readAll, readOne } from "../services/inbox.js";
import { objectId, validate } from "../validators/account.js";

const inboxQuery = z.strictObject({
  status: z.enum(["all", "unread"]).default("all"),
});

export const inboxController = {
  list: async (req, res) =>
    res.json(await inbox(req.account, validate(inboxQuery, req.query))),
  read: async (req, res) =>
    res.json(await readOne(req.account, validate(objectId, req.params.id))),
  readAll: async (req, res) => res.json(await readAll(req.account)),
};
