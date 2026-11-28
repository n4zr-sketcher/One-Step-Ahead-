import mongoose from "mongoose";

export async function hasWritableReplica(connection = mongoose.connection) {
  if (connection.readyState !== 1) return false;
  const hello = await connection.db
    .admin()
    .command({ hello: 1 }, { timeoutMS: 2000 });
  return Boolean(hello.setName && hello.isWritablePrimary);
}
