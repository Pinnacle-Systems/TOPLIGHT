import { Router } from 'express';
import {
  delete_Common_Data,
  Update_Common_Data_prisma,
  deleteCommonData,
  updateCommonData,
} from '../services/commonMastersService.js';

const router = Router();

// ── Generic Prisma Master Data Operations ──────────────────────────────────
router.post('/update', Update_Common_Data_prisma);
router.put('/update', updateCommonData);
router.post('/delete', delete_Common_Data);
router.delete('/delete', deleteCommonData);

export default router;
