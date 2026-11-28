export class HttpError extends Error {
  constructor(status, code, details = undefined) {
    super(code);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}
export const unauthorized = () => new HttpError(401, "unauthenticated");
export const notFound = () => new HttpError(404, "not_found");
