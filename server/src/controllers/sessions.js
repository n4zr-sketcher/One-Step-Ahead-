import {
  cancelSession,
  createSessions,
  editSession,
  listSessions,
  readSession,
} from "../services/sessions.js";
import { objectId, validate } from "../validators/account.js";
import {
  sessionCancel,
  sessionCreate,
  sessionEdit,
  sessionRange,
} from "../validators/sessions.js";

export function sessionController(config, clock = () => new Date()) {
  const id = (req) => validate(objectId, req.params.id);
  return {
    list: async (req, res) =>
      res.json({
        sessions: await listSessions(
          req.account,
          validate(sessionRange, { ...req.query }),
          clock(),
        ),
      }),
    read: async (req, res) =>
      res.json({ session: await readSession(req.account, id(req), clock()) }),
    create: async (req, res) =>
      res.status(201).json({
        sessions: await createSessions(
          req.account,
          validate(sessionCreate, req.body),
          config,
          clock(),
        ),
      }),
    edit: async (req, res) =>
      res.json({
        session: await editSession(
          req.account,
          id(req),
          validate(sessionEdit, req.body),
          config,
          clock(),
        ),
      }),
    cancel: async (req, res) =>
      res.json({
        session: await cancelSession(
          req.account,
          id(req),
          validate(sessionCancel, req.body),
          clock(),
        ),
      }),
  };
}
