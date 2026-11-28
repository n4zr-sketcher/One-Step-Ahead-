import {
  classSummary,
  readRoster,
  saveRoster,
  studentSummary,
} from "../services/attendance.js";
import { validate } from "../validators/account.js";
import {
  classSummaryQuery,
  rosterQuery,
  rosterSave,
  summaryQuery,
} from "../validators/attendance.js";

export function attendanceController(config, clock = () => new Date()) {
  return {
    roster: async (req, res) =>
      res.json({
        roster: await readRoster(
          req.account,
          validate(rosterQuery, { ...req.query }),
          config,
          clock(),
        ),
      }),
    save: async (req, res) =>
      res.json({
        roster: await saveRoster(
          req.account,
          validate(rosterSave, req.body),
          config,
          clock(),
        ),
      }),
    summary: async (req, res) =>
      res.json({
        summary: await studentSummary(
          req.account,
          validate(summaryQuery, { ...req.query }),
          config,
        ),
      }),
    classSummary: async (req, res) =>
      res.json({
        summary: await classSummary(
          req.account,
          validate(classSummaryQuery, { ...req.query }),
          config,
        ),
      }),
  };
}
