import { ValidationError } from './validation.js';

// Route handlers throw plain errors for bad input; send their message back as a 400.
export function sendErrorsAsBadRequest(app) {
  app.setErrorHandler((err, req, reply) => {
    if (err.validation || err.statusCode) return reply.send(err);
    req.log.warn(err.message);
    reply.code(400).send({ error: err.message });
  });
}

// Only ValidationErrors become a 400 with their message; anything else is left to Fastify (a 500 without details).
export function sendValidationErrorsAsBadRequest(app) {
  app.setErrorHandler((err, req, reply) => {
    if (err instanceof ValidationError) return reply.code(400).send({ error: err.message });
    return reply.send(err);
  });
}
