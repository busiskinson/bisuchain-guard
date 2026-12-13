'use strict';

// An error whose message is safe to show the user.
class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Errors raised on purpose by our SQL, and common constraint violations.
const DATABASE_ERRORS = {
  NOT_ALLOWED: [403, 'You do not have permission.'],
  INCIDENT_DATE_IN_FUTURE: [400, 'The incident date cannot be in the future.'],
  CORRECTION_REASON_REQUIRED: [400, 'Give a reason for the correction.'],
  ORIGINAL_NOT_CORRECTABLE: [409, 'This record was already corrected.'],
  UNKNOWN_CATEGORY: [400, 'Choose a category.'],
  STUDENT_NAME_MISMATCH: [409, 'The name does not match the registered student number.'],
};

function fromDatabase(error) {
  const known = DATABASE_ERRORS[error.message];
  if (known) return new HttpError(...known);
  if (error.code === '23505') return new HttpError(409, 'That entry already exists.');
  if (error.code === '23514') return new HttpError(400, 'One of the values is not allowed.');
  return null;
}

// Express error handler: never leak internals to the client.
function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);
  let safe = error instanceof HttpError ? error : fromDatabase(error);
  if (!safe && error.name === 'ZodError') {
    const issue = error.issues[0];
    safe = new HttpError(400, `Check the ${String(issue.path[0] || 'request').replaceAll('_', ' ')} field.`);
  }
  if (!safe && error.name === 'MulterError') safe = new HttpError(400, 'The upload is too large or not allowed.');
  if (!safe && error.status >= 400 && error.status < 500) safe = new HttpError(error.status, 'The request could not be read.');
  if (!safe) {
    // Log the message and code only: request bodies may hold personal data.
    console.error(`${req.method} ${req.path} failed: ${error.code || ''} ${error.message}`);
    safe = new HttpError(500, 'Something went wrong on the server.');
  }
  res.status(safe.status).json({ error: safe.message });
}

module.exports = { HttpError, errorHandler };
