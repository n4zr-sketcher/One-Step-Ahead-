import { catalogue, dashboard } from "../services/dashboard.js";

export const readDashboard = async (req, res) =>
  res.json({ dashboard: await dashboard(req.account) });
export const listSubjects = async (_req, res) =>
  res.json({ subjects: await catalogue() });
