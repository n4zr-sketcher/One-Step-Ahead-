import { z } from "zod";
import { subjects } from "../models/school.js";
import { objectId } from "./account.js";

const provider = z.enum(["gemini", "nvidia"]);
// Teachers name one of their own class–subject assignments; students don't.
const scope = {
  classId: objectId.optional(),
  subjectCode: z.enum(Object.keys(subjects)).optional(),
};
export const aiChat = z.strictObject({
  provider,
  message: z.string().trim().min(1).max(1000),
  ...scope,
});
export const aiSummarize = z.strictObject({ provider, ...scope });
export const aiRewrite = z.strictObject({
  provider,
  draft: z.string().trim().min(1).max(2000),
});
