export class HttpError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
    this.code = code;
  }
}
export const unauthorized = () => new HttpError(401, "unauthenticated");
export const notFound = () => new HttpError(404, "not_found");
