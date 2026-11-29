import bcrypt from "bcrypt";
import mongoose from "mongoose";
import {
  Parent,
  SchoolClass,
  Student,
  Subject,
  Teacher,
  User,
  schoolModels,
  subjects,
} from "../models/school.js";
import { Holiday } from "../models/attendance.js";

// Synthetic demo holidays for 2026–27; replace with the school's real calendar.
const holidays = [
  ["2026-10-02", "Gandhi Jayanti"],
  ["2026-12-25", "Christmas Day"],
  ["2027-01-14", "Pongal"],
  ["2027-01-26", "Republic Day"],
];

/**
 * Hosted demo (e.g. MongoDB Atlas for examiners): allowed only with the exact
 * confirmation ALLOW_HOSTED_DEMO_SEED=synthetic-demo-only, only for a database
 * named one_step_ahead_demo, run from a developer machine (not NODE_ENV=production).
 * It loads the same synthetic school (fake @example.invalid accounts) only.
 */
export const hostedDemoSeed = () =>
  process.env.ALLOW_HOSTED_DEMO_SEED === "synthetic-demo-only";

export function checkSeedTarget(config, password) {
  const uri = new URL(config.MONGODB_URI);
  const local =
    uri.protocol === "mongodb:" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(uri.hostname);
  if (
    config.NODE_ENV === "production" ||
    !(local || hostedDemoSeed()) ||
    uri.pathname !== "/one_step_ahead_demo"
  ) {
    throw new Error(
      "Seed requires a local one_step_ahead_demo database in development or test.",
    );
  }
  if (!password || password.length < 12 || Buffer.byteLength(password) > 72) {
    throw new Error(
      "Set DEMO_SEED_PASSWORD to at least 12 characters and at most 72 UTF-8 bytes.",
    );
  }
}

const fixtures = [
  ["teacher.mira", "Mira Shah", "teacher"],
  ["teacher.ravi", "Ravi Das", "teacher"],
  ["student.anu", "Anu Shah", "student"],
  ["student.dev", "Dev Roy", "student"],
  ["student.ila", "Ila Sen", "student"],
  ["student.tej", "Tej Das", "student"],
  ["parent.kavi", "Kavi Shah", "parent"],
  ["parent.leela", "Leela Das", "parent"],
];

export async function seedSchool(config, password) {
  checkSeedTarget(config, password);
  const target = new URL(config.MONGODB_URI);
  // Atlas (mongodb+srv) connects to member hosts, so only the name is checked there.
  const sameServer =
    hostedDemoSeed() ||
    (mongoose.connection.host === target.hostname &&
      mongoose.connection.port === Number(target.port || 27017));
  if (mongoose.connection.name !== "one_step_ahead_demo" || !sameServer) {
    throw new Error(
      "Seed connection does not match the configured demo database.",
    );
  }
  await Promise.all([...schoolModels, Holiday].map((model) => model.init()));
  const passwordHash = await bcrypt.hash(password, config.BCRYPT_COST);
  await mongoose.connection.transaction(async (session) => {
    const ensure = (model, key, data = {}) =>
      model.findOneAndUpdate(
        key,
        {
          $setOnInsert: { ...key, ...data },
        },
        { upsert: true, returnDocument: "after", session, runValidators: true },
      );
    for (const [code, name] of Object.entries(subjects))
      await ensure(Subject, { code }, { name });
    for (const [date, name] of holidays)
      await ensure(Holiday, { date }, { name });
    const classes = [];
    for (const section of ["A", "B"]) {
      classes.push(
        await ensure(SchoolClass, {
          academicYear: "2026–27",
          grade: "8",
          section,
        }),
      );
    }
    const users = {};
    for (const [alias, name, role] of fixtures) {
      const user = await ensure(
        User,
        { email: alias + "@example.invalid" },
        { name, role, passwordHash },
      );
      if (user.role !== role)
        throw new Error("Demo account conflicts with an existing role.");
      users[alias] = user._id;
    }
    await ensure(
      Teacher,
      { userId: users["teacher.mira"] },
      {
        assignments: ["MAT", "SCI"].map((subjectCode) => ({
          classId: classes[0]._id,
          subjectCode,
        })),
      },
    );
    await ensure(
      Teacher,
      { userId: users["teacher.ravi"] },
      {
        assignments: ["SST", "ENG", "TAM"].map((subjectCode) => ({
          classId: classes[1]._id,
          subjectCode,
        })),
      },
    );
    const students = {};
    for (const [alias, group] of [
      ["anu", 0],
      ["dev", 0],
      ["ila", 1],
      ["tej", 1],
    ]) {
      const student = await ensure(
        Student,
        { userId: users["student." + alias] },
        { classId: classes[group]._id },
      );
      students[alias] = student._id;
    }
    await ensure(
      Parent,
      { userId: users["parent.kavi"] },
      { linkedStudentIds: [students.anu, students.ila] },
    );
    await ensure(
      Parent,
      { userId: users["parent.leela"] },
      { linkedStudentIds: [students.tej] },
    );
  });
}
