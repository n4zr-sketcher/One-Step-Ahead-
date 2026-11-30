// Account administration: list people, create teachers/students/parents and
// reset passwords. Admins never read school records (marks, attendance…).
import bcrypt from "bcrypt";
import mongoose from "mongoose";
import {
  Parent,
  SchoolClass,
  Student,
  Subject,
  Teacher,
  User,
} from "../models/school.js";
import { AuthSession, PasswordReset } from "../models/security.js";
import { audit } from "../repositories/sessions.js";
import { addAccount, temporaryPassword } from "../utils/addAccount.js";
import { HttpError, notFound } from "../utils/http.js";

const label = (c) => (c ? c.grade + c.section : null);
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function view(user, links) {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    role: user.role,
    active: user.active !== false,
    lastLoginAt: user.lastLoginAt ?? null,
    links: links ?? null,
  };
}

/** One readable line per account: "8A: MAT, SCI", "8A", "Anu Shah, Ila Sen". */
async function linksFor(users) {
  const ids = users.map((u) => u._id);
  const [teachers, students, parents, classes] = await Promise.all([
    Teacher.find({ userId: { $in: ids } }).lean(),
    Student.find({}).lean(),
    Parent.find({ userId: { $in: ids } }).lean(),
    SchoolClass.find({}).lean(),
  ]);
  const classById = new Map(classes.map((c) => [String(c._id), c]));
  const studentUsers = new Map(
    (
      await User.find({ _id: { $in: students.map((s) => s.userId) } })
        .select("name")
        .lean()
    ).map((u) => [String(u._id), u.name]),
  );
  const links = new Map();
  for (const t of teachers) {
    const byClass = new Map();
    for (const a of t.assignments) {
      const key = label(classById.get(String(a.classId))) ?? "?";
      byClass.set(key, [...(byClass.get(key) ?? []), a.subjectCode]);
    }
    links.set(
      String(t.userId),
      [...byClass].map(([c, codes]) => c + ": " + codes.join(", ")).join("; "),
    );
  }
  const studentById = new Map(students.map((s) => [String(s._id), s]));
  for (const s of students)
    links.set(String(s.userId), label(classById.get(String(s.classId))));
  for (const p of parents)
    links.set(
      String(p.userId),
      p.linkedStudentIds
        .map((id) =>
          studentUsers.get(String(studentById.get(String(id))?.userId)),
        )
        .filter(Boolean)
        .join(", "),
    );
  return links;
}

export function adminService(config, accounts) {
  async function listAccounts({ search, role } = {}) {
    const filter = {};
    if (role) filter.role = role;
    if (search) {
      const pattern = new RegExp(escape(search), "i");
      filter.$or = [{ name: pattern }, { email: pattern }];
    }
    const users = await User.find(filter)
      .select("name email role active lastLoginAt")
      .sort({ role: 1, name: 1 })
      .limit(200)
      .lean();
    const links = await linksFor(users);
    return users.map((u) => view(u, links.get(String(u._id))));
  }

  /** What the "Add person" form can choose from. */
  async function formOptions() {
    const [classes, subjectList, students] = await Promise.all([
      SchoolClass.find({}).sort({ grade: 1, section: 1 }).lean(),
      Subject.find({}).lean(),
      Student.find({}).lean(),
    ]);
    const classById = new Map(classes.map((c) => [String(c._id), c]));
    const users = await User.find({
      _id: { $in: students.map((s) => s.userId) },
    })
      .select("name email")
      .sort({ name: 1 })
      .lean();
    const classOf = new Map(
      students.map((s) => [
        String(s.userId),
        label(classById.get(String(s.classId))),
      ]),
    );
    const order = ["MAT", "SCI", "SST", "ENG", "TAM"];
    return {
      classes: classes.map((c) => ({ id: String(c._id), label: label(c) })),
      subjects: subjectList
        .sort((a, b) => order.indexOf(a.code) - order.indexOf(b.code))
        .map(({ code, name }) => ({ code, name })),
      students: users.map((u) => ({
        email: u.email,
        name: u.name,
        className: classOf.get(String(u._id)),
      })),
    };
  }

  async function createAccount(admin, input) {
    let created;
    try {
      created = await addAccount({ ...input, bcryptCost: config.BCRYPT_COST });
    } catch (error) {
      if (/already exists/.test(error.message))
        throw new HttpError(409, "email_taken");
      if (
        /does not exist|No student account|Subjects must be|Class must/.test(
          error.message,
        )
      )
        throw new HttpError(422, "invalid_account", { message: error.message });
      throw error;
    }
    await audit({
      userId: admin._id,
      operation: "admin.account_created",
      entityType: "User",
      entityId: created.user._id,
      fields: [created.user.role],
    });
    const links = await linksFor([created.user]);
    return {
      account: view(created.user, links.get(String(created.user._id))),
      temporaryPassword: created.password,
    };
  }

  /**
   * mode "temporary": a new one-time password, shown once to the admin; every
   * session of that person is signed out. mode "email": the normal reset link.
   * Admin accounts can't be reset here (they use Forgot password).
   */
  async function resetPassword(admin, id, mode) {
    if (!mongoose.isValidObjectId(id)) throw notFound();
    const target = await User.findById(id).select("email role active");
    if (!target || target.active === false) throw notFound();
    if (target.role === "admin") throw new HttpError(403, "forbidden");
    let password = null;
    if (mode === "email") {
      await accounts.requestReset(target.email);
    } else {
      password = temporaryPassword();
      const passwordHash = await bcrypt.hash(password, config.BCRYPT_COST);
      await mongoose.connection.transaction(async (session) => {
        await User.updateOne(
          { _id: target._id },
          { $set: { passwordHash } },
          { session },
        );
        await AuthSession.updateMany(
          { userId: target._id, revokedAt: null },
          { $set: { revokedAt: new Date() } },
          { session },
        );
        await PasswordReset.deleteMany({ userId: target._id }, { session });
      });
    }
    await audit({
      userId: admin._id,
      operation: "admin.password_reset",
      entityType: "User",
      entityId: target._id,
      fields: [mode],
    });
    return mode === "email" ? { sent: true } : { temporaryPassword: password };
  }

  return { listAccounts, formOptions, createAccount, resetPassword };
}
