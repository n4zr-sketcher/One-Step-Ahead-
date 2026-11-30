import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import mongoose from "mongoose";
import request from "supertest";
import { startReplica } from "../../scripts/replica.js";
import { createApp } from "../src/app.js";
import { connectDatabase } from "../src/config/database.js";
import { parseConfig } from "../src/config/env.js";
import { seedSchool } from "../src/seeds/school.js";
import { User } from "../src/models/school.js";
import { addAccount } from "../src/utils/addAccount.js";

test("adding real accounts on an isolated replica set", async (t) => {
  const replica = await startReplica();
  t.after(async () => {
    await mongoose.disconnect();
    await replica.stop();
  });
  const config = parseConfig({
    JWT_ACCESS_SECRET: randomBytes(48).toString("hex"),
    JWT_REFRESH_SECRET: randomBytes(48).toString("hex"),
    NODE_ENV: "test",
    CLIENT_ORIGIN: "http://localhost:5173",
    APP_BASE_URL: "http://localhost:5173",
    MONGODB_URI: replica.getUri("one_step_ahead_demo"),
    BCRYPT_COST: "10",
  });
  await connectDatabase(config.MONGODB_URI);
  await seedSchool(config, randomBytes(24).toString("hex"));
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  const app = createApp(config);
  const csrf = { Origin: config.CLIENT_ORIGIN, "X-School-Request": "1" };
  const add = (input) => addAccount({ bcryptCost: 10, ...input });
  async function signIn(email, password) {
    const agent = request.agent(app);
    const res = await agent
      .post("/api/v1/auth/login")
      .set(csrf)
      .send({ email, password });
    assert.equal(res.status, 200, email);
    return agent;
  }

  const teacher = await add({
    role: "teacher",
    name: "Real Teacher",
    email: " Real.Teacher@Example.com ",
    className: "8a",
    subjectCodes: ["mat", "ENG"],
  });
  const student = await add({
    role: "student",
    name: "Real Student",
    email: "real.student@example.com",
    className: "8A",
  });
  const parent = await add({
    role: "parent",
    name: "Real Parent",
    email: "real.parent@example.com",
    childEmails: ["REAL.student@example.com"],
  });

  await t.test(
    "each new person can sign in with the temporary password",
    async () => {
      assert.equal(teacher.password.length, 16);
      assert.equal(teacher.user.email, "real.teacher@example.com");
      assert.equal(teacher.links, "8A: MAT, ENG");
      await signIn("real.teacher@example.com", teacher.password);
      await signIn("real.student@example.com", student.password);
    },
  );

  await t.test("the parent sees exactly their linked child", async () => {
    const agent = await signIn("real.parent@example.com", parent.password);
    const res = await agent.get("/api/v1/children").set(csrf);
    assert.equal(res.status, 200);
    assert.deepEqual(
      res.body.children.map((c) => c.name),
      ["Real Student"],
    );
  });

  await t.test("bad input is refused and leaves nothing behind", async () => {
    await assert.rejects(
      add({
        role: "student",
        name: "Again",
        email: "real.student@example.com",
        className: "8A",
      }),
      /already exists/,
    );
    await assert.rejects(
      add({
        role: "student",
        name: "Nobody",
        email: "x@example.com",
        className: "9Z",
      }),
      /does not exist/,
    );
    await assert.rejects(
      add({
        role: "teacher",
        name: "T",
        email: "t@example.com",
        className: "8A",
        subjectCodes: ["ART"],
      }),
      /Subjects must be/,
    );
    await assert.rejects(
      add({
        role: "parent",
        name: "P",
        email: "p@example.com",
        childEmails: ["nobody@example.com"],
      }),
      /No student account/,
    );
    await assert.rejects(
      add({ role: "principal", name: "A", email: "a@example.com" }),
      /Role must be/,
    );
    for (const email of ["x@example.com", "t@example.com", "p@example.com"])
      assert.equal(await User.exists({ email }), null, email);
  });
});
