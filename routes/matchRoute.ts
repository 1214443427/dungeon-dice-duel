import express from 'express';
import { createMatch, findActiveMatch, joinMatch } from '../controllers/matchController.js';

export const matchRouter = express.Router()

matchRouter.get("/new", createMatch)
matchRouter.post("/join/:inviteCode", joinMatch)
matchRouter.get("/active", findActiveMatch)