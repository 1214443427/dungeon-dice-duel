import express from 'express';
import { getLoggedUser, getUserStats } from '../controllers/meController.js';
import { requireAuth } from '../middleware/requireAuth.js';

export const meRouter = express.Router()

meRouter.get('/', getLoggedUser)
meRouter.get('/stats', requireAuth ,getUserStats)