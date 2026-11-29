import { z } from "zod";
import { subjects } from "../models/school.js";
import { audiences } from "../models/messages.js";

export const announcementInput = z.strictObject({
  classId: z.string().regex(/^[a-f\d]{24}$/i),
  subjectCode: z.enum(Object.keys(subjects)),
  title: z.string().trim().min(1).max(120),
  body: z.string().trim().min(1).max(2000),
  audience: z.enum(audiences).default("everyone"),
  important: z.boolean().default(false),
});
