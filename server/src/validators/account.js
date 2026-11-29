import { z } from "zod";
import { HttpError } from "../utils/http.js";
const email = z.string().trim().toLowerCase().pipe(z.email().max(254));
const password = z
  .string()
  .min(1)
  .refine((v) => Buffer.byteLength(v, "utf8") <= 72);
export const credentials = z.strictObject({ email, password });
export const forgot = z.strictObject({ email });
export const reset = z.strictObject({
  token: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  password: password.refine((v) => v.length >= 12),
});
export const profileEdit = z
  .strictObject({
    name: z.string().trim().min(1).max(80).optional(),
    emailUpdates: z.boolean().optional(),
    inAppUpdates: z.boolean().optional(),
    emailPreferences: z
      .strictObject({
        sessions: z.boolean().optional(),
        homework: z.boolean().optional(),
        attendance: z.boolean().optional(),
        results: z.boolean().optional(),
        messages: z.boolean().optional(),
      })
      .refine((v) => Object.keys(v).length > 0)
      .optional(),
  })
  .refine((v) => Object.keys(v).length > 0);
export const objectId = z.string().regex(/^[a-f\d]{24}$/i);
export function validate(schema, value) {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new HttpError(422, "invalid_input");
  return parsed.data;
}
