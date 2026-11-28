import mongoose from "mongoose";

export function connectDatabase(uri) {
  return mongoose.connect(uri, {
    serverSelectionTimeoutMS: 3500,
    connectTimeoutMS: 3500,
    bufferCommands: false,
  });
}
