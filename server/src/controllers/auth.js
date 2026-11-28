import { credentials, forgot, reset, validate } from "../validators/account.js";
import { publicUser } from "../repositories/accounts.js";
export function authController(config, service) {
  const options = {
    httpOnly: true,
    secure: config.NODE_ENV === "production",
    sameSite: "strict",
  };
  const paths = { osa_access: "/api/v1", osa_refresh: "/api/v1/auth" };
  function respond(res, { user, pair }) {
    res.cookie("osa_access", pair.access, {
      ...options,
      path: paths.osa_access,
      maxAge: pair.accessLife * 1000,
    });
    res.cookie("osa_refresh", pair.refresh, {
      ...options,
      path: paths.osa_refresh,
      maxAge: pair.refreshLife * 1000,
    });
    res.json({ user });
  }
  function clear(res) {
    for (const [name, path] of Object.entries(paths))
      res.clearCookie(name, { ...options, path });
  }
  return {
    login: async (req, res) =>
      respond(res, await service.login(validate(credentials, req.body))),
    refresh: async (req, res) => {
      try {
        respond(res, await service.refresh(req.cookies.osa_refresh));
      } catch (error) {
        if (error.status === 401) clear(res);
        throw error;
      }
    },
    logout: async (req, res) => {
      await service.logout(req.cookies);
      clear(res);
      res.sendStatus(204);
    },
    me: (req, res) => res.json({ user: publicUser(req.account) }),
    forgot: async (req, res) => {
      await service.requestReset(validate(forgot, req.body).email);
      res.status(202).json({ status: "accepted" });
    },
    reset: async (req, res) => {
      await service.resetPassword(validate(reset, req.body));
      await service.logout(req.cookies);
      clear(res);
      res.sendStatus(204);
    },
  };
}
