// Create one real account (teacher, student or parent) with its school links,
// in a single transaction. Used by `npm run accounts:add`.
import { randomBytes } from "node:crypto";
import bcrypt from "bcrypt";
import mongoose from "mongoose";
import {
  Parent,
  SchoolClass,
  Student,
  Teacher,
  User,
  subjects,
} from "../models/school.js";

/** "8A" → { grade: "8", section: "A" } */
function parseClass(label) {
  const match = /^\s*(\d{1,2})\s*-?\s*([A-Za-z])\s*$/.exec(label ?? "");
  if (!match) throw new Error(`Class must look like 8A, got "${label}".`);
  return { grade: match[1], section: match[2].toUpperCase() };
}

async function findClass(label, session) {
  const { grade, section } = parseClass(label);
  const found = await SchoolClass.findOne({ grade, section })
    .sort({ academicYear: -1 })
    .session(session);
  if (!found) throw new Error(`Class ${grade}${section} does not exist.`);
  return found;
}

/** A readable temporary password: 16 characters, about 96 bits. */
export const temporaryPassword = () => randomBytes(12).toString("base64url");

/**
 * @param {{role: "teacher"|"student"|"parent"|"admin", name: string, email: string,
 *   className?: string, subjectCodes?: string[], childEmails?: string[],
 *   password?: string, bcryptCost?: number}} input
 * @returns {Promise<{user: object, password: string, links: string}>}
 */
export async function addAccount(input) {
  const { role, name, bcryptCost = 12 } = input;
  const email = String(input.email ?? "")
    .trim()
    .toLowerCase();
  if (!["teacher", "student", "parent", "admin"].includes(role))
    throw new Error("Role must be teacher, student, parent or admin.");
  if (!name?.trim()) throw new Error("Give the person's name.");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))
    throw new Error(`"${input.email}" is not an email address.`);
  const password = input.password ?? temporaryPassword();
  const passwordHash = await bcrypt.hash(password, bcryptCost);
  let links = "";
  let user;
  await mongoose.connection.transaction(async (session) => {
    if (await User.exists({ email }).session(session))
      throw new Error(`An account for ${email} already exists.`);
    [user] = await User.create(
      [{ email, name: name.trim(), role, passwordHash }],
      {
        session,
      },
    );
    if (role === "teacher") {
      const schoolClass = await findClass(input.className, session);
      const codes = (input.subjectCodes ?? []).map((c) =>
        c.trim().toUpperCase(),
      );
      if (!codes.length || codes.some((c) => !subjects[c]))
        throw new Error(
          "Subjects must be one or more of " +
            Object.keys(subjects).join(", ") +
            ".",
        );
      await Teacher.create(
        [
          {
            userId: user._id,
            assignments: codes.map((subjectCode) => ({
              classId: schoolClass._id,
              subjectCode,
            })),
          },
        ],
        { session },
      );
      links = `${schoolClass.grade}${schoolClass.section}: ${codes.join(", ")}`;
    } else if (role === "student") {
      const schoolClass = await findClass(input.className, session);
      await Student.create([{ userId: user._id, classId: schoolClass._id }], {
        session,
      });
      links = `class ${schoolClass.grade}${schoolClass.section}`;
    } else if (role === "admin") {
      links = "manages accounts";
    } else {
      const childEmails = (input.childEmails ?? []).map((e) =>
        e.trim().toLowerCase(),
      );
      if (!childEmails.length)
        throw new Error("Give at least one child's email.");
      const ids = [];
      for (const childEmail of childEmails) {
        const childUser = await User.findOne({
          email: childEmail,
          role: "student",
        }).session(session);
        const child =
          childUser &&
          (await Student.findOne({ userId: childUser._id }).session(session));
        if (!child) throw new Error(`No student account for ${childEmail}.`);
        ids.push(child._id);
      }
      await Parent.create([{ userId: user._id, linkedStudentIds: ids }], {
        session,
      });
      links = "children: " + childEmails.join(", ");
    }
  });
  return { user, password, links };
}
