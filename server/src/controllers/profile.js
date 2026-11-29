import {
  profile,
  editProfile,
  children,
  studentRecord,
  authorizedAssignment,
} from "../services/profile.js";
import { validate, profileEdit, objectId } from "../validators/account.js";
const delivery = (req) => req.app.locals.email?.state();
export const readProfile = async (req, res) =>
  res.json({ profile: await profile(req.account, delivery(req)) });
export const saveProfile = async (req, res) =>
  res.json({
    profile: await editProfile(
      req.account,
      validate(profileEdit, req.body),
      delivery(req),
    ),
  });
export const listChildren = async (req, res) =>
  res.json({ children: await children(req.account) });
export const readStudent = async (req, res) =>
  res.json({
    student: await studentRecord(
      req.account,
      validate(objectId, req.params.id),
    ),
  });
export const readAssignment = async (req, res) =>
  res.json({
    assignment: await authorizedAssignment(
      req.account,
      validate(objectId, req.params.id),
      req.params.code,
    ),
  });
