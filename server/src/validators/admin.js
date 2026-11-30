import { z } from "zod";
import { subjects } from "../models/school.js";

const email = z.string().trim().toLowerCase().pipe(z.email().max(254));
const name = z.string().trim().min(1).max(80);
const className = z
  .string()
  .trim()
  .regex(/^\d{1,2}[A-Za-z]$/);
const subjectCode = z.enum(Object.keys(subjects));

// Admins create teachers, students and parents. Admin accounts are made only
// with `npm run accounts:add`, never from the web page.
export const accountInput = z.discriminatedUnion("role", [
  z.strictObject({
    role: z.literal("teacher"),
    name,
    email,
    className,
    subjectCodes: z.array(subjectCode).min(1).max(5),
  }),
  z.strictObject({ role: z.literal("student"), name, email, className }),
  z.strictObject({
    role: z.literal("parent"),
    name,
    email,
    childEmails: z.array(email).min(1).max(10),
  }),
]);

export const accountQuery = z.strictObject({
  search: z.string().trim().max(80).optional(),
  role: z.enum(["teacher", "student", "parent", "admin"]).optional(),
});

export const passwordInput = z.strictObject({
  mode: z.enum(["temporary", "email"]),
});
