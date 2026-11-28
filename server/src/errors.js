// Route handlers throw plain errors for bad input; send their message back as a 400.
export function sendErrorsAsBadRequest(app) {
  app.setErrorHandler((err, req, reply) => {
    if (err.validation || err.statusCode) return reply.send(err);
    req.log.warn(err.message);
    reply.code(400).send({ error: err.message });
  });
}
