import express from 'express';
import { getLoggedUser, getUserStats } from '../controllers/meController.js';

export const meRouter = express.Router()

meRouter.get('/', getLoggedUser)
meRouter.get('/stats', getUserStats)