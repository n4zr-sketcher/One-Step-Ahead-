import { aiChat, aiRewrite, aiSummarize } from "../validators/ai.js";
import { validate } from "../validators/account.js";

export const aiController = (ai) => ({
  status: async (req, res) => res.json({ ai: await ai.status(req.account) }),
  chat: async (req, res) =>
    res.json({
      result: await ai.chat(req.account, validate(aiChat, req.body)),
    }),
  summarize: async (req, res) =>
    res.json({
      result: await ai.summarize(req.account, validate(aiSummarize, req.body)),
    }),
  rewrite: async (req, res) =>
    res.json({
      result: await ai.rewrite(req.account, validate(aiRewrite, req.body)),
    }),
});
