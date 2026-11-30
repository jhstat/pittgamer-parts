// One error type for everything the API reports back to the browser.
// status is the HTTP status, code is a short machine-readable name.
export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}
