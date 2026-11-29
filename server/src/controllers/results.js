import {
  createAssessment,
  deleteDraft,
  editAssessment,
  listAssessments,
  publishAssessment,
  readAssessment,
  saveMarks,
} from "../services/assessments.js";
import { reportCard, results } from "../services/results.js";
import { objectId, validate } from "../validators/account.js";
import {
  assessmentCreate,
  assessmentEdit,
  assessmentListQuery,
  marksSave,
  resultsQuery,
  versionOnly,
} from "../validators/results.js";

export function resultsController(config, clock = () => new Date()) {
  const id = (req) => validate(objectId, req.params.id);
  const send = (res, assessment) => res.json({ assessment });
  return {
    list: async (req, res) =>
      res.json({
        assessments: await listAssessments(
          req.account,
          validate(assessmentListQuery, { ...req.query }),
        ),
      }),
    read: async (req, res) =>
      send(res, await readAssessment(req.account, id(req))),
    create: async (req, res) =>
      res.status(201).json({
        assessment: await createAssessment(
          req.account,
          validate(assessmentCreate, req.body),
        ),
      }),
    edit: async (req, res) =>
      send(
        res,
        await editAssessment(
          req.account,
          id(req),
          validate(assessmentEdit, req.body),
        ),
      ),
    marks: async (req, res) =>
      send(
        res,
        await saveMarks(req.account, id(req), validate(marksSave, req.body)),
      ),
    publish: async (req, res) =>
      send(
        res,
        await publishAssessment(
          req.account,
          id(req),
          validate(versionOnly, req.body),
          clock(),
        ),
      ),
    remove: async (req, res) =>
      res.json(
        await deleteDraft(
          req.account,
          id(req),
          validate(versionOnly, req.body),
        ),
      ),
    results: async (req, res) =>
      res.json({
        results: await results(
          req.account,
          validate(resultsQuery, { ...req.query }),
          config,
        ),
      }),
    report: async (req, res) =>
      res.json({
        report: await reportCard(
          req.account,
          validate(resultsQuery, { ...req.query }),
          config,
          clock(),
        ),
      }),
  };
}
