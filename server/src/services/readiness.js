import { hasWritableReplica } from "../repositories/database.js";

export async function isReady() {
  try {
    return await hasWritableReplica();
  } catch {
    return false;
  }
}
