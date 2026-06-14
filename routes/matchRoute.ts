import express from 'express';
import { createMatch, joinMatch } from '../controllers/matchController.js';

export const matchRouter = express.Router()

matchRouter.get("/new", createMatch)
matchRouter.post("/join/:inviteCode", joinMatch)