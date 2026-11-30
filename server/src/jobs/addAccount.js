// `npm run accounts:add -- --role <teacher|student|parent> --name "<name>" --email <email>
//    [--class 8A] [--subjects MAT,SCI] [--children child1@x.com,child2@x.com]`
// Creates one account in the database in MONGODB_URI and prints a temporary
// password once. Give it to the person privately; they can change it with
// "Forgot password" when email is set up.
import { parseArgs } from "node:util";
import mongoose from "mongoose";
import { loadConfig } from "../config/env.js";
import { connectDatabase } from "../config/database.js";
import { addAccount } from "../utils/addAccount.js";

const { values } = parseArgs({
  options: {
    role: { type: "string" },
    name: { type: "string" },
    email: { type: "string" },
    class: { type: "string" },
    subjects: { type: "string" },
    children: { type: "string" },
  },
});
const list = (v) => (v ? v.split(",").filter(Boolean) : []);
try {
  const config = loadConfig();
  await connectDatabase(config.MONGODB_URI);
  const { user, password, links } = await addAccount({
    role: values.role,
    name: values.name,
    email: values.email,
    className: values.class,
    subjectCodes: list(values.subjects),
    childEmails: list(values.children),
    bcryptCost: config.BCRYPT_COST,
  });
  console.info(
    `Created ${user.role} ${user.name} <${user.email}> (${links}).\n` +
      `Temporary password: ${password}`,
  );
} catch (error) {
  console.error("Account not created: " + error.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
