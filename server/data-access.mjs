// Short mutations commit before their HTTP response and serialize per student.
// Provider inference and media streaming stay outside these transactions.
export function atomic(db, handler) {
  return async (req, res) => {
    let status = 200,
      body,
      headers = [];
    const reply = {
      status(code) {
        status = code;
        return reply;
      },
      json(value) {
        body = value;
        return reply;
      },
      set(...args) {
        headers.push(args);
        return reply;
      },
    };
    await db.transaction(async () => {
      if (req.user && db.dialect === "postgres")
        await db
          .prepare("SELECT id FROM users WHERE id=? FOR UPDATE")
          .get(req.user.id);
      await handler(req, reply);
    });
    for (const args of headers) res.set(...args);
    return res.status(status).json(body);
  };
}
