import {
  createHomework,
  editHomework,
  listHomework,
  readHomework,
  removeHomework,
  setProgress,
} from "../services/homework.js";
import { objectId, validate } from "../validators/account.js";
import {
  homeworkCreate,
  homeworkEdit,
  homeworkListQuery,
  homeworkReadQuery,
  homeworkRemove,
  progressChange,
} from "../validators/homework.js";

export function homeworkController(config, clock = () => new Date()) {
  const id = (req) => validate(objectId, req.params.id);
  return {
    list: async (req, res) =>
      res.json({
        homework: await listHomework(
          req.account,
          validate(homeworkListQuery, { ...req.query }),
          clock(),
        ),
      }),
    read: async (req, res) =>
      res.json({
        homework: await readHomework(
          req.account,
          id(req),
          validate(homeworkReadQuery, { ...req.query }),
          clock(),
        ),
      }),
    create: async (req, res) =>
      res.status(201).json({
        homework: await createHomework(
          req.account,
          validate(homeworkCreate, req.body),
          config,
          clock(),
        ),
      }),
    edit: async (req, res) =>
      res.json({
        homework: await editHomework(
          req.account,
          id(req),
          validate(homeworkEdit, req.body),
          config,
          clock(),
        ),
      }),
    remove: async (req, res) =>
      res.json(
        await removeHomework(
          req.account,
          id(req),
          validate(homeworkRemove, req.body),
          clock(),
        ),
      ),
    progress: async (req, res) =>
      res.json({
        homework: await setProgress(
          req.account,
          id(req),
          validate(progressChange, req.body),
          clock(),
        ),
      }),
  };
}
